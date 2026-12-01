import { body, handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { createFolder } from "@/lib/server/office-files";

/** { name, description } — owner only. */
export const POST = handle(async (req, env) => jsonResponse(await createFolder(env, await authenticate(env, req), await body(req)), 201));
