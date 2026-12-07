import { body, handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { listBlocks, setBlock } from "@/lib/server/sms";

/** ?brand — blocked numbers. */
export const GET = handle(async (req, env) => jsonResponse(await listBlocks(env, await authenticate(env, req), new URL(req.url).searchParams.get("brand") ?? "")));
/** { brand, phone, blocked } — block or unblock a number. */
export const POST = handle(async (req, env) => jsonResponse(await setBlock(env, await authenticate(env, req), await body(req))));
