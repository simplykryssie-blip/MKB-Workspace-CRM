import { handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { uploadFile } from "@/lib/server/office-files";

/** Upload a file (raw body, x-file-name header). The owner, or someone with "can add files" access. */
export const POST = handle<{ id: string }>(async (req, env, { id }) => jsonResponse(await uploadFile(env, req, await authenticate(env, req), String(id)), 201), { rawBody: true });
