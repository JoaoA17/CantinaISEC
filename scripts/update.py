"""Read the IPC document listing and publish validated, date-keyed menus."""
from __future__ import annotations

import argparse
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
import json
from pathlib import Path
import re
import sys
import time
import unicodedata
from urllib.parse import unquote, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup
import pdfplumber

SOURCE = "https://www.ipc.pt/acao-social/alimentacao-cantinas-cafetarias/"
ROOT = Path(__file__).resolve().parents[1]
MENUS = ROOT / "site" / "menus.json"
FRESHNESS = ROOT / "site" / "freshness.json"
MONTHS = dict(zip("janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro".split(), range(1, 13)))
MONTH = "|".join(MONTHS)
KIND = r"almoco|jantar"
SCHOOLS = re.compile(r"\b(?:isec|esec|esac|iscac|estesc|esenfc|estgoh|rovisco\s+pais)\b")
DATE_RANGE = re.compile(
    rf"\b(?P<d1>\d{{1,2}})(?: de (?P<m1>{MONTH})(?: de (?P<y1>20\d{{2}}))?)?"
    rf" (?:a|ate|[-–]) (?P<d2>\d{{1,2}}) de (?P<m2>{MONTH})(?: de (?P<y2>20\d{{2}}))?\b"
)
SINGLE_DATE = re.compile(rf"\b(\d{{1,2}}) de ({MONTH})(?: de (20\d{{2}}))?\b")
WEEKDAY = re.compile(r"^([2-6])\s*[ªa.]?\s*[- ]?\s*feira$|^(sabado|domingo)$")
CLOSED = re.compile(r"\b(?:feriado|encerrad[ao]|sem servico|sem refeicoes)\b")
CATEGORY = re.compile(r"^(?:sopa|peixe|carne|vegetarian[oa]|vegan[oa]|sobremesa|acompanhamento|salada|pao|bebida|prato|fruta|doce|guarnicao|dieta)\b")
ISEC_HEADER = re.compile(r"\bcantina (?:n[oa]|d[oa]) (?:sas (?:upcoimbra|ipc) (?:n[oa]|d[oa]) )?isec\b|\bcantina\s*[-–:]?\s+isec\b")


class InvalidMenu(ValueError):
    pass


def clean(value):
    return " ".join((value or "").replace("\u00ad", "").split())


def fold(value):
    return "".join(c for c in unicodedata.normalize("NFKD", value.lower()) if not unicodedata.combining(c))


def official(url):
    parsed = urlsplit(url)
    return parsed.scheme == "https" and parsed.netloc in {"www.ipc.pt", "ipc.pt"}


class OfficialRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not official(newurl):
            raise InvalidMenu("Redirecionamento para fora do domínio do IPC")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url, limit):
    if not official(url):
        raise InvalidMenu("URL fora do domínio do IPC")
    request = Request(url, headers={"User-Agent": "CantinaISEC/1.0 (public IPC weekly-menu reader; four checks per day)"})
    with build_opener(OfficialRedirects()).open(request, timeout=30) as response:
        payload = response.read(limit + 1)
    if len(payload) > limit:
        raise InvalidMenu("Documento acima do limite de tamanho")
    return payload


def discover(html):
    soup = BeautifulSoup(html, "html.parser")
    headings = soup.find_all(["h2", "h3"])
    heading = next((h for h in headings if "ementas semanais" in fold(clean(h.get_text()))), None)
    if heading is None:
        raise InvalidMenu("Secção de ementas semanais em falta")
    links = {}
    seen_menus = False
    for node in heading.next_elements:
        if node.name in {"h2", "h3"}:
            break
        if node.name != "a" or not node.get("href"):
            continue
        url = urljoin(SOURCE, node["href"])
        if not official(url) or not urlsplit(url).path.lower().endswith(".pdf"):
            continue
        title_node = node.select_one(".title-md")
        title = clean((title_node or node).get_text(" "))
        label = fold(title.replace("_", " "))
        filename = fold(unquote(urlsplit(url).path.rsplit("/", 1)[-1])).replace("_", " ")
        if "ementa" not in (label or filename):
            continue
        seen_menus = True
        schools = set(SCHOOLS.findall(label))
        filename_schools = set(SCHOOLS.findall(filename))
        if (schools and "isec" not in schools) or (not schools and filename_schools and "isec" not in filename_schools):
            continue
        stamp = node.select_one(".title-sm")
        published = None
        if stamp:
            try:
                published = datetime.strptime(clean(stamp.get_text()), "%d/%m/%Y").date()
            except ValueError:
                pass
        links.setdefault(url, (title, published))
    if not seen_menus:
        raise InvalidMenu("A secção deixou de apresentar ligações para ementas")
    return links


def period(text, published=None):
    text = fold(clean(text).replace("_", " "))
    match = DATE_RANGE.search(text)
    if match:
        fields = match.groupdict()
        m2 = MONTHS[fields["m2"]]
        m1 = MONTHS[fields["m1"]] if fields["m1"] else m2
        y2 = int(fields["y2"]) if fields["y2"] else None
        if y2 is None and fields["y1"]:
            y2 = int(fields["y1"]) + (m1 > m2)
        if y2 is None:
            y2 = nearby_year(m2, int(fields["d2"]), published)
        y1 = int(fields["y1"]) if fields["y1"] else y2 - (m1 > m2)
        start = date(y1, m1, int(fields["d1"]))
        end = date(y2, m2, int(fields["d2"]))
        if not 0 <= (end - start).days <= 6:
            raise InvalidMenu("Intervalo semanal inválido")
        return start, end
    single = SINGLE_DATE.search(text)
    if single:
        day, month, year = single.groups()
        end = date(int(year) if year else nearby_year(MONTHS[month], int(day), published), MONTHS[month], int(day))
        return end, end
    raise InvalidMenu("Intervalo de datas em falta")


def nearby_year(month, day, published):
    if not published:
        raise InvalidMenu("Ano em falta no documento e nos metadados")
    candidates = []
    for year in range(published.year - 1, published.year + 2):
        try:
            candidates.append(date(year, month, day))
        except ValueError:
            continue
    best = min(candidates, key=lambda value: abs(value - published), default=None)
    if not best or abs(best - published) > timedelta(days=31):
        raise InvalidMenu("Ano ambíguo face à data de publicação")
    return best.year


def day_from_cell(label, start, end):
    match = WEEKDAY.fullmatch(fold(label))
    if match:
        target = int(match[1]) - 2 if match[1] else {"sabado": 5, "domingo": 6}[match[2]]
        result = start + timedelta(days=(target - start.weekday()) % 7)
        if result <= end:
            return result
    raise InvalidMenu(f"Dia não reconhecido no intervalo do PDF: {label}")


def extract(raw, url, title="", published=None):
    if not raw.startswith(b"%PDF-"):
        raise InvalidMenu("O ficheiro recebido não é um PDF")
    days = {}
    notes = []
    menu_range = None
    kind = None
    confirmed = False
    with pdfplumber.open(BytesIO(raw)) as pdf:
        if len(pdf.pages) > 5:
            raise InvalidMenu("Número inesperado de páginas")
        for page in pdf.pages:
            tables = [t for t in page.find_tables() if any(
                len(r) == 3 and fold(clean(r[0])) == "dia" for r in t.extract()
            )]
            if not tables:
                if ISEC_HEADER.search(fold(clean(page.extract_text() or ""))):
                    raise InvalidMenu("O documento menciona o ISEC mas a tabela não foi reconhecida")
                continue
            for table in tables:
                header = fold(clean(page.crop((0, 0, page.width, table.bbox[1])).extract_text()))
                if not ISEC_HEADER.search(header):
                    # An explicitly labelled different school cannot inherit ISEC coverage.
                    if SCHOOLS.search(header) or not confirmed:
                        continue
                confirmed = True
                rows = table.extract()
                caption = " ".join(clean(x) for x in rows[0])
                heading = re.search(rf"\bementa\s*[-–|:]?\s*({KIND})\b", fold(caption + " " + header))
                if heading:
                    new_kind = {"almoco": "almoco", "jantar": "jantar"}[heading[1]]
                    timing = period(caption + " " + header, published)
                    if menu_range and (timing != menu_range or kind != new_kind):
                        raise InvalidMenu("O PDF mistura intervalos ou tipos de refeição")
                    kind, menu_range = new_kind, timing
                if not menu_range:
                    raise InvalidMenu("Tipo de refeição ou intervalo em falta")
                parse_rows(rows, menu_range, days)
                footer = page.crop((0, table.bbox[3], page.width, page.height)).extract_text() or ""
                note = re.search(r"(?is)\bnotas?\s*:\s*(.*?)(?:\n\s*modelo\s+\d+|\Z)", footer)
                if note:
                    parts = re.split(r"\n(?=\s*[-*])", note[1])
                    notes.extend(clean(part).removeprefix("-").strip() for part in parts if clean(part))
    if not confirmed:
        if "isec" in SCHOOLS.findall(fold(title.replace("_", " "))):
            raise InvalidMenu("O título da ligação indica ISEC sem confirmação no PDF")
        return None
    if not days or not any(value["items"] for value in days.values()):
        raise InvalidMenu("Sem pratos validados")
    labelled_kind = re.search(rf"\b({KIND})\b", fold(title.replace("_", " ")))
    if labelled_kind and labelled_kind[1] != kind:
        raise InvalidMenu("O título da ligação contradiz o tipo de refeição do PDF")
    if DATE_RANGE.search(fold(title.replace("_", " "))) and period(title, published) != menu_range:
        raise InvalidMenu("O título da ligação contradiz as datas do PDF")
    return {
        "source": url, "meal": kind, "from": menu_range[0].isoformat(), "to": menu_range[1].isoformat(),
        "days": days, "notes": list(dict.fromkeys(notes)),
    }


def parse_rows(rows, menu_range, days):
    current = None
    for row in rows:
        day, label, dish = (clean(cell) for cell in row)
        if fold(day) == "dia" or "ementa" in fold(day):
            continue
        if day:
            current = day_from_cell(day, *menu_range).isoformat()
            if current in days:
                raise InvalidMenu("Dia repetido na ementa")
            days[current] = {"items": []}
        if not (label or dish):
            if day:
                raise InvalidMenu("Linha de dia vazia")
            continue
        if current is None:
            raise InvalidMenu("Pratos sem dia associado")
        if CLOSED.search(fold(label + " " + dish)) and not CATEGORY.match(fold(label)):
            if days[current]["items"]:
                raise InvalidMenu("Encerramento em conflito com os pratos")
            days[current]["closed"] = clean(label + " " + dish)
            continue
        if not CATEGORY.match(fold(label)) or not dish or "closed" in days[current]:
            raise InvalidMenu(f"Linha de ementa incompleta: {label!r}, {dish!r}")
        days[current]["items"].append({"label": label, "text": dish})


def collect(html, download):
    documents = []
    for url, (title, published) in discover(html).items():
        try:
            menu = extract(download(url), url, title, published)
        except Exception as error:
            raise InvalidMenu(f"{url}: {error}") from error
        if menu:
            documents.append((published or date.min, menu))
    return documents


def merge(previous, documents, today):
    result = {key: value for key, value in previous["days"].items()
              if (today - timedelta(days=56)).isoformat() <= key < today.isoformat()}
    # Prefer later publications. Equal dated conflicting menus must be reviewed.
    chosen = {}
    for published, document in sorted(documents, key=lambda item: item[0]):
        source = document["source"]
        for day, content in document["days"].items():
            if day < (today - timedelta(days=56)).isoformat():
                continue
            key = (day, document["meal"])
            entry = {**content, "source": source, "notes": document["notes"]}
            other = chosen.get(key)
            if other and other[0] == published:
                if other[1]["items"] != entry["items"] or other[1].get("closed") != entry.get("closed"):
                    raise InvalidMenu(f"Dois PDFs discordam para {day}, {key[1]}")
                continue
            chosen[key] = (published, entry)
    for (day, meal), (_, entry) in sorted(chosen.items()):
        result.setdefault(day, {})[meal] = entry
    return dict(sorted(result.items()))


def write_json(path, data):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def refresh(menu_path, status_path, get_html, download, now):
    stamp = now.isoformat(timespec="seconds")
    try:
        previous = json.loads(menu_path.read_text(encoding="utf-8")) if menu_path.exists() else {"days": {}}
        documents = collect(get_html(), download)
        days = merge(previous, documents, now.astimezone(ZoneInfo("Europe/Lisbon")).date())
        if days != previous["days"] or not menu_path.exists():
            write_json(menu_path, {"updatedAt": stamp, "days": days})
    except Exception as error:
        write_json(status_path, {"checkedAt": stamp, "ok": False})
        print(f"Atualização falhou: {error}", file=sys.stderr)
        return 1
    write_json(status_path, {"checkedAt": stamp, "ok": True})
    print(f"{len(documents)} PDFs do ISEC validados, {len(days)} dias disponíveis.")
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixture", type=Path, help="Diretório com ipc.html e subdiretório pdfs para execução local")
    args = parser.parse_args()
    def html():
        if args.fixture:
            return (args.fixture / "ipc.html").read_bytes()
        return fetch(SOURCE, 4_000_000)

    def download(url):
        if args.fixture:
            return (args.fixture / "pdfs" / unquote(urlsplit(url).path.rsplit("/", 1)[-1])).read_bytes()
        time.sleep(0.5)
        return fetch(url, 8_000_000)

    return refresh(MENUS, FRESHNESS, html, download, datetime.now(timezone.utc))


if __name__ == "__main__":
    sys.exit(main())
