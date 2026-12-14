# Riva Fashion Bazar & Shreenath Fancy Lace — Billing & Inventory App

Dual-business billing, dealer directory, stock management, and Kachu/GST split-billing web application powered by **Supabase** and hosted statically on **GitHub Pages**.

## Setup Steps

1. **Run the Database Schema in Supabase**
   - Open your Supabase Project Dashboard → **SQL Editor**.
   - Copy and run the entire contents of [`supabase/schema.sql`](./supabase/schema.sql).
2. **Enable GitHub Pages**
   - Go to your GitHub Repository **Settings → Pages**.
   - Under **Build and deployment**, select **GitHub Actions** (or **Deploy from a branch → `main` / `(root)`**).
   - Your live app will be available at `https://om2008buddy.github.io/riva-/`.

## Features

- **Business Switcher**: Switch cleanly between **Riva Fashion Bazar** and **Shreenath Fancy Lace** with distinct logos and isolated ledgers.
- **Dealers Directory**: Dealer Name, Firm Name, GST Number, Phone No., Firm Address.
- **Stock Management**: Manual stock additions/adjustments plus automatic additions on Buying bills and deductions on Selling bills.
- **Kachu & GST Split Billing**: Split any Buying or Selling bill into Kachu/Paka and GST amounts, automatically creating two separate bills with All / Kachu / GST filter views, partial/full payment tracking, and printable invoices.
- **Dashboard**: Full Buying, Selling, Stock, and Pending Bills totals with one-click Pay / Collect actions.
