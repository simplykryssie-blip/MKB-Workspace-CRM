/**
 * Office files — the owner's private document storage (licenses, leases, insurance, EFIN letters, contracts…).
 *
 * Every folder belongs to the owner alone until the owner shares it with chosen team members:
 *  - "view": open and download the folder's files;
 *  - "edit": also upload files and rename them.
 * Only the owner creates, renames, shares or deletes folders, and only the owner removes files (removed
 * files stay restorable). Team members never see folders that aren't shared with them, and every open or
 * download by someone other than the owner is written to the audit log.
 */
import { roleOf } from "@/lib/team/policy";
import { all, badRequest, forbidden, HttpError, notFound, now, one, run, type AppEnv } from "./core";
import { randomId } from "./crypto";
import { audit, requireStaff, type Actor } from "./identity";

type Staff = Extract<Actor, { kind: "staff" }>;
export type OfficeLevel = "owner" | "view" | "edit";
type FolderRow = { id: string; name: string; description: string; created_at: string; updated_at: string };
type FileRow = { id: string; folder_id: string; name: string; note: string; r2_key: string; content_type: string; size: number; uploaded_by: string; uploaded_at: string; updated_at: string; deleted_at: string | null; deleted_by: string | null };

const MAX = 25 * 1024 * 1024;
/** What can be stored. Web pages and SVGs are refused (they could run code when opened). */
const TYPES: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", heif: "image/heif", webp: "image/webp", gif: "image/gif",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv", txt: "text/plain", rtf: "application/rtf", zip: "application/zip",
};
/** Opened in the browser; everything else downloads. */
const INLINE = /^(application\/pdf|image\/(jpeg|png|webp|gif))$/;

const isOwner = (a: Staff) => !!roleOf(a.policy.roles, a.member)?.isOwner;
const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const fileName = (v: unknown) => clean(v, 150).replace(/[\\/"<>]/g, "");

async function levelFor(env: AppEnv, a: Staff, folderId: string): Promise<OfficeLevel | null> {
  if (!(await one(env.DB, "SELECT 1 FROM office_folders WHERE id = ?", folderId))) return null;
  if (isOwner(a)) return "owner";
  const r = await one<{ level: "view" | "edit" }>(env.DB, "SELECT level FROM office_folder_access WHERE folder_id = ? AND member_id = ?", folderId, a.member.id);
  return r?.level ?? null;
}
/** The folder, if this person may use it at the given level (otherwise it simply doesn't exist for them). */
async function folderFor(env: AppEnv, a: Actor, folderId: string, need: "view" | "edit" | "owner") {
  requireStaff(a);
  const lv = await levelFor(env, a, folderId);
  if (!lv) throw notFound("Folder not found.");
  const rank = { view: 1, edit: 2, owner: 3 } as const;
  if (rank[lv] < rank[need]) throw forbidden(need === "owner" ? "Only the owner can do that." : "You can open this folder but not change it.");
  return { a, level: lv };
}
async function fileFor(env: AppEnv, a: Actor, id: string, need: "view" | "edit" | "owner", deleted = false) {
  requireStaff(a);
  const f = await one<FileRow>(env.DB, "SELECT * FROM office_files WHERE id = ?", id);
  if (!f || (!!f.deleted_at !== deleted)) throw notFound("File not found.");
  const { level } = await folderFor(env, a, f.folder_id, need).catch((e) => { throw e instanceof HttpError && e.status === 404 ? notFound("File not found.") : e; });
  return { f, level, a: a as Staff };
}

const fileOut = (f: FileRow, names: Map<string, string>) => ({
  id: f.id, folderId: f.folder_id, name: f.name, note: f.note, contentType: f.content_type, size: f.size,
  uploadedBy: names.get(f.uploaded_by) ?? "Team member", uploadedAt: f.uploaded_at, updatedAt: f.updated_at,
  ...(f.deleted_at ? { deletedAt: f.deleted_at, deletedBy: names.get(f.deleted_by ?? "") ?? "" } : {}),
});

/** Everything this person can see: all folders for the owner, only shared ones for everyone else. */
export async function listOffice(env: AppEnv, a: Actor) {
  requireStaff(a);
  const owner = isOwner(a);
  const members = await all<{ id: string; name: string; title: string; status: string; is_owner: number }>(env.DB, "SELECT m.id, m.name, m.title, m.status, COALESCE(r.is_owner, 0) AS is_owner FROM members m LEFT JOIN roles r ON r.id = m.role_id");
  const names = new Map(members.map((m) => [m.id, m.name]));
  const folders = owner
    ? await all<FolderRow & { level: OfficeLevel }>(env.DB, "SELECT f.*, 'owner' AS level FROM office_folders f ORDER BY lower(f.name)")
    : await all<FolderRow & { level: OfficeLevel }>(env.DB, "SELECT f.*, x.level FROM office_folders f JOIN office_folder_access x ON x.folder_id = f.id AND x.member_id = ? ORDER BY lower(f.name)", a.member.id);
  const ids = folders.map((f) => f.id);
  const marks = ids.map(() => "?").join(",");
  const files = ids.length ? await all<FileRow>(env.DB, `SELECT * FROM office_files WHERE deleted_at IS NULL AND folder_id IN (${marks}) ORDER BY uploaded_at DESC`, ...ids) : [];
  const shares = owner && ids.length ? await all<{ folder_id: string; member_id: string; level: "view" | "edit" }>(env.DB, `SELECT folder_id, member_id, level FROM office_folder_access WHERE folder_id IN (${marks})`, ...ids) : [];
  const deleted = owner ? await all<FileRow>(env.DB, "SELECT * FROM office_files WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 200") : [];
  return {
    isOwner: owner,
    folders: folders.map((f) => ({
      id: f.id, name: f.name, description: f.description, level: f.level, updatedAt: f.updated_at,
      files: files.filter((x) => x.folder_id === f.id).map((x) => fileOut(x, names)),
      ...(owner ? { shares: shares.filter((s) => s.folder_id === f.id).map((s) => ({ memberId: s.member_id, name: names.get(s.member_id) ?? "Former team member", level: s.level })) } : {}),
    })),
    ...(owner ? {
      deleted: deleted.map((x) => fileOut(x, names)),
      team: members.filter((m) => m.status === "active" && !m.is_owner).map((m) => ({ id: m.id, name: m.name, title: m.title })),
    } : {}),
  };
}

/* ---------------------------------------------------------------- folders (owner only) */
function requireOwner(a: Actor): asserts a is Staff {
  requireStaff(a);
  if (!isOwner(a)) throw forbidden("Only the owner can do that.");
}

export async function createFolder(env: AppEnv, a: Actor, b: { name?: unknown; description?: unknown }) {
  requireOwner(a);
  const name = clean(b.name, 80);
  if (name.length < 2) throw badRequest("Give the folder a name.");
  const id = randomId("ofd");
  const t = now();
  await run(env.DB, "INSERT INTO office_folders (id, name, description, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", id, name, clean(b.description, 300), a.member.id, t, t);
  await audit(env.DB, a, { action: "Record update", resource: `Office files: created folder "${name}"` });
  return listOffice(env, a);
}

/** Rename, describe and/or share a folder. `shares` replaces the whole list (empty = owner only). */
export async function updateFolder(env: AppEnv, a: Actor, id: string, b: { name?: unknown; description?: unknown; shares?: unknown }) {
  requireOwner(a);
  const cur = await one<FolderRow>(env.DB, "SELECT * FROM office_folders WHERE id = ?", id);
  if (!cur) throw notFound("Folder not found.");
  const t = now();
  const stmts: D1PreparedStatement[] = [];
  const name = b.name === undefined ? cur.name : clean(b.name, 80);
  if (name.length < 2) throw badRequest("Give the folder a name.");
  const description = b.description === undefined ? cur.description : clean(b.description, 300);
  stmts.push(env.DB.prepare("UPDATE office_folders SET name = ?, description = ?, updated_at = ? WHERE id = ?").bind(name, description, t, id));
  let shareNote = "";
  if (b.shares !== undefined) {
    if (!Array.isArray(b.shares)) throw badRequest("Invalid sharing list.");
    const active = new Map((await all<{ id: string; name: string; is_owner: number }>(env.DB, "SELECT m.id, m.name, COALESCE(r.is_owner, 0) AS is_owner FROM members m LEFT JOIN roles r ON r.id = m.role_id WHERE m.status = 'active'")).filter((m) => !m.is_owner).map((m) => [m.id, m.name]));
    const want = new Map<string, "view" | "edit">();
    for (const s of b.shares as { memberId?: unknown; level?: unknown }[]) {
      const mid = String(s?.memberId ?? "");
      if (!active.has(mid)) throw badRequest("You can only share with active team members.");
      want.set(mid, s.level === "edit" ? "edit" : "view");
    }
    const before = await all<{ member_id: string; level: string }>(env.DB, "SELECT member_id, level FROM office_folder_access WHERE folder_id = ?", id);
    stmts.push(env.DB.prepare("DELETE FROM office_folder_access WHERE folder_id = ?").bind(id));
    for (const [mid, level] of want) stmts.push(env.DB.prepare("INSERT INTO office_folder_access (folder_id, member_id, level, granted_by, granted_at) VALUES (?, ?, ?, ?, ?)").bind(id, mid, level, a.member.id, t));
    const label = (mid: string, lv: string) => `${active.get(mid) ?? mid} (${lv === "edit" ? "can add files" : "view only"})`;
    const added = [...want].filter(([m, lv]) => !before.some((x) => x.member_id === m && x.level === lv)).map(([m, lv]) => label(m, lv));
    const removed = before.filter((x) => !want.has(x.member_id)).map((x) => active.get(x.member_id) ?? "former team member");
    shareNote = [added.length ? `shared with ${added.join(", ")}` : "", removed.length ? `removed ${removed.join(", ")}` : ""].filter(Boolean).join("; ");
  }
  await env.DB.batch(stmts);
  if (shareNote) await audit(env.DB, a, { action: "Permission change", resource: `Office files: folder "${name}"`, meta: shareNote });
  else if (name !== cur.name || description !== cur.description) await audit(env.DB, a, { action: "Record update", resource: `Office files: folder "${name}"`, meta: name !== cur.name ? `Renamed from "${cur.name}"` : "Description changed" });
  return listOffice(env, a);
}

/** A folder can be deleted once it's empty (move or remove its files first). */
export async function deleteFolder(env: AppEnv, a: Actor, id: string) {
  requireOwner(a);
  const cur = await one<FolderRow>(env.DB, "SELECT * FROM office_folders WHERE id = ?", id);
  if (!cur) throw notFound("Folder not found.");
  if (await one(env.DB, "SELECT 1 FROM office_files WHERE folder_id = ?", id)) throw badRequest("Move or remove this folder's files first (removed files must also be deleted for good or restored elsewhere).");
  await env.DB.batch([env.DB.prepare("DELETE FROM office_folder_access WHERE folder_id = ?").bind(id), env.DB.prepare("DELETE FROM office_folders WHERE id = ?").bind(id)]);
  await audit(env.DB, a, { action: "Record update", resource: `Office files: deleted folder "${cur.name}"` });
  return listOffice(env, a);
}

/* ---------------------------------------------------------------- files */
/** Raw file body; headers x-file-name (URL-encoded) and optional x-file-note. Owner, or "edit" access. */
export async function uploadFile(env: AppEnv, req: Request, a: Actor, folderId: string) {
  const { a: s } = await folderFor(env, a, folderId, "edit");
  const st = s as Staff;
  const original = fileName(decodeURIComponent(req.headers.get("x-file-name") ?? ""));
  const ext = (original.includes(".") ? original.split(".").pop()! : "").toLowerCase();
  const type = TYPES[ext];
  if (!original || !type) throw badRequest("That kind of file can't be stored here. Use a PDF, photo, Word, Excel, PowerPoint, CSV, text or ZIP file.");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length) throw badRequest("That file is empty.");
  if (bytes.length > MAX) throw new HttpError(413, "That file is larger than 25 MB.");
  const id = randomId("ofl");
  const key = `office/${folderId}/${id}.${ext}`;
  const t = now();
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: type }, customMetadata: { uploadedBy: st.member.id, originalName: original } });
  await run(env.DB, "INSERT INTO office_files (id, folder_id, name, note, r2_key, content_type, size, uploaded_by, uploaded_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id, folderId, original, clean(decodeURIComponent(req.headers.get("x-file-note") ?? ""), 300), key, type, bytes.length, st.member.id, t, t);
  await run(env.DB, "UPDATE office_folders SET updated_at = ? WHERE id = ?", t, folderId);
  const folder = await one<{ name: string }>(env.DB, "SELECT name FROM office_folders WHERE id = ?", folderId);
  await audit(env.DB, st, { action: "Record update", resource: `Office files: uploaded "${original}" to "${folder?.name}"` });
  return listOffice(env, st);
}

/** Open (inline for PDFs and photos) or download (?download=1). Opens by anyone but the owner are audited. */
export async function openFile(env: AppEnv, a: Actor, id: string, download: boolean) {
  const { f, level, a: s } = await fileFor(env, a, id, "view");
  const obj = await env.FILES.get(f.r2_key);
  if (!obj) throw notFound("File not found.");
  if (level !== "owner") await audit(env.DB, s, { action: "Sensitive download", resource: `Office files: "${f.name}"`, meta: download ? "Downloaded" : "Opened" });
  const safe = f.name.replace(/[^\w .()-]/g, "_");
  const inline = !download && INLINE.test(f.content_type);
  return new Response(obj.body, { headers: {
    "content-type": f.content_type,
    "content-disposition": `${inline ? "inline" : "attachment"}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  } });
}

/** Rename or add a note (owner or "edit"); move to another folder (owner only). */
export async function updateFile(env: AppEnv, a: Actor, id: string, b: { name?: unknown; note?: unknown; folderId?: unknown }) {
  const { f, level, a: s } = await fileFor(env, a, id, "edit");
  let name = f.name;
  if (b.name !== undefined) {
    name = fileName(b.name);
    if (name.length < 2) throw badRequest("Give the file a name.");
    // Keep the file's real type: the extension can't change.
    const ext = f.r2_key.split(".").pop()!;
    if (!name.toLowerCase().endsWith(`.${ext}`)) name = `${name}.${ext}`;
  }
  const note = b.note === undefined ? f.note : clean(b.note, 300);
  let folderId = f.folder_id;
  if (b.folderId !== undefined && String(b.folderId) !== f.folder_id) {
    if (level !== "owner") throw forbidden("Only the owner can move files between folders.");
    folderId = String(b.folderId);
    if (!(await one(env.DB, "SELECT 1 FROM office_folders WHERE id = ?", folderId))) throw notFound("Folder not found.");
  }
  await run(env.DB, "UPDATE office_files SET name = ?, note = ?, folder_id = ?, updated_at = ? WHERE id = ?", name, note, folderId, now(), id);
  const changes = [name !== f.name ? `renamed from "${f.name}"` : "", note !== f.note ? "note changed" : "", folderId !== f.folder_id ? "moved to another folder" : ""].filter(Boolean).join("; ");
  if (changes) await audit(env.DB, s, { action: "Record update", resource: `Office files: "${name}"`, meta: changes });
  return listOffice(env, s);
}

/** Owner only. Removed files go to "Recently removed" and can be restored. */
export async function removeFile(env: AppEnv, a: Actor, id: string) {
  const { f, a: s } = await fileFor(env, a, id, "owner");
  await run(env.DB, "UPDATE office_files SET deleted_at = ?, deleted_by = ? WHERE id = ?", now(), s.member.id, id);
  await audit(env.DB, s, { action: "Record update", resource: `Office files: removed "${f.name}"` });
  return listOffice(env, s);
}
export async function restoreFile(env: AppEnv, a: Actor, id: string) {
  const { f, a: s } = await fileFor(env, a, id, "owner", true);
  await run(env.DB, "UPDATE office_files SET deleted_at = NULL, deleted_by = NULL, updated_at = ? WHERE id = ?", now(), id);
  await audit(env.DB, s, { action: "Record update", resource: `Office files: restored "${f.name}"` });
  return listOffice(env, s);
}
/** Owner only: delete a removed file for good (the stored copy too). */
export async function purgeFile(env: AppEnv, a: Actor, id: string) {
  const { f, a: s } = await fileFor(env, a, id, "owner", true);
  await env.FILES.delete(f.r2_key);
  await run(env.DB, "DELETE FROM office_files WHERE id = ?", id);
  await audit(env.DB, s, { action: "Record update", resource: `Office files: deleted "${f.name}" for good` });
  return listOffice(env, s);
}
