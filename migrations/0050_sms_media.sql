-- Pictures texted to MKB: [{ "key": R2 key, "type": "image/jpeg", "size": bytes }]. Videos aren't kept.
ALTER TABLE sms_messages ADD COLUMN media TEXT NOT NULL DEFAULT '[]';
