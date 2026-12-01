-- Office files: the owner's private document storage (licenses, leases, insurance, EFIN letters, contracts…).
-- Every folder is the owner's alone until the owner shares it with chosen team members — "view" (open and
-- download) or "edit" (also upload and rename). Files live in the FILES bucket under office/.
CREATE TABLE office_folders (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;

CREATE TABLE office_folder_access (
  folder_id  TEXT NOT NULL REFERENCES office_folders(id) ON DELETE CASCADE,
  member_id  TEXT NOT NULL,
  level      TEXT NOT NULL CHECK (level IN ('view', 'edit')),
  granted_by TEXT NOT NULL,
  granted_at TEXT NOT NULL,
  PRIMARY KEY (folder_id, member_id)
) STRICT;
CREATE INDEX office_access_member ON office_folder_access (member_id);

CREATE TABLE office_files (
  id           TEXT PRIMARY KEY,
  folder_id    TEXT NOT NULL REFERENCES office_folders(id),
  name         TEXT NOT NULL,
  note         TEXT NOT NULL DEFAULT '',
  r2_key       TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size         INTEGER NOT NULL,
  uploaded_by  TEXT NOT NULL,
  uploaded_at  TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  deleted_at   TEXT,                -- removed files stay restorable by the owner
  deleted_by   TEXT
) STRICT;
CREATE INDEX office_files_folder ON office_files (folder_id, deleted_at);
