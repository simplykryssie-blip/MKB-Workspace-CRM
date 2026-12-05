import { handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { productFile, uploadProductFile } from "@/lib/server/shop";

/** Staff: download the product's file to check it. */
export const GET = handle<{ id: string }>(async (req, env, { id }) => productFile(env, await authenticate(env, req), id));
/** The file buyers receive: raw body, name in x-file-name. */
export const POST = handle<{ id: string }>(async (req, env, { id }) => jsonResponse(await uploadProductFile(env, await authenticate(env, req), id, req)), { rawBody: true });
