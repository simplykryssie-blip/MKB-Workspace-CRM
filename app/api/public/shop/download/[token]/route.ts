import { clientIp, handle, HttpError } from "@/lib/server/core";
import { shopDownload } from "@/lib/server/shop";

const page = (title: string, msg: string, status: number) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font-family:Arial,sans-serif;text-align:center;padding:80px 20px;color:#111"><h1 style="font:500 30px Georgia,serif">${title}</h1><p>${msg}</p><p><a href="https://www.mkbfinancialgroup.com/shop" style="color:#111">MKB Financial Group shop</a> · 888-379-9372</p></body></html>`, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
const safe = (s: string) => s.replace(/[<>&"]/g, "");

/** A customer's private download link (from their email). Problems show a plain page, not an error code. */
export const GET = handle<{ token: string }>(async (req, env, { token }) => {
  try {
    return await shopDownload(env, String(token), clientIp(req));
  } catch (e) {
    if (e instanceof HttpError) return page(e.status === 410 ? "Link expired" : "Download unavailable", safe(e.message), e.status);
    throw e;
  }
});
