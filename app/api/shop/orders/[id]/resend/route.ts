import { handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { resendLink } from "@/lib/server/shop";

/** Emails the customer a fresh download link. */
export const POST = handle<{ id: string }>(async (req, env, { id }) => jsonResponse(await resendLink(env, await authenticate(env, req), id)));
