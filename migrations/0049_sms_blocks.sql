-- Numbers staff blocked in the Text inbox: their texts are dropped (not stored, no alert).
-- STOP / START replies are still honored for consent before anything is dropped.
CREATE TABLE sms_blocks (
  brand      TEXT NOT NULL CHECK (brand IN ('mkb', 'monarch')),
  phone      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT,
  PRIMARY KEY (brand, phone)
) STRICT;
