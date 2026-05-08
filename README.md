# Paris Prefecture Bot

Серверная версия авто-букера для `rdv-prefecture.interieur.gouv.fr`. Один Puppeteer-процесс мониторит свободные слоты, сверяет их с базой заявок (SQLite) и автоматически бронирует первый подходящий слот для каждой `pending` заявки. Управление — через REST API + минимальный веб-UI; уведомления — в Telegram.

История репозитория: эта версия родилась из Chrome-расширения [`prefecture-monitor-old`](../../prefecture-monitor-old) (см. [`TECHNICAL.md`](../../TECHNICAL.md), вариант v3.0). Селекторы и алгоритмы фильтрации портированы из расширения; режим записи действий и popup UI убраны.

## Архитектура

```
┌──────────────────────────────────────────────────────────────┐
│                     Node.js process                          │
│                                                              │
│   ┌──────────────┐         ┌──────────────┐                 │
│   │   Worker     │  reads  │   SQLite     │  reads/writes   │
│   │  (Puppeteer  ├────────►│              │◄────────┐       │
│   │  + stealth)  │         │  requests    │         │       │
│   │              │  writes │  snapshots   │         │       │
│   └──────┬───────┘         │  events      │         │       │
│          │                 └──────────────┘         │       │
│          │                                          │       │
│          ▼                                          │       │
│   ┌──────────────┐                          ┌───────┴─────┐ │
│   │  OpenAI API  │                          │  Express    │ │
│   │  (CAPTCHA)   │                          │  + web UI   │ │
│   └──────────────┘                          └─────────────┘ │
│                                                              │
│   ┌─────────────────────────────┐                           │
│   │  Telegram (notifications)   │                           │
│   └─────────────────────────────┘                           │
└──────────────────────────────────────────────────────────────┘
```

**Важная инвариантность:** ровно один Puppeteer-инстанс. Polling — по уникальным `prefecture_url` среди `pending` заявок (одно обращение покрывает N заявок на тот же демарш). Букинги последовательны.

## Модель данных

### `requests` — заявки на букинг

| Поле | Тип | Описание |
|---|---|---|
| `id` | INTEGER | PK |
| `created_at`, `updated_at` | TIMESTAMP | стандартно |
| `status` | TEXT | `pending` / `booking` / `booked` / `failed` / `cancelled` |
| `prefecture_url` | TEXT | URL демарша (`.../demarche/4443/`) |
| `profile` | JSON | имя/фамилия/email/телефон/паспорт/AGDREF/... |
| `filters` | JSON | `dateFrom`, `dateTo`, `days`, `timeSlots` |
| `auto_submit` | BOOL | букить до конца или остановиться перед submit |
| `attempts`, `max_attempts` | INTEGER | счётчик и лимит |
| `booked_slot` | TEXT | дата+время забукенного слота |
| `last_error` | TEXT | текст последней ошибки |
| `telegram_chat_id` | TEXT | куда слать уведомления |

### `slot_snapshots` — история увиденных слотов

Одна строка = один цикл polling-а на один URL. Слоты лежат JSON-массивом. Чистится по `SLOT_HISTORY_DAYS`.

### `events` — журнал событий

Логи бота, доступны через `/api/events` и веб-UI. Чистится по `EVENT_HISTORY_DAYS`.

## Установка (локально)

```bash
cd Collector/ParisPrefecture
cp .env.example .env       # заполните OPENAI_API_KEY и (опционально) Telegram
npm install
npm run migrate            # создаст data/prefecture.db
npm start                  # запустит API + worker в одном процессе
```

Откройте <http://localhost:3000> для веб-UI.

## Установка (Docker)

```bash
cp .env.example .env       # отредактируйте
docker compose up -d --build
docker compose logs -f bot
```

Volumes:
- `./data` — SQLite база
- `./screenshots` — снимки на ошибках (для отладки)
- `./logs` — pino logs (если включена ротация в файл)

## Конфигурация

Все настройки — через `.env`. Полный список в [`.env.example`](.env.example). Ключевые:

| Переменная | По умолчанию | Описание |
|---|---|---|
| `CHECK_INTERVAL` | `30` | период polling в секундах. **Не ставьте ниже 20** — бан. |
| `OPENAI_API_KEY` | — | для распознавания CAPTCHA через GPT-4o Vision |
| `HEADLESS` | `true` | `false` для отладки локально |
| `MAX_BOOKING_ATTEMPTS` | `5` | после N неудач заявка → `failed` |
| `API_KEY` | — | если задан, требуется заголовок `X-Api-Key` для всех `/api/*` |
| `TELEGRAM_BOT_TOKEN` | — | пусто = уведомления отключены |

## REST API (стабилизируется в commit 2)

| Метод | Путь | Описание |
|---|---|---|
| `GET` | `/api/health` | health check |
| `GET` | `/api/requests` | список заявок |
| `POST` | `/api/requests` | создать заявку |
| `GET` | `/api/requests/:id` | детали заявки |
| `PATCH` | `/api/requests/:id` | обновить (статус, фильтры, профиль) |
| `DELETE` | `/api/requests/:id` | отменить (status → `cancelled`) |
| `GET` | `/api/slots` | история снимков слотов (фильтры: `?url=…&since=…&limit=…`) |
| `GET` | `/api/events` | журнал событий (фильтры: `?level=error&request_id=…`) |

## Безопасность

- API ключ задаётся в `.env`, при пустом `API_KEY` API открыт. На публичном сервере **обязательно задайте `API_KEY`** или закройте порт через firewall/VPN.
- `.env` в `.gitignore`. Не коммитьте.
- OpenAI и Telegram токены не попадают в логи.
- Один SQLite-файл — бэкапьте `data/prefecture.db` целиком (с остановкой контейнера или через `sqlite3 .backup`).

## Стоимость

Один цикл polling — обычно **0 CAPTCHA** (CAPTCHA только при букинге). Расходы на OpenAI Vision начисляются только при попытке букинга:

- 1 успешный букинг ≈ $0.01–0.02
- 1 букинг с retry CAPTCHA до 5 раз ≈ $0.05–0.10

При 100 заявках на 1 URL и polling каждые 30 сек CAPTCHA-расходы — **порядка $0.10–1/день** (зависит от того, как часто появляются слоты).

## Развёртывание (production)

Минимум: VPS (1 vCPU, 1 GB RAM), Docker, Docker Compose. Запуск `docker compose up -d --build`.

С PM2 без Docker:
```bash
npm install
npm install -g pm2
pm2 start src/index.js --name paris-prefecture-bot
pm2 save && pm2 startup
```

## Логи и отладка

- `LOG_LEVEL=debug` — подробный лог Puppeteer-операций
- `HEADLESS=false` — браузер видно на экране (только локально)
- При ошибке worker делает скриншот в `screenshots/error-<ts>.png`
- Все события — в таблице `events` и в `/api/events`

## Лицензия

MIT.
