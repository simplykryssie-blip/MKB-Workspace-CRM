"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ExternalLink, FileSpreadsheet, Mail, Pencil, Plus, ShoppingBag, Trash2, Upload } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { SelectField, TextArea, TextField } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { BACKEND, call, RemoteError } from "@/lib/sync/remote";
import { fmtDate } from "@/lib/format";

type Product = {
  id: string; slug: string; name: string; summary: string; description: string; features: string[]; priceCents: number;
  formId: string | null; leadTag: string; afterPurchase: string; sheetsUrl: string; active: boolean; position: number;
  file: { name: string; size: number; type: string } | null; updatedAt: string;
};
type Order = { id: string; productId: string; kind: "paid" | "free"; email: string; name: string; amountCents: number; contactType: string | null; contactId: string | null; createdAt: string };
type Data = { products: Product[]; orders: Order[]; stats: Record<string, { orders: number; cents: number }>; forms: { id: string; name: string; slug: string; published: boolean }[]; stripeReady: boolean };

const money = (c: number) => (c ? `$${(c / 100).toFixed(c % 100 ? 2 : 0)}` : "Free");
const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const ACCEPT = ".xlsx,.xls,.csv,.pdf,.docx,.doc,.pptx,.zip,.png,.jpg,.jpeg";

/**
 * Marketing → Shop: digital products on mkbfinancialgroup.com/shop. Paid products check out through Stripe;
 * free ones are claimed through a Form, so every person lands in Leads. The file is emailed as a private link.
 */
export function ShopPage() {
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Product | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadFor, setUploadFor] = useState<string | null>(null);

  const load = useCallback(() => call<Data>("GET", "/api/shop").then((d) => { setData(d); setError(""); }).catch((e) => setError(e instanceof RemoteError ? e.message : "Couldn't load the shop.")), []);
  useEffect(() => { if (BACKEND) void load(); }, [load]);

  const run = async (p: Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await p; await load(); toast(ok); return true; } catch (e) { toast(e instanceof RemoteError ? e.message : "That didn't work — try again.", "info"); return false; } finally { setBusy(false); }
  };

  const upload = async (list: FileList | null) => {
    const f = list?.[0];
    if (!f || !uploadFor) return;
    if (f.size > 25 * 1024 * 1024) { toast("Files can be up to 25 MB.", "info"); return; }
    setBusy(true);
    try {
      const r = await fetch(`/api/shop/${uploadFor}/file`, { method: "POST", credentials: "same-origin", headers: { "content-type": f.type || "application/octet-stream", "x-file-name": encodeURIComponent(f.name) }, body: f });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? "Upload failed");
      await load();
      toast(`"${f.name}" uploaded`);
    } catch (e) { toast(e instanceof Error ? e.message : "Upload failed", "info"); } finally { setBusy(false); setUploadFor(null); if (fileRef.current) fileRef.current.value = ""; }
  };

  if (!BACKEND) return <><PageHeader title="Shop" subtitle="Digital products on your website." /><p className="text-[14px] text-muted">The shop is available when the CRM is connected to its server.</p></>;
  if (error && !data) return <><PageHeader title="Shop" /><p className="rounded-xl border border-line bg-surface p-6 text-[14px] text-muted">{error}</p></>;
  if (!data) return <div className="grid min-h-[40vh] place-items-center text-[14px] text-muted" role="status">Loading…</div>;

  const byId = new Map(data.products.map((p) => [p.id, p]));
  const toggle = (p: Product) => run(call("PUT", `/api/shop/${p.id}`, { ...p, price: p.priceCents / 100, active: !p.active }), p.active ? `${p.name} is off the website` : `${p.name} is live at /shop/${p.slug}`);

  return (
    <>
      <PageHeader
        title="Shop"
        subtitle="Digital products on mkbfinancialgroup.com/shop. Buyers and free sign-ups land in Leads, and the file is emailed to them automatically."
        actions={<><Button icon={ExternalLink} onClick={() => window.open("/site/shop", "_blank", "noopener")}>View shop</Button><Button variant="primary" icon={Plus} onClick={() => setEdit("new")}>New product</Button></>}
      />
      <input ref={fileRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => void upload(e.target.files)} />
      {!data.stripeReady && <p className="mb-4 rounded-xl border border-line bg-accent-soft/40 px-4 py-3 text-[13.5px] text-ink-2">Stripe isn&apos;t connected for MKB yet, so only free products can go live.</p>}

      {data.products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center">
          <ShoppingBag className="mx-auto text-muted" size={28} />
          <p className="mt-3 text-[15px] font-semibold text-ink">No products yet</p>
          <p className="mx-auto mt-1 max-w-md text-[13.5px] text-muted">Add a product, upload the file people receive, then switch it on.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.products.map((p) => {
            const st = data.stats[p.id];
            const form = data.forms.find((f) => f.id === p.formId);
            return (
              <section key={p.id} className="rounded-2xl border border-line bg-surface p-5 shadow-soft">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[16px] font-bold text-ink">{p.name}</h2>
                      <Badge tone={p.active ? "success" : "neutral"}>{p.active ? "Live" : "Off"}</Badge>
                      <Badge tone="info">{money(p.priceCents)}</Badge>
                    </div>
                    <p className="mt-1 text-[13px] text-muted">{p.summary || "No summary yet."}</p>
                    <p className="mt-1 text-[12.5px] text-ink-2">mkbfinancialgroup.com/shop/{p.slug}</p>
                  </div>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px]">
                  <div><dt className="text-muted">{p.priceCents ? "Sales" : "Sign-ups"}</dt><dd className="font-semibold text-ink">{st?.orders ?? 0}{p.priceCents && st?.cents ? ` · ${money(st.cents)}` : ""}</dd></div>
                  <div><dt className="text-muted">Lead tag</dt><dd className="font-semibold text-ink">{p.leadTag || p.name}</dd></div>
                  <div className="col-span-2"><dt className="text-muted">File people receive</dt><dd className="flex items-center gap-1.5 font-semibold text-ink">{p.file ? <><FileSpreadsheet size={14} className="text-accent" />{p.file.name} <span className="font-normal text-muted">({size(p.file.size)})</span></> : <span className="text-danger">None uploaded yet</span>}</dd></div>
                  {!p.priceCents && <div className="col-span-2"><dt className="text-muted">Sign-up form</dt><dd className="font-semibold text-ink">{form ? <>{form.name}{!form.published && <span className="ml-1 font-normal text-danger">(not published)</span>}</> : <span className="text-danger">None chosen</span>}</dd></div>}
                </dl>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" variant={p.active ? "secondary" : "primary"} disabled={busy} onClick={() => void toggle(p)}>{p.active ? "Turn off" : "Turn on"}</Button>
                  <Button size="sm" icon={Pencil} onClick={() => setEdit(p)}>Edit</Button>
                  <Button size="sm" icon={Upload} disabled={busy} onClick={() => { setUploadFor(p.id); fileRef.current?.click(); }}>{p.file ? "Replace file" : "Upload file"}</Button>
                  {p.file && <Button size="sm" icon={Download} onClick={() => { window.location.href = `/api/shop/${p.id}/file`; }}>Download</Button>}
                  {p.active && <Button size="sm" icon={ExternalLink} onClick={() => window.open(`/site/shop/${p.slug}`, "_blank", "noopener")}>View page</Button>}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <section className="mt-6 rounded-2xl border border-line bg-surface shadow-soft">
        <h2 className="border-b border-line px-5 py-4 text-[15px] font-bold text-ink">Recent orders and sign-ups</h2>
        {data.orders.length === 0 ? <p className="px-5 py-6 text-[13.5px] text-muted">None yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13.5px]">
              <thead className="text-[12px] text-muted"><tr><th className="px-5 py-2 font-semibold">Date</th><th className="px-3 py-2 font-semibold">Person</th><th className="px-3 py-2 font-semibold">Product</th><th className="px-3 py-2 font-semibold">Amount</th><th className="px-3 py-2" /></tr></thead>
              <tbody>
                {data.orders.map((o) => (
                  <tr key={o.id} className="border-t border-line">
                    <td className="px-5 py-2.5 whitespace-nowrap">{fmtDate(o.createdAt)}</td>
                    <td className="px-3 py-2.5">{o.contactId ? <a className="font-semibold text-ink underline-offset-2 hover:underline" href={o.contactType === "client" ? `/clients/${o.contactId}` : `/leads/${o.contactId}`}>{o.name || o.email}</a> : <span className="font-semibold">{o.name || o.email}</span>}<div className="text-[12px] text-muted">{o.email}</div></td>
                    <td className="px-3 py-2.5">{byId.get(o.productId)?.name ?? "Removed product"}</td>
                    <td className="px-3 py-2.5">{o.kind === "free" ? "Free" : money(o.amountCents)}</td>
                    <td className="px-3 py-2.5 text-right">{o.email && <Button size="sm" icon={Mail} disabled={busy} onClick={() => void run(call("POST", `/api/shop/orders/${o.id}/resend`), `New download link sent to ${o.email}`)}>Send link again</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {edit && <ProductDialog product={edit === "new" ? null : edit} forms={data.forms} busy={busy} onClose={() => setEdit(null)}
        onDelete={edit !== "new" ? async () => { if (await run(call("DELETE", `/api/shop/${edit.id}`), "Product deleted")) setEdit(null); } : undefined}
        onSave={async (v) => { if (await run(edit === "new" ? call("POST", "/api/shop", v) : call("PUT", `/api/shop/${edit.id}`, { ...v, active: edit.active }), edit === "new" ? "Product added. Upload its file, then turn it on." : "Product saved")) setEdit(null); }} />}
    </>
  );
}

function ProductDialog({ product: p, forms, busy, onClose, onSave, onDelete }: { product: Product | null; forms: Data["forms"]; busy: boolean; onClose: () => void; onSave: (v: Record<string, unknown>) => void; onDelete?: () => void }) {
  const [v, setV] = useState({
    name: p?.name ?? "", slug: p?.slug ?? "", price: p ? String(p.priceCents / 100) : "0", summary: p?.summary ?? "", description: p?.description ?? "",
    features: (p?.features ?? []).join("\n"), formId: p?.formId ?? "", leadTag: p?.leadTag ?? "", afterPurchase: p?.afterPurchase ?? "", sheetsUrl: p?.sheetsUrl ?? "", position: String(p?.position ?? 0),
  });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const free = Number(v.price) === 0;
  return (
    <Modal open onClose={onClose} size="lg" title={p ? `Edit ${p.name}` : "New product"} description="Shown on mkbfinancialgroup.com/shop once the product is turned on."
      footer={<>{onDelete && <Button variant="ghost" icon={Trash2} disabled={busy} onClick={onDelete}>Delete</Button>}<span className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || v.name.trim().length < 2} onClick={() => onSave({ ...v, price: Number(v.price), position: Number(v.position) })}>{p ? "Save" : "Add product"}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Product name" required value={v.name} onChange={set("name")} />
        <TextField label="Price ($)" hint="0 = free" type="number" min="0" step="0.01" value={v.price} onChange={set("price")} />
        <TextField label="Web address" hint={`/shop/${v.slug || "…"}`} placeholder="money-reset-planner" value={v.slug} onChange={set("slug")} />
        <TextField label="Lead tag" hint="Added to everyone who gets it" placeholder={v.name} value={v.leadTag} onChange={set("leadTag")} />
        <div className="sm:col-span-2"><TextField label="One-line summary" value={v.summary} onChange={set("summary")} /></div>
        <div className="sm:col-span-2"><TextArea label="About (a blank line starts a new paragraph)" rows={4} value={v.description} onChange={set("description")} /></div>
        <div className="sm:col-span-2"><TextArea label="What's inside (one per line)" rows={5} value={v.features} onChange={set("features")} /></div>
        {free && <div className="sm:col-span-2"><SelectField label="Sign-up form (free products)" value={v.formId} onChange={set("formId")} options={[["", "Choose a form…"], ...forms.map((f) => [f.id, `${f.name}${f.published ? "" : " (not published)"}`] as [string, string])]} /></div>}
        <div className="sm:col-span-2"><TextField label="Google Sheets link (optional)" hint={free ? "For people without Excel. Shown in the email and on the thank-you page. Share the sheet as “Anyone with the link: Viewer”." : "For people without Excel. Shown in the delivery email only. Anyone with this link can copy the sheet, so it can be passed around."} placeholder="https://docs.google.com/spreadsheets/d/…" value={v.sheetsUrl} onChange={set("sheetsUrl")} /></div>
        <div className="sm:col-span-2"><TextArea label="Extra note in the delivery email (optional)" rows={2} value={v.afterPurchase} onChange={set("afterPurchase")} /></div>
        <TextField label="Order in the shop" type="number" min="0" value={v.position} onChange={set("position")} />
      </div>
    </Modal>
  );
}
