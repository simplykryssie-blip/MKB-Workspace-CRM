-- Optional Google Sheets "Make a copy" link per shop product, offered next to the file download
-- for people who don't have Excel.
ALTER TABLE shop_products ADD COLUMN sheets_url TEXT NOT NULL DEFAULT '';
