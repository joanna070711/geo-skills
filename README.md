# Marketing Funnel Dashboard

A static, single-page dashboard for visualizing marketing funnel CSVs.

## Features

- **CSV upload** — drop in your weekly funnel CSV and the dashboard renders instantly.
- **Conversion funnel** — visualize each stage (Views → Click Sign Up → shopify_app_ad_click → Shopify Register → Enter dashboard), with stage-to-stage conversion rates. View totals across all weeks, or a single week.
- **Weekly comparison** — bar chart across all weeks; switch between metrics or view all stages side-by-side.
- **Monthly comparison** — weeks aggregated into months (counts summed, rates averaged).
- **KPI cards** + raw data table.

## Expected CSV format

```
Date,Views,Click Sign Up,shopify_app_ad_click,Shopify Register,Sign-up completion rate,Enter dashboard
4/6 - 4/12,482,60,20,12,41.67%,5
...
```

The `Date` column accepts:
- a range like `4/6 - 4/12`
- a single date like `2025-04-12` or `4/12/2025`

## Running

It's a static site — open `index.html` in a browser, or serve the directory:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

Use the **Load sample** button to try it with the included `sample.csv` data.
