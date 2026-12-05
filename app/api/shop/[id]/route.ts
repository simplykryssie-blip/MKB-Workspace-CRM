import { body, handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { deleteProduct, updateProduct } from "@/lib/server/shop";

export const PUT = handle<{ id: string }>(async (req, env, { id }) => jsonResponse(await updateProduct(env, await authenticate(env, req), id, await body(req))));
export const DELETE = handle<{ id: string }>(async (req, env, { id }) => jsonResponse(await deleteProduct(env, await authenticate(env, req), id)));
