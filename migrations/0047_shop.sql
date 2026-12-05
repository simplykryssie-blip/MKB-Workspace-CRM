-- MKB Shop: digital products sold (or given away) on mkbfinancialgroup.com/shop.
-- Products are managed in the CRM (Marketing → Shop). A paid product opens Stripe Checkout on
-- MKB's account; a free product is claimed through one of the Forms, so the person lands in
-- Leads. Either way the file is emailed as a private download link.
CREATE TABLE IF NOT EXISTS shop_products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  features TEXT NOT NULL DEFAULT '[]',
  price_cents INTEGER NOT NULL DEFAULT 0,
  form_id TEXT,
  lead_tag TEXT NOT NULL DEFAULT '',
  after_purchase TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  file_key TEXT,
  file_name TEXT,
  file_type TEXT,
  file_size INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_orders (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  kind TEXT NOT NULL,                 -- 'paid' | 'free'
  email TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER NOT NULL DEFAULT 0,
  reference TEXT UNIQUE,              -- Stripe payment (paid) or form submission (free)
  contact_type TEXT,                  -- 'lead' | 'client'
  contact_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shop_orders_product ON shop_orders(product_id, created_at);

CREATE TABLE IF NOT EXISTS shop_download_links (
  token_hash TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  downloads INTEGER NOT NULL DEFAULT 0
);
