import { body, handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { createProduct, listShop } from "@/lib/server/shop";

/** Shop products, recent orders and the forms a free product can use. */
export const GET = handle(async (req, env) => jsonResponse(await listShop(env, await authenticate(env, req))));
/** A new product (saved switched off). */
export const POST = handle(async (req, env) => jsonResponse(await createProduct(env, await authenticate(env, req), await body(req)), 201));
