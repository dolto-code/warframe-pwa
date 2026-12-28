# wf-market-proxy

Бесплатный Cloudflare Worker, который проксирует **только публичное чтение** с `api.warframe.market`:

- `GET /v2/items` — список предметов (кэш 6 часов);
- `GET /v2/orders/item/{slug}/top` — топ ордеров на продажу/покупку (кэш 30 секунд).

Никаких токенов, аккаунтов и пользовательских данных. Свои ордера не запрашиваются.

## Деплой

```bash
cd worker
npx wrangler login       # один раз, откроет браузер для входа в Cloudflare
npx wrangler deploy
```

После деплоя Wrangler выведет адрес вида:

```
https://wf-market-proxy.<ваш-субдомен>.workers.dev
```

Проверка:

```bash
curl https://wf-market-proxy.<ваш-субдомен>.workers.dev/health
curl https://wf-market-proxy.<ваш-субдомен>.workers.dev/v2/items | head -c 200
```

## Подключение к приложению

**Вариант А (для GitHub Actions):** в настройках репозитория GitHub → Settings → Secrets and variables → Actions → Variables создайте переменную
`MARKET_PROXY_URL` со значением URL Worker (без `/v2`). Workflow передаст её как `VITE_MARKET_PROXY_URL` при сборке.

**Вариант Б (без пересборки):** откройте вкладку «Маркет» в приложении и вставьте URL Worker в поле «URL прокси». Он сохранится в браузере.

## Безопасность

- Разрешены только два read-only пути; это не открытый прокси.
- По умолчанию `ALLOWED_ORIGINS = "*"`. Для публичного деплоя желательно сузить:
  в `wrangler.toml` или в Cloudflare Dashboard задайте `ALLOWED_ORIGINS = "https://<ваш-логин>.github.io"` (origin без пути).
- Worker не хранит и не проксирует данные аккаунта warframe.market.
