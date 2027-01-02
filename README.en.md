# Stockwise · Inventory management

<!-- real-dashboard-screenshot:start -->
![Stockwise — painel de estoque](docs/dashboard.png)

Real interface — fictional demo data, captured from the running application.
<!-- real-dashboard-screenshot:end -->

**Products, stock movements and profitability, in one responsive application.**

[Documentação em português](README.md)

Stockwise is an independent software-engineering portfolio project demonstrating a real inventory workflow: product CRUD, stock movement validation, weighted average cost, a sales analytics dashboard, and CSV exports. Its retail sample data is entirely fictional.

`Node.js 22.13+` · `SQLite` · `JavaScript ES Modules` · `HTML/CSS` · `MIT`

## Features

- **Dashboard:** sales revenue, cost of goods sold, gross profit, margin, units sold and current inventory value. Revenue/cost charts by sales date and revenue breakdown by category.
- **Products:** create, edit, find by SKU/name/category, filter low stock, archive and restore.
- **Stock movements:** incoming stock, outgoing stock and sales with atomic validation; negative stock is rejected.
- **Financial integrity:** weighted-average acquisition cost on incoming movements; historical sale prices and costs are snapshotted.
- **Operational insights:** reorder alerts, date/product/type filtering and spreadsheet-friendly CSV downloads.
- **Persistence:** SQLite file, optional sample data, no database server or external API required.
- **Responsive UI:** mobile-friendly Portuguese-language interface, keyboard-focusable controls and accessible form labels.

## Architecture

```mermaid
flowchart LR
  UI[Browser · HTML / CSS / JS] <-->|HTTP JSON| API[Node.js HTTP API]
  API --> Logic[Domain rules · db.js]
  Logic <-->|Transactions and queries| DB[(SQLite)]
  API --> CSV[CSV export]
```

The HTTP server delivers the frontend, JSON API and CSV exports. Domain rules and database access are kept in `src/db.js`. Monetary values are integer cents and movement timestamps use UTC. No production dependencies are needed.

## Live demo

**[Open Stockwise in your browser](https://ricfilipi.github.io/stock-manager/)** — no installation needed.

The publicly hosted GitHub Pages demo is a static, interactive browser-only adaptation of the same UI, with synthetic records, catalog edits, stock movements, sales, charts, and CSV exports. Edits stay in this browser via `localStorage` when available. There is no hosted Node.js API or remote SQLite database. The **Restaurar dados demo** button restores the demo-only records. Never enter real data.

## Run locally (Node.js + SQLite)

Node.js 22.13+ with native `node:sqlite`; Node.js 24 LTS recommended.

```bash
npm start
```

Open `http://127.0.0.1:3000` (your computer only). The first launch creates `data/stock.sqlite` and fictional demo records. Data persists across restarts.

Start with a separate, empty database:

```bash
DEMO_SEED=0 DB_PATH=./data/my-inventory.sqlite PORT=3001 npm start
```

Use `DB_PATH=:memory:` to avoid disk persistence. Existing records are never deleted by the demo-seed flag.

## API

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/dashboard` | Period metrics and current inventory alerts |
| GET / POST | `/api/products` | List and create |
| PUT | `/api/products/:id` | Edit product |
| DELETE | `/api/products/:id` | Archive a zero-stock product |
| PATCH | `/api/products/:id` | Restore archived product |
| GET / POST | `/api/movements` | Query and register stock movements |
| GET | `/api/movements.csv` | Export filtered history |

Date filters `from` and `to` are inclusive UTC dates in YYYY-MM-DD format. Inventory history also supports `product_id` and `type` (entry, exit, sale). See the Portuguese README for example requests.

## Testing

```bash
npm test
```

Native Node test suite checks endpoint delivery, validation, stock underflow, weighted-average costing, immutable sale cost snapshots, date filters, CSV escaping, rejected external Host/Origin headers, split UTF-8 input, and SQLite persistence. Verified on Node.js 24.24: **7 passing automated tests**.

Optional browser smoke test (requires Python, Playwright and Chromium):

```bash
python -m pip install playwright
python -m playwright install chromium
python test/smoke-browser.py
```

Use `CAPTURE_SCREENSHOTS=1` to capture the actual dashboard and product screens to `docs/`. Browser execution was blocked in the build environment by a missing Chromium executable and rejected download; no browser pass or screenshot is claimed.

## Scope and limitations

Gross profit is sales revenue less historical cost of goods sold; it excludes taxes and operating expenses. Outgoing movements not associated with a sale reduce inventory but do not produce revenue. Inventory value reflects current stock independently of dashboard date range. Products must be zero-stock before archival. History retains financial snapshots but displays current product names/categories.

This is a single-user local demo, not a production ERP. No user authentication, multi-tenant isolation, automated backups, fiscal invoicing or payment integration is included. Before exposing publicly, add authentication, access controls, TLS, operational safeguards, and appropriate data management.

## License

[MIT](LICENSE).

Security boundary: the local server accepts loopback Host headers (localhost, 127.0.0.1 or [::1]) and rejects cross-origin writes; this is defense in depth, not authentication.
