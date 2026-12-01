import { handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { restoreFile } from "@/lib/server/office-files";

export const POST = handle<{ id: string }>(async (req, env, { id }) => jsonResponse(await restoreFile(env, await authenticate(env, req), String(id))));
