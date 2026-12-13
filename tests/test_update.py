from datetime import date, datetime, timezone
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts import update


ARCHIVE = b"""<h2>Ementas semanais</h2><section>
<a href="/wp-content/uploads/Ementa_Jantar_14.pdf"><span class="title-md"></span></a>
<a href="/wp-content/uploads/Meal_ISEC.ESEC.pdf"><span class="title-md">Ementa_Almoco_ISEC.ESEC</span></a>
<a href="/wp-content/uploads/Meal_ESEC.pdf"><span class="title-md">Ementa_Jantar_ESEC</span></a>
<a href="/wp-content/uploads/Meal_RP.pdf"><span class="title-md">Ementa Refeitorio Rovisco Pais_14dez</span></a>
<a href="https://invalid.example/Ementa_ISEC.pdf">Ementa ISEC</a></section>
<h2>Horarios</h2><a href="/Ementa_ignored.pdf">Ementa</a>"""


class Updates(unittest.TestCase):
    def test_scopes_and_blank_archive_titles(self):
        names = [link.rsplit("/", 1)[1] for link in update.discover(ARCHIVE)]
        self.assertEqual(names, ["Ementa_Jantar_14.pdf", "Meal_ISEC.ESEC.pdf"])

    def test_cross_year_and_month_ranges(self):
        self.assertEqual(
            update.period("De 28 de dezembro a 1 de janeiro de 2027"),
            (date(2026, 12, 28), date(2027, 1, 1)),
        )
        self.assertEqual(
            update.period("28 de setembro a 2 de outubro", date(2026, 9, 25)),
            (date(2026, 9, 28), date(2026, 10, 2)),
        )

    def test_rejects_missing_year_and_ambiguous_intervals(self):
        for caption in ("14 a 18 de dezembro", "1 a 15 de dezembro de 2026"):
            with self.assertRaises(update.InvalidMenu):
                update.period(caption)

    def test_dishes_footnote_markers_and_closed_days(self):
        rows = [
            ["DIA", "PRATO", None],
            ["2ª FEIRA", "Sopa**", "Batata e alho-\nfrancês"],
            [None, "Vegetariano A", "Preparação A"],
            [None, "Vegetariano B", "Preparação B"],
            ["3ª FEIRA", "Encerrada", None],
        ]
        meals = {}
        update.parse_rows(rows, (date(2026, 12, 14), date(2026, 12, 18)), meals)
        self.assertEqual(meals["2026-12-14"]["items"][0]["label"], "Sopa**")
        self.assertEqual(len(meals["2026-12-14"]["items"]), 3)
        self.assertEqual(meals["2026-12-15"]["closed"], "Encerrada")

    def test_bad_source_preserves_last_valid_data_and_recovery(self):
        now = datetime(2026, 12, 14, tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as directory:
            menus = Path(directory) / "menus.json"
            status = Path(directory) / "freshness.json"
            good = {"source": update.SOURCE, "meal": "almoco", "notes": [],
                    "days": {"2026-12-14": {"items": [{"label": "Sopa", "text": "Cenoura"}]}}}
            with patch.object(update, "collect", return_value=[(date(2026, 12, 12), good)]):
                self.assertEqual(update.refresh(menus, status, lambda: b"html", None, now), 0)
                original = menus.read_bytes()
                self.assertEqual(update.refresh(menus, status, lambda: b"html", None, now.replace(hour=6)), 0)
                self.assertEqual(menus.read_bytes(), original)
            def unavailable():
                raise TimeoutError("IPC indisponível")
            self.assertEqual(update.refresh(menus, status, unavailable, None, now), 1)
            self.assertEqual(menus.read_bytes(), original)
            self.assertIn(b'"ok": false', status.read_bytes())

    def test_bad_pdf_response_is_rejected(self):
        with self.assertRaises(update.InvalidMenu):
            update.extract(b"<html>Temporariamente indisponivel</html>", update.SOURCE)


if __name__ == "__main__":
    unittest.main()
