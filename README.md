# DEMORIX // GRIND

Сайт-витрина: вся библиотека Steam (190 игр) и PlayStation (96 игр) в одной ленте,
платины, прогресс по ачивкам, «сейчас играю».

https://demorix777.github.io/demorix-grind/

## Как это работает

    index.html  style.css  app.js      статика, без сборки
    data/steam.json  data/psn.json     готовые данные, их читает страница
    tools/fetch_data.py                сборщик: Steam Web API + psnprofiles
    .github/workflows/update-data.yml  запуск раз в сутки и по кнопке

Ключ Steam лежит **только** в GitHub Secrets (`STEAM_API_KEY`). В репозитории,
в JS и в JSON его нет: страница читает уже собранные файлы, поэтому ключ
некому подсмотреть.

## Обновить данные вручную

На GitHub: Actions → «update data» → Run workflow.

Локально:

    export STEAM_API_KEY=xxxx      # bash
    python tools/fetch_data.py            # и Steam, и PSN
    python tools/fetch_data.py steam      # только Steam (быстро)
    python tools/fetch_data.py psn        # только PSN

На Windows проще `update.bat` — он берёт ключ из `.secrets/steam_key.txt`
(папка в `.gitignore`, в репозиторий не попадает).

## Что считается платиной

- **Steam** — все ачивки игры выбиты (100%). Плашка трофея рисуется на карточке.
- **PSN** — платиновый трофей получен (psnprofiles помечает строку как `platinum earned`).

## Про PSN

PSN не даёт публичного API для чужих профилей, поэтому данные берутся с
psnprofiles.com. Сайт стоит за Cloudflare и отбивает python-запросы по отпечатку
TLS, а `curl` с браузерными заголовками проходит — поэтому в сборщике HTML
тянется через curl. Если GitHub Actions когда-нибудь попадёт под блокировку,
сборщик не падает: `data/psn.json` остаётся от прошлого раза, а Steam
обновляется как обычно. Тогда PSN обновляется локально и пушится руками.

## Локальный предпросмотр

    python -m http.server 8765

и открыть http://localhost:8765/ — обязательно по http, иначе браузер
не отдаст `fetch` локальных JSON.
