import { body, handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { openFile, removeFile, updateFile } from "@/lib/server/office-files";

/** Open the file (?download=1 to download). */
export const GET = handle<{ id: string }>(async (req, env, { id }) => openFile(env, await authenticate(env, req), String(id), new URL(req.url).searchParams.get("download") === "1"));
/** { name?, note?, folderId? } */
export const PUT = handle<{ id: string }>(async (req, env, { id }) => jsonResponse(await updateFile(env, await authenticate(env, req), String(id), await body(req))));
/** Owner only: move to "Recently removed". */
export const DELETE = handle<{ id: string }>(async (req, env, { id }) => jsonResponse(await removeFile(env, await authenticate(env, req), String(id))));
