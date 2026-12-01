import { handle, jsonResponse } from "@/lib/server/core";
import { authenticate } from "@/lib/server/auth";
import { listOffice } from "@/lib/server/office-files";

/** Office files this person can see (all for the owner; only folders shared with them for staff). */
export const GET = handle(async (req, env) => jsonResponse(await listOffice(env, await authenticate(env, req))));
