/**
 * MKB Shop (mkbfinancialgroup.com/shop): digital products such as the Money Reset planners.
 *
 * Products live in the CRM (Marketing → Shop), not in code: name, price, page text, the file
 * people receive, and an on/off switch.
 *  - A paid product's Buy button opens Stripe Checkout on MKB's own account. When Stripe confirms
 *    the payment, the order is recorded, the buyer is added to Leads (or noted on their client
 *    profile) with the product's tag, and they get an email with a private download link.
 *  - A free product is claimed through one of the Forms (chosen on the product), so the person
 *    lands in Leads the usual way; the form's submission then emails the download link.
 * Download links are private, last 30 days and count each download. Server-only.
 */
import { all, badRequest, HttpError, json, notFound, now, one, rateLimit, run, stripeKey, type AppEnv } from "./core";
import { randomId, randomToken, sha256 } from "./crypto";
import { audit, requirePermission, sendEmail, type Actor } from "./identity";
import { notify } from "./notifications";
import { linkOrigin } from "./books-intake";
import { publicAssetOrigin } from "./email";
import { renderEmail } from "@/lib/email/templates";
import type { Section, StoreCard } from "@/lib/website/types";
import type { CheckoutSession } from "./monarch-sales";

export type ShopProduct = {
  id: string; slug: string; name: string; summary: string; description: string; features: string[];
  priceCents: number; formId: string | null; leadTag: string; afterPurchase: string; sheetsUrl: string; active: boolean; position: number;
  file: { name: string; size: number; type: string } | null; createdAt: string; updatedAt: string;
};
type Row = { id: string; slug: string; name: string; summary: string; description: string; features: string; price_cents: number; form_id: string | null; lead_tag: string; after_purchase: string; sheets_url: string | null; active: number; position: number; file_key: string | null; file_name: string | null; file_type: string | null; file_size: number | null; created_at: string; updated_at: string };

const DOWNLOAD_DAYS = 30;
const MAX_FILE = 25 * 1024 * 1024;
const FILE_TYPES: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xls: "application/vnd.ms-excel", csv: "text/csv",
  pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", zip: "application/zip", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
};
const usd = (c: number) => (c % 100 ? `$${(c / 100).toFixed(2)}` : `$${(c / 100).toLocaleString("en-US")}`);
const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);
export const priceText = (p: { priceCents: number }) => (p.priceCents ? usd(p.priceCents) : "Free");

const toProduct = (r: Row): ShopProduct => ({
  id: r.id, slug: r.slug, name: r.name, summary: r.summary, description: r.description, features: json<string[]>(r.features, []),
  priceCents: r.price_cents, formId: r.form_id, leadTag: r.lead_tag, afterPurchase: r.after_purchase, sheetsUrl: r.sheets_url ?? "", active: !!r.active, position: r.position,
  file: r.file_key ? { name: r.file_name ?? "file", size: r.file_size ?? 0, type: r.file_type ?? "" } : null, createdAt: r.created_at, updatedAt: r.updated_at,
});

/* ---------------------------------------------------------------- staff */

export async function listShop(env: AppEnv, a: Actor) {
  requirePermission(a, "campaigns", "view");
  const [products, orders, forms] = await Promise.all([
    all<Row>(env.DB, "SELECT * FROM shop_products ORDER BY position, created_at"),
    all<{ id: string; product_id: string; kind: string; email: string; name: string; amount_cents: number; contact_type: string | null; contact_id: string | null; created_at: string }>(env.DB, "SELECT id, product_id, kind, email, name, amount_cents, contact_type, contact_id, created_at FROM shop_orders ORDER BY created_at DESC LIMIT 200"),
    all<{ id: string; name: string; slug: string; status: string }>(env.DB, "SELECT id, name, slug, status FROM forms ORDER BY name"),
  ]);
  const stats = await all<{ product_id: string; n: number; cents: number }>(env.DB, "SELECT product_id, COUNT(*) AS n, COALESCE(SUM(amount_cents), 0) AS cents FROM shop_orders GROUP BY product_id");
  return {
    products: products.map(toProduct),
    orders: orders.map((o) => ({ id: o.id, productId: o.product_id, kind: o.kind, email: o.email, name: o.name, amountCents: o.amount_cents, contactType: o.contact_type, contactId: o.contact_id, createdAt: o.created_at })),
    stats: Object.fromEntries(stats.map((s) => [s.product_id, { orders: s.n, cents: s.cents }])),
    forms: forms.map((f) => ({ id: f.id, name: f.name, slug: f.slug, published: f.status === "published" })),
    stripeReady: !!stripeKey(env, "mkb"),
  };
}

/** A Google Sheets link turned into its "Make a copy" form, so each person gets their own copy. "" when blank. */
export function sheetsCopyUrl(raw: string) {
  if (!raw) return "";
  const m = raw.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);
  if (!m) throw badRequest("The Google Sheets link should start with https://docs.google.com/spreadsheets/d/…");
  return `https://docs.google.com/spreadsheets/d/${m[1]}/copy`;
}
function readInput(b: Record<string, unknown>) {
  const name = clean(b.name, 120);
  if (!name) throw badRequest("Give the product a name.");
  const slug = clean(b.slug || name, 80).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) throw badRequest("Give the product a web address.");
  const dollars = Number(b.price ?? 0);
  if (!Number.isFinite(dollars) || dollars < 0 || dollars > 10000) throw badRequest("Enter a price from $0 to $10,000.");
  const priceCents = Math.round(dollars * 100);
  if (priceCents > 0 && priceCents < 50) throw badRequest("Stripe's smallest charge is $0.50. Use $0 for a free product.");
  const features = (Array.isArray(b.features) ? b.features : String(b.features ?? "").split("\n")).map((x) => clean(x, 200)).filter(Boolean).slice(0, 20);
  const sheetsUrl = sheetsCopyUrl(clean(b.sheetsUrl, 500));
  return {
    name, slug, priceCents, features, sheetsUrl,
    summary: clean(b.summary, 300), description: clean(b.description, 4000),
    formId: clean(b.formId, 80) || null, leadTag: clean(b.leadTag, 60), afterPurchase: clean(b.afterPurchase, 600),
    active: !!b.active, position: Math.max(0, Math.min(999, Math.round(Number(b.position) || 0))),
  };
}
async function checkReady(env: AppEnv, v: ReturnType<typeof readInput>, id: string | null) {
  if (await one(env.DB, "SELECT 1 FROM shop_products WHERE slug = ? AND id != ?", v.slug, id ?? "")) throw badRequest("Another product already uses that web address.");
  if (v.formId && !(await one(env.DB, "SELECT 1 FROM forms WHERE id = ?", v.formId))) throw badRequest("That form no longer exists.");
  if (!v.active) return;
  const file = id ? await one<{ file_key: string | null }>(env.DB, "SELECT file_key FROM shop_products WHERE id = ?", id) : null;
  if (!file?.file_key) throw badRequest("Upload the file people will receive before turning the product on.");
  if (v.priceCents === 0) {
    if (!v.formId) throw badRequest("A free product needs a sign-up form, so people land in Leads before they get the file.");
    const f = await one<{ status: string }>(env.DB, "SELECT status FROM forms WHERE id = ?", v.formId);
    if (f?.status !== "published") throw badRequest("Publish the sign-up form first (Forms), then turn the product on.");
  } else if (!stripeKey(env, "mkb")) throw badRequest("Stripe isn't connected for MKB yet, so paid products can't be turned on.");
}

export async function createProduct(env: AppEnv, a: Actor, b: Record<string, unknown>) {
  requirePermission(a, "campaigns", "settings");
  const v = readInput({ ...b, active: false });
  await checkReady(env, v, null);
  const id = randomId("sp");
  const t = now();
  await run(env.DB, "INSERT INTO shop_products (id, slug, name, summary, description, features, price_cents, form_id, lead_tag, after_purchase, sheets_url, active, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)",
    id, v.slug, v.name, v.summary, v.description, JSON.stringify(v.features), v.priceCents, v.formId, v.leadTag, v.afterPurchase, v.sheetsUrl, v.position, t, t);
  await audit(env.DB, a, { action: "Record update", resource: `Shop product ${id}`, meta: `Created “${v.name}”` });
  return { id };
}

export async function updateProduct(env: AppEnv, a: Actor, id: string, b: Record<string, unknown>) {
  requirePermission(a, "campaigns", "settings");
  if (!(await one(env.DB, "SELECT 1 FROM shop_products WHERE id = ?", id))) throw notFound("Product not found.");
  const v = readInput(b);
  await checkReady(env, v, id);
  await run(env.DB, "UPDATE shop_products SET slug = ?, name = ?, summary = ?, description = ?, features = ?, price_cents = ?, form_id = ?, lead_tag = ?, after_purchase = ?, sheets_url = ?, active = ?, position = ?, updated_at = ? WHERE id = ?",
    v.slug, v.name, v.summary, v.description, JSON.stringify(v.features), v.priceCents, v.formId, v.leadTag, v.afterPurchase, v.sheetsUrl, v.active ? 1 : 0, v.position, now(), id);
  await audit(env.DB, a, { action: "Record update", resource: `Shop product ${id}`, meta: `Saved “${v.name}”${v.active ? " (on)" : " (off)"}` });
  return { ok: true };
}

export async function deleteProduct(env: AppEnv, a: Actor, id: string) {
  requirePermission(a, "campaigns", "settings");
  const p = await one<Row>(env.DB, "SELECT * FROM shop_products WHERE id = ?", id);
  if (!p) throw notFound("Product not found.");
  if (await one(env.DB, "SELECT 1 FROM shop_orders WHERE product_id = ?", id)) throw badRequest("This product has orders, so it can't be deleted. Turn it off instead.");
  await run(env.DB, "DELETE FROM shop_products WHERE id = ?", id);
  if (p.file_key) await env.FILES.delete(p.file_key).catch(() => undefined);
  await audit(env.DB, a, { action: "Record update", resource: `Shop product ${id}`, meta: `Deleted “${p.name}”` });
  return { ok: true };
}

/** The file buyers receive (raw body; the file name in the x-file-name header). Replaces any earlier file. */
export async function uploadProductFile(env: AppEnv, a: Actor, id: string, req: Request) {
  requirePermission(a, "campaigns", "settings");
  const p = await one<Row>(env.DB, "SELECT * FROM shop_products WHERE id = ?", id);
  if (!p) throw notFound("Product not found.");
  const name = clean(decodeURIComponent(req.headers.get("x-file-name") ?? ""), 150).replace(/[\\/"<>]/g, "");
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  const type = FILE_TYPES[ext];
  if (!name || !type) throw badRequest("Upload an Excel, PDF, Word, PowerPoint, ZIP or image file.");
  const buf = await req.arrayBuffer();
  if (!buf.byteLength) throw badRequest("That file is empty.");
  if (buf.byteLength > MAX_FILE) throw badRequest("Files can be up to 25 MB.");
  const key = `shop/${id}/${randomId("f")}.${ext}`;
  await env.FILES.put(key, buf, { httpMetadata: { contentType: type } });
  await run(env.DB, "UPDATE shop_products SET file_key = ?, file_name = ?, file_type = ?, file_size = ?, updated_at = ? WHERE id = ?", key, name, type, buf.byteLength, now(), id);
  // Old links keep working: they read the product's current file.
  if (p.file_key) await env.FILES.delete(p.file_key).catch(() => undefined);
  await audit(env.DB, a, { action: "Record update", resource: `Shop product ${id}`, meta: `Uploaded ${name}` });
  return { ok: true, file: { name, size: buf.byteLength, type } };
}

/** Staff: download the product's file to check it. */
export async function productFile(env: AppEnv, a: Actor, id: string) {
  requirePermission(a, "campaigns", "view");
  const p = await one<Row>(env.DB, "SELECT * FROM shop_products WHERE id = ?", id);
  if (!p?.file_key) throw notFound("No file uploaded yet.");
  return fileResponse(env, p);
}

/** Staff: email someone a fresh download link (a lost email, an expired link, a comp copy). */
export async function resendLink(env: AppEnv, a: Actor, orderId: string) {
  requirePermission(a, "campaigns", "edit");
  const o = await one<{ id: string; product_id: string; email: string; name: string }>(env.DB, "SELECT id, product_id, email, name FROM shop_orders WHERE id = ?", orderId);
  if (!o) throw notFound("Order not found.");
  if (!o.email) throw badRequest("This order has no email address.");
  const p = await one<Row>(env.DB, "SELECT * FROM shop_products WHERE id = ?", o.product_id);
  if (!p?.file_key) throw badRequest("The product has no file to send.");
  await sendDownload(env, toProduct(p), o.id, o.email, o.name, "resend");
  await audit(env.DB, a, { action: "Record update", resource: `Shop order ${o.id}`, meta: `Re-sent the ${p.name} download link` });
  return { ok: true };
}

/* ---------------------------------------------------------------- public pages */

async function activeProduct(env: AppEnv, slug: string) {
  const r = await one<Row>(env.DB, "SELECT * FROM shop_products WHERE slug = ? AND active = 1", slug);
  return r ? toProduct(r) : null;
}
export async function shopCards(env: AppEnv): Promise<StoreCard[]> {
  return (await all<Row>(env.DB, "SELECT * FROM shop_products WHERE active = 1 ORDER BY position, created_at")).map(toProduct)
    .map((p) => ({ slug: p.slug, name: p.name, price: priceText(p), summary: p.summary, href: `/shop/${p.slug}` }));
}

/** /shop, /shop/<product>, /shop/<product>/thanks */
export async function shopSections(env: AppEnv, parts: string[], query: URLSearchParams): Promise<{ title: string; description: string; sections: Section[] } | null> {
  if (parts.length === 1) {
    return {
      title: "Shop", description: "Money tools from MKB Financial Group: budget calculators, planners and guides.",
      sections: [
        { id: "sh-h", type: "hero", eyebrow: "MKB Financial Group", title: "Shop", body: "Practical money tools you can start using today. Instant download." },
        { id: "sh-g", type: "store", tone: "warm", products: await shopCards(env) },
        { id: "sh-c", type: "cta", title: "Need help with your taxes or books?", body: "MKB Financial Group prepares individual and business returns and keeps small-business books clean all year.", buttons: [{ label: "Start your tax return", href: "/f/start-tax-prep" }] },
      ],
    };
  }
  const p = await activeProduct(env, parts[1]);
  if (!p) return null;
  if (parts[2] === "thanks") {
    const paid = p.priceCents > 0;
    return {
      title: "Thank you", description: "",
      sections: [{ id: "sh-t", type: "hero", eyebrow: paid ? "Payment received" : "It's on the way", title: paid ? "Thank you for your purchase!" : "Check your email", body: [paid ? `Your copy of ${p.name} is on its way to your inbox, with a private download link. Stripe is emailing your receipt separately.` : `We just emailed you a private link to download ${p.name}. If you don't see it in a few minutes, check your spam or promotions folder.`, p.afterPurchase].filter(Boolean).join("\n\n"), buttons: [...(!paid && p.sheetsUrl ? [{ label: "Open in Google Sheets", href: p.sheetsUrl, style: "gold" as const }] : []), { label: "Back to the shop", href: "/shop", style: (!paid && p.sheetsUrl ? "outline" : "gold") as "outline" | "gold" }] }],
    };
  }
  void query;
  const free = p.priceCents === 0;
  const form = free && p.formId ? await one<{ slug: string; status: string }>(env.DB, "SELECT slug, status FROM forms WHERE id = ?", p.formId) : null;
  const buy = `/api/public/shop/buy/${encodeURIComponent(p.slug)}`;
  const action = free ? { label: "Get it free", href: "#get", style: "gold" as const } : { label: `Buy now · ${usd(p.priceCents)}`, href: buy, style: "gold" as const };
  const sections: Section[] = [{ id: "sh-p", type: "hero", eyebrow: free ? "Free download" : `${usd(p.priceCents)} · instant download`, title: p.name, body: p.summary, buttons: [action, { label: "All products", href: "/shop", style: "outline" }] }];
  if (p.description) sections.push({ id: "sh-d", type: "text", title: "About", body: p.description });
  if (p.features.length) sections.push({ id: "sh-f", type: "cards", tone: "warm", title: "What's inside", columns: p.features.length > 4 ? 3 : 2, items: p.features.map((f) => ({ title: f })) });
  if (free && form?.status === "published") sections.push({ id: "get", type: "form", title: `Get your free copy`, body: "Tell us where to send it. Your download link arrives by email in a minute.", formSlug: form.slug, afterHref: `/shop/${p.slug}/thanks` });
  if (!free) sections.push({ id: "sh-c", type: "cta", title: `Get the ${p.name}`, body: `${usd(p.priceCents)}, one time. Secure checkout through Stripe, then an instant download by email. Opens in Google Sheets or Excel.`, buttons: [{ label: `Buy now · ${usd(p.priceCents)}`, href: buy }] });
  return { title: p.name, description: p.summary, sections };
}

function shopOrigin(env: AppEnv, req: Request) {
  const host = (req.headers.get("host") ?? "").toLowerCase().split(":")[0];
  const own = (env.WEBSITE_HOSTS ?? "").toLowerCase().split(",").map((h) => h.trim()).includes(host);
  return own ? `https://${host}` : `${env.APP_ORIGIN ?? new URL(req.url).origin}/site`;
}

/** Buy button: Stripe Checkout on MKB's account. */
export async function shopCheckout(env: AppEnv, req: Request, slug: string, ip: string) {
  const origin = shopOrigin(env, req);
  if (!(await rateLimit(env.DB, `shop-buy:${ip}`, 20, 10))) throw new HttpError(429, "Too many tries. Please wait a few minutes.", "rate_limited");
  const p = await activeProduct(env, slug);
  if (!p) return Response.redirect(`${origin}/shop`, 303);
  const back = `${origin}/shop/${encodeURIComponent(p.slug)}`;
  if (!p.priceCents || !stripeKey(env, "mkb")) return Response.redirect(back, 303);
  const form = new URLSearchParams({
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(p.priceCents),
    "line_items[0][price_data][product_data][name]": p.name,
    "metadata[shop_product_id]": p.id,
    "payment_intent_data[metadata][shop_product_id]": p.id,
    "payment_intent_data[description]": `MKB Shop: ${p.name}`,
    allow_promotion_codes: "true",
    success_url: `${back}/thanks`,
    cancel_url: back,
  });
  if (p.summary) form.set("line_items[0][price_data][product_data][description]", p.summary.slice(0, 300));
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", { method: "POST", headers: { authorization: `Bearer ${stripeKey(env, "mkb")}`, "content-type": "application/x-www-form-urlencoded" }, body: form });
  const s = (await res.json().catch(() => ({}))) as { url?: string; error?: { message?: string } };
  if (!res.ok || !s.url) { console.error("shop checkout", res.status, s.error?.message); return Response.redirect(back, 303); }
  return Response.redirect(s.url, 303);
}

/* ---------------------------------------------------------------- delivery */

const NORM = "replace(replace(replace(replace(replace(phone, '(', ''), ')', ''), '-', ''), ' ', ''), '+1', '')";

/** Adds the buyer to Leads (or notes the purchase on their client profile). */
async function recordContact(env: AppEnv, p: ShopProduct, g: { name: string; email: string; phone: string }, paid: string) {
  const t = now();
  const digits = g.phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const text = `Bought ${p.name} in the MKB Shop (${paid})`;
  const c = await one<{ id: string }>(env.DB, `SELECT id FROM clients WHERE status NOT IN ('prospect', 'declined') AND ((? != '' AND lower(email) = ?) OR (length(?) = 10 AND ${NORM} = ?)) LIMIT 1`, g.email, g.email, digits, digits);
  if (c) {
    await run(env.DB, "INSERT INTO client_activity (id, client_id, kind, text, actor, at) VALUES (?, ?, 'message', ?, 'client', ?)", randomId("x"), c.id, text, t);
    return { type: "client" as const, id: c.id };
  }
  const tag = p.leadTag || p.name;
  const l = await one<{ id: string; tags: string }>(env.DB, `SELECT id, tags FROM leads WHERE status = 'open' AND ((? != '' AND lower(email) = ?) OR (length(?) = 10 AND ${NORM} = ?)) ORDER BY last_activity_at DESC LIMIT 1`, g.email, g.email, digits, digits);
  if (l) {
    const tags = [...new Set([...json<string[]>(l.tags, []), tag])];
    await env.DB.batch([
      env.DB.prepare("UPDATE leads SET tags = ?, phone = CASE WHEN phone = '' THEN ? ELSE phone END, last_activity_at = ?, rev = rev + 1 WHERE id = ?").bind(JSON.stringify(tags), g.phone, t, l.id),
      env.DB.prepare("INSERT INTO lead_activity (id, lead_id, kind, text, actor, at) VALUES (?, ?, 'lead', ?, 'client', ?)").bind(randomId("x"), l.id, text, t),
    ]);
    return { type: "lead" as const, id: l.id };
  }
  const owner = await one<{ id: string }>(env.DB, "SELECT m.id FROM members m JOIN roles r ON r.id = m.role_id WHERE r.is_owner = 1 AND m.status = 'active' LIMIT 1");
  const stage = await one<{ id: string }>(env.DB, "SELECT id FROM lead_stages ORDER BY position LIMIT 1");
  if (!owner || !stage) return null;
  const id = `L-${randomId("s").slice(2)}`;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO leads (id, type, name, contact_name, email, phone, address, business, source, source_detail, interests, est_value, owner_id, stage_id, status, priority, tags, created_at, last_activity_at) VALUES (?, 'individual', ?, NULL, ?, ?, NULL, NULL, 'Website', ?, '[]', 0, ?, ?, 'open', 'medium', ?, ?, ?)")
      .bind(id, g.name || g.email || "Shop customer", g.email, g.phone, `Shop: ${p.name}`, owner.id, stage.id, JSON.stringify([tag, "Shop customer"]), t, t),
    env.DB.prepare("INSERT INTO lead_activity (id, lead_id, kind, text, actor, at) VALUES (?, ?, 'lead', ?, 'system', ?)").bind(randomId("x"), id, `Lead created: ${text.charAt(0).toLowerCase()}${text.slice(1)}`, t),
  ]);
  return { type: "lead" as const, id };
}

async function sendDownload(env: AppEnv, p: ShopProduct, orderId: string, to: string, name: string, why: "paid" | "free" | "resend") {
  const token = randomToken(24);
  const t = now();
  await run(env.DB, "INSERT INTO shop_download_links (token_hash, order_id, product_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)", await sha256(token), orderId, p.id, t, new Date(Date.now() + DOWNLOAD_DAYS * 864e5).toISOString());
  const first = name.trim().split(/\s+/)[0] || "there";
  const url = `${linkOrigin(env)}/api/public/shop/download/${token}`;
  const e = renderEmail({
    wording: {
      subject: why === "paid" ? `Your purchase: ${p.name}` : `Your ${p.name} is here`,
      heading: why === "paid" ? `Thank you, ${first}!` : `Here's your ${p.name}, ${first}`,
      intro: why === "paid" ? `Your copy of ${p.name} is ready. Stripe is emailing your receipt separately.` : `Thanks for signing up. Your private download link for ${p.name} is below.`,
      docsNote: "",
      steps: `${p.sheetsUrl ? `No Excel? Tap "Open in Google Sheets" below to get your own copy in Google Sheets (free; sign in to Google first).\nHave Excel? Download the file with the button below. The link works for ${DOWNLOAD_DAYS} days.` : `Download the file with the button below. The link works for ${DOWNLOAD_DAYS} days.\nNo Excel? Upload the file to Google Drive and open it with Google Sheets (free), or open it at office.com.`}\nStart on the "Start Here" tab and fill in the gold boxes. Everything else does the math for you.${p.afterPurchase ? `\n${p.afterPurchase}` : ""}`,
      button: p.sheetsUrl ? "Download the Excel file" : "Download my file",
      closing: "Questions? Just reply to this email. Follow Krystal Shanelle on Facebook for weekly money tips.",
    },
    docsTitle: "", vars: {}, buttonUrl: url, logoUrl: `${publicAssetOrigin(env)}/brand/mkb-seal-192.png`,
    secondary: [
      ...(p.sheetsUrl ? [{ lead: "No Excel? Use Google Sheets instead.", label: "Open in Google Sheets", url: p.sheetsUrl }] : []),
      { lead: "Need your taxes done this year?", label: "Start your tax return", url: `${linkOrigin(env)}/f/start-tax-prep` },
    ],
  });
  await sendEmail(env, { to, template: "shop_download", subject: e.subject, text: e.text, html: e.html });
}

/** Stripe webhook: a shop checkout was paid. Null when it isn't one. */
export async function shopPurchase(env: AppEnv, s: CheckoutSession & { metadata?: Record<string, string> | null }) {
  const id = s.metadata?.shop_product_id;
  if (!id) return null;
  const r = await one<Row>(env.DB, "SELECT * FROM shop_products WHERE id = ?", id);
  if (!r) return null;
  const p = toProduct(r);
  const ref = s.payment_intent ?? s.id;
  if (await one(env.DB, "SELECT 1 FROM shop_orders WHERE reference = ?", ref)) return { received: true, duplicate: true };
  const g = { name: clean(s.customer_details?.name, 120), email: clean(s.customer_details?.email, 160).toLowerCase(), phone: clean(s.customer_details?.phone, 30) };
  const cents = Math.max(0, Math.round(s.amount_total ?? p.priceCents));
  const orderId = randomId("so");
  try {
    await run(env.DB, "INSERT INTO shop_orders (id, product_id, kind, email, name, amount_cents, reference, created_at) VALUES (?, ?, 'paid', ?, ?, ?, ?, ?)", orderId, p.id, g.email, g.name, cents, ref, now());
  } catch (e) {
    if (e instanceof Error && /UNIQUE/i.test(e.message)) return { received: true, duplicate: true };
    throw e;
  }
  try {
    const c = await recordContact(env, p, g, usd(cents));
    if (c) await run(env.DB, "UPDATE shop_orders SET contact_type = ?, contact_id = ? WHERE id = ?", c.type, c.id, orderId);
    if (g.email && p.file) await sendDownload(env, p, orderId, g.email, g.name, "paid");
    await notify(env, { module: "campaigns" }, { kind: "payment", title: `Shop sale: ${p.name} (${usd(cents)})`, body: `${g.name || g.email || "A customer"} bought ${p.name}. The download link was emailed.`, href: c ? (c.type === "lead" ? `/leads/${c.id}` : `/clients/${c.id}`) : "/shop" });
  } catch (e) {
    // The payment is recorded; a delivery problem goes to the owner instead of failing the webhook.
    console.error("shop delivery", e instanceof Error ? e.message : e);
    await notify(env, { module: "campaigns" }, { kind: "payment", title: `Shop sale needs a hand: ${p.name}`, body: `${g.email || "A customer"} paid, but the download email didn't go out. Open Shop and use "Send link again".`, href: "/shop" }).catch(() => undefined);
  }
  return { received: true, shop: orderId };
}

/** A sign-up form was submitted: if a free product uses that form, email the file. */
export async function deliverFreeForForm(env: AppEnv, formId: string, submissionId: string, lead: { name: string; email: string }, contact?: { type: "lead" | "client"; id: string }) {
  const rows = await all<Row>(env.DB, "SELECT * FROM shop_products WHERE form_id = ? AND active = 1 AND price_cents = 0 AND file_key IS NOT NULL", formId);
  const email = lead.email.trim().toLowerCase();
  if (!rows.length || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
  for (const r of rows) {
    const p = toProduct(r);
    try {
      const orderId = randomId("so");
      await run(env.DB, "INSERT INTO shop_orders (id, product_id, kind, email, name, amount_cents, reference, contact_type, contact_id, created_at) VALUES (?, ?, 'free', ?, ?, 0, ?, ?, ?, ?)", orderId, p.id, email, clean(lead.name, 120), `${submissionId}:${p.id}`, contact?.type ?? null, contact?.id ?? null, now());
      await sendDownload(env, p, orderId, email, lead.name, "free");
      if (contact?.type === "lead") {
        const l = await one<{ tags: string }>(env.DB, "SELECT tags FROM leads WHERE id = ?", contact.id);
        const tag = p.leadTag || p.name;
        if (l && !json<string[]>(l.tags, []).includes(tag)) await run(env.DB, "UPDATE leads SET tags = ?, rev = rev + 1 WHERE id = ?", JSON.stringify([...json<string[]>(l.tags, []), tag]), contact.id);
        await run(env.DB, "INSERT INTO lead_activity (id, lead_id, kind, text, actor, at) VALUES (?, ?, 'lead', ?, 'system', ?)", randomId("x"), contact.id, `Emailed the free ${p.name}`, now());
      }
    } catch (e) {
      if (e instanceof Error && /UNIQUE/i.test(e.message)) continue;
      console.error("shop free delivery", e instanceof Error ? e.message : e);
    }
  }
}

/* ---------------------------------------------------------------- downloads */

async function fileResponse(env: AppEnv, p: Row) {
  const obj = p.file_key ? await env.FILES.get(p.file_key) : null;
  if (!obj) throw notFound("The file isn't available right now. Reply to your email and we'll send it.");
  const name = (p.file_name ?? "download").replace(/[^\w .()-]/g, "_");
  return new Response(obj.body, { headers: { "content-type": p.file_type ?? "application/octet-stream", "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}

export async function shopDownload(env: AppEnv, token: string, ip: string) {
  if (!(await rateLimit(env.DB, `shop-dl:${ip}`, 30, 10))) throw new HttpError(429, "Too many downloads. Please wait a few minutes.", "rate_limited");
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) throw notFound("This download link isn't valid.");
  const l = await one<{ token_hash: string; product_id: string; expires_at: string }>(env.DB, "SELECT token_hash, product_id, expires_at FROM shop_download_links WHERE token_hash = ?", await sha256(token));
  if (!l) throw notFound("This download link isn't valid.");
  if (l.expires_at < now()) throw new HttpError(410, "This download link has expired. Reply to your email and we'll send a new one.");
  const p = await one<Row>(env.DB, "SELECT * FROM shop_products WHERE id = ?", l.product_id);
  if (!p) throw notFound("This product is no longer available.");
  const res = await fileResponse(env, p);
  await run(env.DB, "UPDATE shop_download_links SET downloads = downloads + 1 WHERE token_hash = ?", l.token_hash);
  return res;
}
