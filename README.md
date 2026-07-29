<h3 align="center">Customer 360</h3>
<p align="center">A customer warehouse you own. <a href="https://www.inngest.com">Inngest</a> durably syncs Stripe, Gmail, and Google Calendar through <a href="https://withone.ai">One</a> into a local SQLite file, then a report flags paying customers who went quiet.<br />Read-only against every platform: it never sends, edits, or deletes anything.</p>

<p align="center">
  <a href="https://withone.ai"><strong>Website</strong></a>
  &nbsp;·&nbsp;
  <a href="https://withone.ai/docs"><strong>Docs</strong></a>
  &nbsp;·&nbsp;
  <a href="https://app.withone.ai"><strong>Dashboard</strong></a>
</p>

---

## What it does

Your revenue lives in Stripe. Your relationships live in Gmail and Google Calendar. Nobody joins them, so the question every founder and CS lead actually has ("which paying customers have we gone dark on?") takes an afternoon of tab-switching to answer.

This repo answers it with one command:

1. **Syncs Stripe** into a local SQLite file (`warehouse.db`): every customer, every charge in the last year. One durable Inngest step per API page, so a failure retries that page, not the whole sync.
2. **Fans out one Inngest event per paying customer** (concurrency-limited) to find their last Gmail message and their last and next calendar meeting with you.
3. **Builds the report**: a customer-360 table (revenue, last charge, last email, last meeting, next meeting) and a quiet list: paying customers with no touch in 21+ days and nothing on the calendar.
4. **Optionally asks Claude for a brief**: the overall picture plus one concrete next step per quiet customer.

```
## Quiet paying customers (3)

| Customer      | Revenue (1y) | Last charge | Last email  | Last meeting |
| ------------- | ------------ | ----------- | ----------- | ------------ |
| Acme Corp     | 4,800 USD    | 6 days ago  | 34 days ago | 61 days ago  |
| Initech       | 2,400 USD    | 12 days ago | never       | 45 days ago  |
| Globex        | 1,200 USD    | 3 days ago  | 28 days ago | never        |
```

The warehouse is a plain SQLite file. Query it with `sqlite3 warehouse.db`, point a BI tool at it, or hand it to an agent.

## Why Inngest + One

Ingestion pipelines fail in boring ways: rate limits, expired pages, one bad record. [Inngest](https://www.inngest.com) makes each page and each customer enrichment a durable step with automatic retries, and gives you a local dev UI showing every run.

All three platforms (Stripe, Gmail, Google Calendar) are called through the [One SDK](https://www.npmjs.com/package/@withone/sdk), so auth is `one add stripe`, `one add gmail`, `one add google-calendar` instead of three OAuth apps, and every call is typed. Swapping Stripe for QuickBooks or adding HubSpot touches is a few lines, not a new integration.

## Setup (about 5 minutes)

**1. Connect your accounts through One**

```bash
npm i -g @withone/cli
one init          # create an account or log in
one add stripe
one add gmail
one add google-calendar
```

**2. Configure this repo**

```bash
git clone https://github.com/withoneai/customer-360
cd customer-360
npm install
cp .env.example .env
```

Fill in `.env`:

- `ONE_SECRET`: your One API key (in `~/.one/config.json` after `one init`, or the [dashboard](https://app.withone.ai))
- The three connection keys: run `one --agent list` and copy the `key` for stripe, gmail, and google-calendar
- `ANTHROPIC_API_KEY` (optional): enables the AI brief in the report

**3. Run it**

```bash
npm run dev       # starts the app + the Inngest dev server (one command)
```

Then in a second terminal:

```bash
npm run sync      # kicks off the pipeline
npm run report    # once it settles: the 360 table + quiet list
```

Open [http://localhost:8288](http://localhost:8288) to watch the pipeline run: every page, every retry, every fan-out event, live.

The sync also runs itself every day at 6:00 UTC while the app is up, so the warehouse stays fresh without you touching it.

## How it works

```
warehouse/sync.requested  (or cron 0 6 * * *)
        │
        ▼
┌─ sync-warehouse ────────────────────────────┐
│  step: stripe-customers-page-0..n  ─┐       │
│  step: stripe-charges-page-0..n     ├─► warehouse.db (SQLite)
│  step: pick-enrichment-targets     ─┘       │
│  sendEvent: warehouse/customer.enrich × N   │
└─────────────────────────────────────────────┘
        │  one event per paying customer
        ▼
┌─ enrich-customer (concurrency: 4) ──────────┐
│  step: gmail-last-touch                     │
│  step: calendar-touch (last + next meeting) │
│  step: save-touchpoints  ─► warehouse.db    │
└─────────────────────────────────────────────┘
```

- `src/inngest/functions.ts`: both Inngest functions (the whole pipeline)
- `src/stripe.ts`, `src/touchpoints.ts`: the One SDK calls
- `src/db.ts`: SQLite schema, upserts, and the 360 query
- `src/report.ts`: the report + optional Claude brief

Tune it in `.env`: `ENRICH_LIMIT` (top customers enriched per sync, default 25), `QUIET_DAYS` (default 21), `LOOKBACK_DAYS` (charge history, default 365).

## What you need

- A free [One account](https://app.withone.ai) with Stripe, Gmail, and Google Calendar connected
- Node 20+
- An [Anthropic API key](https://platform.claude.com) (optional, for the AI brief)

## License

MIT
