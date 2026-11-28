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
тянется через curl.

**Проверено на практике:** с IP GitHub Actions psnprofiles отдаёт 403 (пробовал
и публичные CORS-прокси — allorigins, corsproxy.io, codetabs, r.jina.ai — все
блокируются). Поэтому:

- Steam — обновляется сам, каждый день в 04:17 UTC (workflow).
- PSN — обновляется локально: `update.bat` (или `python tools/fetch_data.py psn`)
  и сам коммитит/пушит `data/psn.json`.
- Если появится свой прокси (например Cloudflare Worker), его адрес можно
  положить в секрет `PSN_PROXY` как шаблон `https://мой-воркер/?url={url}` —
  сборщик начнёт ходить через него и на GitHub.

Если PSN недоступен, сборка не падает: `data/psn.json` остаётся от прошлого
раза, Steam обновляется как обычно.

## Кладбище: игры с мёртвыми серверами

Steam не отдаёт статус серверов, поэтому список ведётся руками в `data/dead.json`:

    {"src":"psn","id":"14036","name":"FIFA 22","date":"2024-11-04",
     "reason":"EA отключила онлайн-сервисы...","proof":"https://..."}

`src` = `psn` (id — номер игры из ссылки psnprofiles, `/trophies/14036-fifa-22`)
или `steam` (id — appid). Что даёт запись:

- карточка сереет, получает бейдж «100% недостижимо»;
- вкладка «Кладбище» показывает только такие игры;
- в модалке — причина, дата и ссылка на источник;
- игра выпадает из «честного процента» прогресса (он считается в `honest()`
  в app.js и показывается в подсказке на вкладке «Платины»).

## Локальный предпросмотр

    python -m http.server 8765

и открыть http://localhost:8765/ — обязательно по http, иначе браузер
не отдаст `fetch` локальных JSON.
