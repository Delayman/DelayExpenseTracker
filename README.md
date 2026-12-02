# DelaysExpenseTracker.github.io
An Income/Expense for myself

- **Frontend:** `index.html` on GitHub Pages (`.github/workflows/deploy.yml`)
- **Backend:** Cloudflare Worker + D1 in `worker/` (`.github/workflows/deploy-worker.yml`)

## One-time backend setup

```bash
cd worker
npx wrangler login
npx wrangler d1 create expense-tracker          # copy database_id into wrangler.toml
npx wrangler d1 execute expense-tracker --remote --file=schema.sql
npx wrangler secret put API_KEY                  # your PIN
# optional LINE notifications
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
npx wrangler secret put LINE_USER_ID
npx wrangler deploy                              # prints https://expense-tracker-api.<you>.workers.dev
```

## Import old Google Sheet data

1. In the Sheet: **File → Download → Comma-separated values (.csv)**
2. ```bash
   cd worker
   node scripts/csv-to-sql.mjs ~/Downloads/export.csv import.sql   # add --mdy if dates are month/day
   npx wrangler d1 execute expense-tracker --remote --file=import.sql
   ```

## GitHub secrets

| Secret | Value |
| --- | --- |
| `API_URL` | Worker URL, e.g. `https://expense-tracker-api.<you>.workers.dev` |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token (template "Edit Cloudflare Workers" + D1 Edit) |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |

The old `GAS_URL` secret can be deleted.

## App 2.0 (React) — `app/` → `v2/`

Live at `<pages-url>/v2/` next to the 1.0 page. Source in `app/src`, built with esbuild:
```bash
cd app
npm install
npm run build        # writes ../v2 (commit it — GitHub Pages serves it as-is)
```
Screens: Home (SCB balance card, month summary, day-grouped list), Inbox (categorise SCB imports),
Add, Insights (category split, daily chart vs. limit), Detail (edit/delete), Settings
(LINE on/off, daily limit, CSV export). Settings are stored by the Worker (`/api/settings`).

## Auto-import from SCB Connect (v1.5)

1. Screenshot SCB Connect alerts in LINE (or long-press → **Capture** to grab several).
2. iPhone Shortcut: *Get Latest Screenshots* → *Extract Text from Image* → POST to `/api/ingest/scb`.
3. Worker parses each alert (in/out, amount, time, balance), skips duplicates, links alerts to
   entries you logged by hand, guesses the category from amounts you've used ≥2 times,
   and checks that consecutive balances add up.
4. LINE bot asks for the category of anything it couldn't guess (quick-reply buttons).

One-time setup for an existing database:
```bash
cd worker
npx wrangler d1 execute expense-tracker --remote --file=migrations/0002_bank_import.sql
npx wrangler secret put LINE_CHANNEL_SECRET
npx wrangler deploy
```
LINE Developers console → Messaging API: Webhook URL = `<worker-url>/line/webhook`, **Use webhook** on.
LINE Official Account Manager: turn **Auto-reply messages** off.

## API

All routes need `Authorization: Bearer <PIN>`.

| Method | Path | Body |
| --- | --- | --- |
| GET | `/api/transactions` | – |
| POST | `/api/transactions` | `{ id?, timestamp, type, category, amount, note }` |
| PATCH | `/api/transactions/:id` | any of `{ type, category, amount, note, timestamp }` |
| DELETE | `/api/transactions/:id` | – |
| POST | `/api/ingest/scb` | `{ text }` (OCR text of SCB Connect alerts) |
| GET | `/api/balance-check` | – |
| POST | `/line/webhook` | LINE platform only (signature-verified) |
