# Cantina ISEC

Ementas de almoço e jantar da cantina do ISEC, com dados da [página oficial de alimentação](https://www.ipc.pt/acao-social/alimentacao-cantinas-cafetarias/). Projeto independente e não oficial. [Site público](https://ignorantshopping7262.github.io/CantinaISEC/).

## Executar localmente

```sh
python -m pip install -r requirements.txt
python scripts/update.py
python -m http.server 8000 --directory site
```

Abre http://localhost:8000. Os testes usam `python -m unittest discover -s tests` e `node --test tests/time.test.mjs`.

## Manutenção

- O GitHub Actions consulta o IPC às 00h17, 06h17, 12h17 e 18h17 UTC. Só grava um commit se os dados mudarem. O estado da verificação segue no artefacto do Pages.
- Se a fonte falhar, o processo preserva o último ficheiro validado, publica o aviso e sinaliza a falha no Actions. Se o processo parar, o site mostra um aviso após 18 horas sem verificação. Um formato desconhecido requer rever o extrator em vez de adivinhar o conteúdo.
- O GitHub [pode suspender agendamentos após 60 dias sem atividade](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). No separador **Actions → Atualizar e publicar ementas**, usa **Enable workflow** se estiver suspenso e depois **Run workflow** para voltar a verificar a fonte.
- Revê `site/config.mjs` quando os SAS publicarem novo calendário, preçário ou regras. O horário usa o calendário específico do ISEC para 2026/2027. A reserva segue a última circular pública localizada (11h00 e 16h00), com confirmação de disponibilidade na SASocial.
- As ementas podem mudar na linha de serviço; as notas e ingredientes são transcritos do PDF. O aviso geral de alergénios é publicado pelo IPC.
