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

## API

All routes need `Authorization: Bearer <PIN>`.

| Method | Path | Body |
| --- | --- | --- |
| GET | `/api/transactions` | – |
| POST | `/api/transactions` | `{ id?, timestamp, type, category, amount, note }` |
| DELETE | `/api/transactions/:id` | – |
