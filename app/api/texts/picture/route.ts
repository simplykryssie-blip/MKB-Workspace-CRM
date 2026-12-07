import { handle } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { textPicture } from "@/lib/server/sms";

/** ?brand&id&n — a picture someone texted in (staff with access to that inbox only). */
export const GET = handle(async (req, env) => { const q = new URL(req.url).searchParams; return textPicture(env, await authenticate(env, req), q.get("brand") ?? "", q.get("id") ?? "", Number(q.get("n") ?? "0") || 0); });
