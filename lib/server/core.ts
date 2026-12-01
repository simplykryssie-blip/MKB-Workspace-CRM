/**
 * Server core: environment, database helpers, HTTP handling, errors.
 * Server-only.
 */
import { getCloudflareContext } from "@opennextjs/cloudflare";

/** Bindings from wrangler.jsonc plus secrets (set with `wrangler secret put`, or .dev.vars locally). */
export type AppEnv = Omit<CloudflareEnv, "APP_ENV" | "BACKEND_ENABLED"> & {
  APP_ENV: string;
  BACKEND_ENABLED: string;
  /** 32 random bytes, base64 — encrypts SSNs, EINs, dates of birth, bank numbers and MFA secrets. */
  ENCRYPTION_KEY?: string;
  ENCRYPTION_KEY_VERSION?: string;
  /** Resend API key. Without it, emails are written to the outbox table instead of being sent. */
  RESEND_API_KEY?: string;
  /** Resend key that can read received emails (full access), used only to load client replies. Optional: falls back to RESEND_API_KEY. */
  RESEND_RECEIVE_KEY?: string;
  EMAIL_FROM?: string;
  /** Receive-only reply address (Resend inbound); used as Reply-To once email replies are connected. */
  INBOUND_REPLY_TO?: string;
  /** Public origin of the app, e.g. https://suite.mkbfinancial.example — used for links and request-origin checks. */
  APP_ORIGIN?: string;
  /** Other addresses the app also answers on (comma-separated origins), e.g. the workers.dev name. */
  APP_ORIGINS?: string;
  /** Public address of the client portal, e.g. https://portal.mkbfinancialgroup.com (without it, the portal is at APP_ORIGIN/portal). */
  PORTAL_ORIGIN?: string;
  /** Shared with the scheduled job (worker cron) — proves the daily call came from it. */
  CRON_SECRET?: string;
  /** Domains that show the public website, e.g. "mkbfinancialgroup.com,www.mkbfinancialgroup.com". */
  WEBSITE_HOSTS?: string;
  /** Domains that show Monarch Tax Suite's website, e.g. "monarchtaxsuite.com,www.monarchtaxsuite.com". */
  MONARCH_HOSTS?: string;
  /** One-time link secret for creating the Owner account in an empty database. */
  OWNER_SETUP_TOKEN?: string;
  /** Stripe secret key (sk_live_… / sk_test_…). Without it, invoices show "pay at our office". */
  STRIPE_SECRET_KEY?: string;
  /** Signing secret of the Stripe webhook endpoint (whsec_…). */
  STRIPE_WEBHOOK_SECRET?: string;
  /** Monarch Tax Suite's own Stripe account (store, Monarch pay links, Monarch bookings). Without it, Monarch uses STRIPE_SECRET_KEY. */
  STRIPE_MONARCH_SECRET_KEY?: string;
  /** Address the tax calculator is served from in customers' install code (e.g. https://verexahq.com). Defaults to APP_ORIGIN. */
  CALCULATOR_ORIGIN?: string;
  /** Signing secret of the webhook endpoint in Monarch's Stripe account (same address as MKB's). */
  STRIPE_MONARCH_WEBHOOK_SECRET?: string;
  /** Development only: password given to sample team members by the dev seed. */
  DEV_SEED_PASSWORD?: string;
};

export async function getEnv(): Promise<AppEnv> {
  return (await getCloudflareContext({ async: true })).env as AppEnv;
}
export const isDev = (env: AppEnv) => env.APP_ENV === "development";
export const now = () => new Date().toISOString();
export const addMinutes = (iso: string, m: number) => new Date(new Date(iso).getTime() + m * 60_000).toISOString();

/* ---------------------------------------------------------------- database */
export type Db = D1Database;
export async function all<T>(db: Db, sql: string, ...args: unknown[]): Promise<T[]> {
  return (await db.prepare(sql).bind(...args).all<T>()).results;
}
export async function one<T>(db: Db, sql: string, ...args: unknown[]): Promise<T | null> {
  return db.prepare(sql).bind(...args).first<T>();
}
export async function run(db: Db, sql: string, ...args: unknown[]) {
  return db.prepare(sql).bind(...args).run();
}
export const json = <T>(s: string | null | undefined, fallback: T): T => {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
};

/* ---------------------------------------------------------------- HTTP */
export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}
export const forbidden = (message = "You don't have permission to do that.") => new HttpError(403, message, "forbidden");
export const notFound = (message = "Not found.") => new HttpError(404, message, "not_found");
export const badRequest = (message: string) => new HttpError(400, message, "bad_request");

const NO_STORE = { "cache-control": "no-store", "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff" };
export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...NO_STORE, ...headers } });
}

export const clientIp = (req: Request) => req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";

/**
 * Blocks cross-site requests that change data: they must be JSON and come from
 * the app's own origin. (Session cookies are also SameSite=Lax.)
 */
export function checkSameOrigin(req: Request, env: AppEnv, rawBody = false) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  // The app may be reached at several addresses (APP_ORIGIN plus APP_ORIGINS), each behind Cloudflare Access.
  const allowed = [env.APP_ORIGIN ?? new URL(req.url).origin, ...(env.APP_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean), ...(env.PORTAL_ORIGIN ? [env.PORTAL_ORIGIN] : [])];
  // The public website's domains may only call the public form API (no cookies are involved there).
  const sitePublic = new URL(req.url).pathname.startsWith("/api/public/") && websiteOrigins(env).includes(origin ?? "");
  if (!origin || (!allowed.includes(origin) && !sitePublic)) throw new HttpError(403, "Request blocked (cross-site).", "bad_origin");
  if (!rawBody && !(req.headers.get("content-type") ?? "").includes("application/json")) throw new HttpError(415, "Send JSON.", "bad_content_type");
}

/** https origins of the public website's domains (WEBSITE_HOSTS, comma-separated). */
export const websiteOrigins = (env: AppEnv) => `${env.WEBSITE_HOSTS ?? ""},${env.MONARCH_HOSTS ?? ""}`.toLowerCase().split(",").map((h) => h.trim()).filter(Boolean).map((h) => `https://${h}`);

/** Parses a JSON body (max 64 KB unless a route allows more). */
export async function body<T = Record<string, unknown>>(req: Request, maxBytes = 65_536): Promise<T> {
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Request too large.");
  try { return (text ? JSON.parse(text) : {}) as T; } catch { throw badRequest("Invalid JSON."); }
}
export const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Wraps a route handler: errors become JSON responses; unexpected errors are hidden from the caller. */
/** `rawBody`: the route reads a file upload instead of JSON (the same-origin check still applies). */
export function handle<P extends Record<string, string> = Record<string, never>>(fn: (req: Request, env: AppEnv, params: P) => Promise<Response>, opts: { rawBody?: boolean; /** Server-to-server callbacks that prove themselves with a signature (e.g. Stripe). */ signedExternal?: boolean } = {}) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    let env: AppEnv | undefined;
    try {
      env = await getEnv();
      if (env.BACKEND_ENABLED !== "true" && !isDev(env)) return jsonResponse({ error: "Backend not enabled." }, 503);
      if (!opts.signedExternal) checkSameOrigin(req, env, opts.rawBody);
      return await fn(req, env, ((await ctx?.params) ?? {}) as P);
    } catch (e) {
      if (e instanceof HttpError) return jsonResponse({ error: e.message, code: e.code }, e.status);
      // A duplicate key (two records claiming the same ID) is a conflict, not a server fault.
      if (String(e).includes("UNIQUE constraint failed")) return jsonResponse({ error: "That record already exists.", code: "duplicate" }, 409);
      console.error("Unhandled API error", e);
      return jsonResponse({ error: "Something went wrong." }, 500);
    }
  };
}

/** Simple fixed-window rate limit stored in D1. Returns false when the limit is exceeded. */
export async function rateLimit(db: Db, key: string, max: number, windowMinutes: number) {
  // One atomic statement: requests arriving at the same moment each get their own count, so a burst
  // can't slip past the limit (reading the count first and writing it after let several through at once).
  const t = now();
  const cutoff = new Date(Date.parse(t) - windowMinutes * 60_000).toISOString();
  const row = await one<{ count: number }>(db,
    "INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN rate_limits.window_start < ? THEN 1 ELSE rate_limits.count + 1 END, window_start = CASE WHEN rate_limits.window_start < ? THEN excluded.window_start ELSE rate_limits.window_start END RETURNING count",
    key, t, cutoff, cutoff);
  return (row?.count ?? 1) <= max;
}

/** Which Stripe account to charge. Monarch only ever uses its own account — no key means no online payment, never a silent charge to MKB. */
export type StripeBrand = "mkb" | "monarch";
export const stripeKey = (env: AppEnv, brand: StripeBrand = "mkb") => (brand === "monarch" ? env.STRIPE_MONARCH_SECRET_KEY : env.STRIPE_SECRET_KEY) || "";
