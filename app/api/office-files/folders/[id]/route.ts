import { body, handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { deleteFolder, updateFolder } from "@/lib/server/office-files";

/** { name?, description?, shares?: [{ memberId, level: "view" | "edit" }] } — owner only. */
export const PUT = handle<{ id: string }>(async (req, env, { id }) => jsonResponse(await updateFolder(env, await authenticate(env, req), String(id), await body(req))));
/** Owner only; the folder must be empty. */
export const DELETE = handle<{ id: string }>(async (req, env, { id }) => jsonResponse(await deleteFolder(env, await authenticate(env, req), String(id))));
