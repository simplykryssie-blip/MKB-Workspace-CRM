"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, ExternalLink, FileText, Folder, FolderInput, FolderPlus, Lock, MoreHorizontal, Pencil, RotateCcw, Search, Trash2, Upload, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Menu, type MenuItem } from "@/components/ui/Menu";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { SelectField, TextArea, TextField } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { BACKEND, call, RemoteError } from "@/lib/sync/remote";
import { fmtDate } from "@/lib/format";

type Level = "owner" | "view" | "edit";
type OfficeFile = { id: string; folderId: string; name: string; note: string; contentType: string; size: number; uploadedBy: string; uploadedAt: string; updatedAt: string; deletedAt?: string; deletedBy?: string };
type Share = { memberId: string; name: string; level: "view" | "edit" };
type OfficeFolder = { id: string; name: string; description: string; level: Level; updatedAt: string; files: OfficeFile[]; shares?: Share[] };
type Data = { isOwner: boolean; folders: OfficeFolder[]; deleted?: OfficeFile[]; team?: { id: string; name: string; title: string }[] };

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,.gif,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.rtf,.zip";
const sharedLabel = (f: OfficeFolder) => (!f.shares?.length ? "Only you" : `Shared with ${f.shares.length === 1 ? f.shares[0].name : `${f.shares.length} people`}`);

/**
 * Office files: the owner's private document storage. Folders are the owner's alone until shared with chosen
 * team members (view only, or can add files). The server enforces every rule; this screen only reflects them.
 */
export function OfficeFiles() {
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<null | { kind: "folder"; folder?: OfficeFolder } | { kind: "share"; folder: OfficeFolder } | { kind: "file"; file: OfficeFile } | { kind: "move"; file: OfficeFile }>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => call<Data>("GET", "/api/office-files").then((d) => { setData(d); setError(""); }).catch((e) => setError(e instanceof RemoteError ? e.message : "Couldn't load office files.")), []);
  useEffect(() => { if (BACKEND) void load(); }, [load]);
  useEffect(() => { if (data && (!sel || !data.folders.some((f) => f.id === sel))) setSel(data.folders[0]?.id ?? null); }, [data, sel]);

  const act = async (p: Promise<Data>, ok: string) => {
    setBusy(true);
    try { setData(await p); toast(ok); return true; } catch (e) { toast(e instanceof RemoteError ? e.message : "That didn't work — try again.", "info"); return false; } finally { setBusy(false); }
  };

  const folder = data?.folders.find((f) => f.id === sel) ?? null;
  const canAdd = folder && (folder.level === "owner" || folder.level === "edit");
  const files = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!data) return [];
    // Searching looks across every folder this person can see.
    if (t) return data.folders.flatMap((f) => f.files).filter((x) => `${x.name} ${x.note}`.toLowerCase().includes(t));
    return folder?.files ?? [];
  }, [data, folder, q]);

  const upload = async (list: FileList | null) => {
    if (!list?.length || !folder) return;
    setBusy(true);
    let done = 0;
    for (const f of Array.from(list)) {
      if (f.size > 25 * 1024 * 1024) { toast(`"${f.name}" is larger than 25 MB`, "info"); continue; }
      try {
        const r = await fetch(`/api/office-files/folders/${folder.id}/files`, { method: "POST", credentials: "same-origin", headers: { "content-type": f.type || "application/octet-stream", "x-file-name": encodeURIComponent(f.name) }, body: f });
        const j = (await r.json().catch(() => ({}))) as Data & { error?: string };
        if (!r.ok) throw new Error(j.error ?? "Upload failed");
        setData(j);
        done++;
      } catch (e) { toast(`"${f.name}": ${e instanceof Error ? e.message : "upload failed"}`, "info"); }
    }
    setBusy(false);
    if (done) toast(`${done} file${done === 1 ? "" : "s"} added to ${folder.name}`);
  };

  if (!BACKEND) return <><PageHeader title="Office files" subtitle="Private office documents." /><p className="text-[14px] text-muted">Office files are available when the CRM is connected to its server.</p></>;
  if (error && !data) return <><PageHeader title="Office files" /><p className="rounded-xl border border-line bg-surface p-6 text-[14px] text-muted">{error}</p></>;
  if (!data) return <div className="grid min-h-[40vh] place-items-center text-[14px] text-muted" role="status">Loading…</div>;

  const folderOf = (id: string) => data.folders.find((f) => f.id === id);
  const fileMenu = (x: OfficeFile): MenuItem[] => {
    const lv = folderOf(x.folderId)?.level;
    return [
      { label: "Open", icon: ExternalLink, onSelect: () => window.open(`/api/office-files/files/${x.id}`, "_blank", "noopener") },
      { label: "Download", icon: Download, onSelect: () => { window.location.href = `/api/office-files/files/${x.id}?download=1`; } },
      ...(lv === "owner" || lv === "edit" ? [{ label: "Rename / add a note", icon: Pencil, onSelect: () => setDialog({ kind: "file", file: x }) }] : []),
      ...(lv === "owner" && data.folders.length > 1 ? [{ label: "Move to another folder", icon: FolderInput, onSelect: () => setDialog({ kind: "move", file: x }) }] : []),
      ...(lv === "owner" ? ["divider" as const, { label: "Remove", icon: Trash2, danger: true, onSelect: () => void act(call<Data>("DELETE", `/api/office-files/files/${x.id}`), `"${x.name}" removed — you can restore it below`) }] : []),
    ];
  };

  return (
    <>
      <PageHeader
        title="Office files"
        subtitle={data.isOwner ? "Your private office documents. Every folder is yours alone until you share it with someone on your team." : "Office folders the owner has shared with you."}
        actions={data.isOwner && <Button variant="primary" icon={FolderPlus} onClick={() => setDialog({ kind: "folder" })}>New folder</Button>}
      />

      {data.folders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center">
          <Folder className="mx-auto text-muted" size={28} />
          <p className="mt-3 text-[15px] font-semibold text-ink">{data.isOwner ? "No folders yet" : "Nothing has been shared with you yet"}</p>
          <p className="mx-auto mt-1 max-w-md text-[13.5px] text-muted">{data.isOwner ? "Create folders like Licenses & EFIN, Insurance, Lease, Contracts or Bank — then add files. Only you can see them unless you share a folder." : "When the owner shares an office folder with you, it shows up here."}</p>
          {data.isOwner && <div className="mt-4"><Button variant="primary" icon={FolderPlus} onClick={() => setDialog({ kind: "folder" })}>Create your first folder</Button></div>}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          {/* Folders */}
          <nav aria-label="Folders" className="space-y-1.5">
            {data.folders.map((f) => (
              <button key={f.id} onClick={() => { setSel(f.id); setQ(""); }} aria-current={sel === f.id && !q ? "true" : undefined}
                className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition ${sel === f.id && !q ? "border-accent bg-accent-soft/50" : "border-line bg-surface hover:border-line-strong"}`}>
                <Folder size={18} className="mt-0.5 shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-ink">{f.name}</span>
                  <span className="mt-0.5 flex items-center gap-1 text-[12px] text-muted">
                    {f.files.length} file{f.files.length === 1 ? "" : "s"} ·{" "}
                    {data.isOwner ? <>{f.shares?.length ? <Users size={11} /> : <Lock size={11} />} {sharedLabel(f)}</> : f.level === "edit" ? "You can add files" : "View only"}
                  </span>
                </span>
              </button>
            ))}
          </nav>

          {/* Files */}
          <section className="min-w-0 rounded-2xl border border-line bg-surface shadow-soft">
            <div className="flex flex-wrap items-start gap-3 border-b border-line px-4 py-4 sm:px-5">
              <div className="min-w-[180px] flex-1">
                {q ? <h2 className="text-[16px] font-bold text-ink">Search results</h2> : folder && <>
                  <h2 className="text-[16px] font-bold text-ink">{folder.name}</h2>
                  {folder.description && <p className="mt-0.5 text-[13px] text-muted">{folder.description}</p>}
                  {data.isOwner && <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-2">
                    {folder.shares?.length ? <Users size={13} className="text-muted" /> : <Lock size={13} className="text-muted" />}
                    {folder.shares?.length ? folder.shares.map((s) => <Badge key={s.memberId} tone={s.level === "edit" ? "info" : "neutral"}>{s.name} · {s.level === "edit" ? "can add files" : "view only"}</Badge>) : "Only you can see this folder"}
                  </p>}
                </>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative">
                  <span className="sr-only">Search files</span>
                  <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all folders" className="h-9 w-48 rounded-lg border border-line bg-surface-2 pl-8 pr-2 text-[13.5px] text-ink placeholder:text-faint focus:border-accent focus:outline-none" />
                </label>
                {!q && canAdd && <>
                  <Button icon={Upload} disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? "Working…" : "Add files"}</Button>
                  <input ref={fileRef} type="file" multiple accept={ACCEPT} className="sr-only" aria-label="Add files" onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
                </>}
                {!q && folder && data.isOwner && <>
                  <Button icon={Users} onClick={() => setDialog({ kind: "share", folder })}>Share</Button>
                  <Menu label="Folder options" trigger={({ toggle }) => <Button aria-label="Folder options" icon={MoreHorizontal} onClick={toggle} />} items={[
                    { label: "Rename / describe", icon: Pencil, onSelect: () => setDialog({ kind: "folder", folder }) },
                    { label: "Delete folder", icon: Trash2, danger: true, disabled: folder.files.length > 0, onSelect: () => { if (confirm(`Delete the folder "${folder.name}"?`)) void act(call<Data>("DELETE", `/api/office-files/folders/${folder.id}`), "Folder deleted"); } },
                  ]} />
                </>}
              </div>
            </div>

            {files.length === 0 ? (
              <p className="px-5 py-10 text-center text-[13.5px] text-muted">{q ? "No files match your search." : canAdd ? "No files yet — use Add files (PDF, photos, Word, Excel and more, up to 25 MB each)." : "No files in this folder yet."}</p>
            ) : (
              <ul className="divide-y divide-line" aria-label="Files">
                {files.map((x) => (
                  <li key={x.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                    <FileText size={18} className="shrink-0 text-muted" />
                    <a href={`/api/office-files/files/${x.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-ink hover:text-accent">{x.name}</span>
                      <span className="block truncate text-[12px] text-muted">
                        {q && `${folderOf(x.folderId)?.name} · `}{size(x.size)} · added {fmtDate(x.uploadedAt)} by {x.uploadedBy}{x.note && ` · ${x.note}`}
                      </span>
                    </a>
                    <Menu label={`Options for ${x.name}`} trigger={({ toggle }) => <button onClick={toggle} aria-label={`Options for ${x.name}`} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"><MoreHorizontal size={16} /></button>} items={fileMenu(x)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {data.isOwner && !!data.deleted?.length && (
        <details className="mt-6 rounded-2xl border border-line bg-surface px-4 py-3 sm:px-5">
          <summary className="cursor-pointer text-[13.5px] font-semibold text-ink-2">Recently removed ({data.deleted.length})</summary>
          <ul className="mt-2 divide-y divide-line">
            {data.deleted.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 py-2.5 text-[13.5px]">
                <span className="min-w-0 flex-1 truncate text-ink-2">{x.name} <span className="text-[12px] text-muted">· from {folderOf(x.folderId)?.name ?? "a folder"} · removed {x.deletedAt ? fmtDate(x.deletedAt) : ""}</span></span>
                <Button size="sm" icon={RotateCcw} disabled={busy} onClick={() => void act(call<Data>("POST", `/api/office-files/files/${x.id}/restore`), `"${x.name}" restored`)}>Restore</Button>
                <Button size="sm" icon={Trash2} disabled={busy} onClick={() => { if (confirm(`Delete "${x.name}" for good? This can't be undone.`)) void act(call<Data>("POST", `/api/office-files/files/${x.id}/purge`), "Deleted for good"); }}>Delete for good</Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <FolderDialog open={dialog?.kind === "folder"} folder={dialog?.kind === "folder" ? dialog.folder : undefined} busy={busy} onClose={() => setDialog(null)}
        onSave={async (name, description, id) => {
          const before = new Set(data.folders.map((f) => f.id));
          let created: string | undefined;
          const req = id ? call<Data>("PUT", `/api/office-files/folders/${id}`, { name, description }) : call<Data>("POST", "/api/office-files/folders", { name, description }).then((d) => { created = d.folders.find((f) => !before.has(f.id))?.id; return d; });
          const ok = await act(req, id ? "Folder saved" : `Folder "${name}" created — only you can see it`);
          if (ok) { setDialog(null); if (created) { setSel(created); setQ(""); } }
        }} />
      {dialog?.kind === "share" && <ShareDialog folder={dialog.folder} team={data.team ?? []} busy={busy} onClose={() => setDialog(null)}
        onSave={async (shares) => { if (await act(call<Data>("PUT", `/api/office-files/folders/${dialog.folder.id}`, { shares }), shares.length ? "Sharing updated" : "Folder is private again — only you can see it")) setDialog(null); }} />}
      {dialog?.kind === "file" && <FileDialog file={dialog.file} busy={busy} onClose={() => setDialog(null)}
        onSave={async (name, note) => { if (await act(call<Data>("PUT", `/api/office-files/files/${dialog.file.id}`, { name, note }), "File saved")) setDialog(null); }} />}
      {dialog?.kind === "move" && <MoveDialog file={dialog.file} folders={data.folders} busy={busy} onClose={() => setDialog(null)}
        onSave={async (folderId) => { if (await act(call<Data>("PUT", `/api/office-files/files/${dialog.file.id}`, { folderId }), `Moved to ${folderOf(folderId)?.name}`)) setDialog(null); }} />}
    </>
  );
}

function FolderDialog({ open, folder, busy, onClose, onSave }: { open: boolean; folder?: OfficeFolder; busy: boolean; onClose: () => void; onSave: (name: string, description: string, id?: string) => void }) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  useEffect(() => { if (open) { setName(folder?.name ?? ""); setDesc(folder?.description ?? ""); } }, [open, folder]);
  return (
    <Modal open={open} onClose={onClose} title={folder ? "Rename folder" : "New folder"} description={folder ? undefined : "Only you can see a new folder. You can share it with team members afterwards."}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || name.trim().length < 2} onClick={() => onSave(name.trim(), desc.trim(), folder?.id)}>{folder ? "Save" : "Create folder"}</Button></>}>
      <div className="space-y-4">
        <TextField id="of-name" label="Folder name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Licenses & EFIN" maxLength={80} />
        <TextArea id="of-desc" label="Description (optional)" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. State licenses, EFIN acceptance letter, PTIN renewals" maxLength={300} />
      </div>
    </Modal>
  );
}

function ShareDialog({ folder, team, busy, onClose, onSave }: { folder: OfficeFolder; team: { id: string; name: string; title: string }[]; busy: boolean; onClose: () => void; onSave: (shares: { memberId: string; level: "view" | "edit" }[]) => void }) {
  const [lv, setLv] = useState<Record<string, "" | "view" | "edit">>(() => Object.fromEntries((folder.shares ?? []).map((s) => [s.memberId, s.level])));
  const shares = Object.entries(lv).filter(([id, l]) => l && team.some((t) => t.id === id)).map(([memberId, level]) => ({ memberId, level: level as "view" | "edit" }));
  return (
    <Modal open onClose={onClose} title={`Share "${folder.name}"`} description="Choose who on your team can see this folder. Everyone else — including other admins — can't see it at all."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy} onClick={() => onSave(shares)}>Save sharing</Button></>}>
      {team.length === 0 ? <p className="text-[13.5px] text-muted">You don&rsquo;t have any active team members to share with yet.</p> : (
        <ul className="space-y-2">
          {team.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line px-3 py-2">
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-medium text-ink">{t.name}</span>{t.title && <span className="block text-[12px] text-muted">{t.title}</span>}</span>
              <div className="w-44">
                <SelectField id={`of-share-${t.id}`} label={`Access for ${t.name}`} value={lv[t.id] ?? ""} onChange={(e) => setLv((x) => ({ ...x, [t.id]: e.target.value as "" | "view" | "edit" }))}
                  options={[["", "No access"], ["view", "View only"], ["edit", "Can add files"]]} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[12.5px] text-muted">&ldquo;View only&rdquo; can open and download. &ldquo;Can add files&rdquo; can also upload and rename. Only you can remove files, move them or delete the folder. Every time someone else opens a file, it&rsquo;s recorded in the audit log.</p>
    </Modal>
  );
}

function FileDialog({ file, busy, onClose, onSave }: { file: OfficeFile; busy: boolean; onClose: () => void; onSave: (name: string, note: string) => void }) {
  const [name, setName] = useState(file.name);
  const [note, setNote] = useState(file.note);
  return (
    <Modal open onClose={onClose} title="Rename / add a note" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || name.trim().length < 2} onClick={() => onSave(name.trim(), note.trim())}>Save</Button></>}>
      <div className="space-y-4">
        <TextField id="of-fname" label="File name" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} />
        <TextArea id="of-fnote" label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Renews every January · policy #…" maxLength={300} />
      </div>
    </Modal>
  );
}

function MoveDialog({ file, folders, busy, onClose, onSave }: { file: OfficeFile; folders: OfficeFolder[]; busy: boolean; onClose: () => void; onSave: (folderId: string) => void }) {
  const others = folders.filter((f) => f.id !== file.folderId);
  const [to, setTo] = useState(others[0]?.id ?? "");
  return (
    <Modal open onClose={onClose} title={`Move "${file.name}"`} description="People who can see the new folder will be able to see this file."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !to} onClick={() => onSave(to)}>Move</Button></>}>
      <SelectField id="of-move" label="Move to" value={to} onChange={(e) => setTo(e.target.value)} options={others.map((f) => [f.id, f.name] as [string, string])} />
    </Modal>
  );
}
