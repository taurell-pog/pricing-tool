# LORGAR Pricing Tool v2

AI-powered competitive pricing intelligence for ASBIS sales & category teams.

## What's new in v2

- **Two-agent architecture**: Sonnet builds the competitive map, Haiku scouts prices in parallel.
- **7 separate markets**: Poland, Czechia, Hungary, Romania, Estonia, Latvia, Lithuania.
- **Real-competition filter**: only products available at >=1 of the top 4 retailers per country.
- **Per-product, per-country, per-date snapshots**: ready for pivot in Excel / DB.
- **Two export formats**: CSV and XLSX.
- **Clean rebuild from scratch**: no legacy quirks from v1.

## Stack

- **Frontend**: React + Vite (static build)
- **Backend**: Netlify Edge Function (Anthropic API proxy)
- **Storage**: localStorage per user account (no DB needed)
- **Auth**: nick + 8-digit PIN

## Architecture

```
User clicks "Run scan" on N selected SKUs for country X
        │
        ▼
For each SKU:
   ┌──────────────────────────────────────────────┐
   │  AGENT 1 (Sonnet) — competitive map builder  │  ~25s, 1 call, 10 web_search budget
   │  → 7-10 competitors with retailer URLs       │
   └──────────────────┬───────────────────────────┘
                      │
                      ▼
   ┌──────────────────────────────────────────────┐
   │  AGENT 2 (Haiku) — price scout (parallel)    │  ~5s each, 11 calls, 2 web_search each
   │  → Current price + source URL for each item  │
   └──────────────────┬───────────────────────────┘
                      │
                      ▼
   ┌──────────────────────────────────────────────┐
   │  JS post-processing                          │
   │  → Score (50% price / 25% brand / 25% feat)  │
   │  → WIN/LOSE classification (LORGAR-centric)  │
   │  → Top 10 by score                           │
   └──────────────────┬───────────────────────────┘
                      │
                      ▼
   Snapshot saved to history (per user, per market, per date)
```

Estimated cost per SKU per market: **$0.05–0.12**.
Estimated time per SKU: **30-60 seconds**.

## Deploy to Netlify (5 minutes)

1. Push this folder to a GitHub repo.
2. On Netlify: **Add new site → Import from Git** → pick the repo.
3. **Before deploying**, set environment variable:
   - `ANTHROPIC_API_KEY = sk-ant-api03-...`
4. Click Deploy.

For Tier 2+ Anthropic API access (recommended for serious use), buy at least $40 in API credits at console.anthropic.com.

## File structure

```
pricing-app-v2/
├── src/
│   ├── main.jsx        Entry
│   ├── App.jsx         Top-level UI: tabs, sidebar, results, history
│   ├── Login.jsx       Nick + PIN screen
│   ├── data.js         Products, markets, retailers, brands
│   ├── api.js          Two-agent research pipeline + scoring
│   └── storage.js      Per-user localStorage + CSV/XLSX export
├── netlify/
│   └── functions/
│       └── claude.js   API proxy (Edge Function)
├── index.html
├── package.json
├── vite.config.js
└── netlify.toml
```

## CSV/XLSX schema

One row per product per snapshot. LORGAR rows have empty `Competing With`. Competitor rows reference the LORGAR SKU they were benchmarked against.

| Column | Description |
|---|---|
| Date | YYYY-MM-DD when the scan ran |
| Country | Market the scan covered |
| Brand | "LORGAR" or competitor brand name |
| SKU | LORGAR SKU (empty for competitors) |
| Product | Full product name |
| Category | Gaming Mice, Keyboards, etc. |
| Price | Current selling price |
| Currency | PLN, CZK, HUF, RON, EUR |
| In Stock | yes / no |
| Retail Link | Direct retailer product page URL |
| Aggregator Link | Aggregator listing URL |
| Competing With | LORGAR SKU this competitor was matched against |
| Price Index | (competitor_price / lorgar_price) × 100 |
| Win/Lose | WIN = LORGAR cheaper, LOSE = LORGAR pricier, PARITY = ±5% |
| Band | GOOD / BETTER / BEST |
| Score | Total relevance score 0-100 |
| Score: Price/Brand/Features | Component scores |
| Recommended Price | Suggested LORGAR price to win against this competitor |
| Price Move % | Required % change from current LORGAR price |
| Price Source | Where Haiku confirmed the price |
| Note | Strategic positioning note |
