import { handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { purgeFile } from "@/lib/server/office-files";

/** Owner only: delete a removed file for good. */
export const POST = handle<{ id: string }>(async (req, env, { id }) => jsonResponse(await purgeFile(env, await authenticate(env, req), String(id))));
