import { clientIp, handle } from "@/lib/server/core";
import { shopCheckout } from "@/lib/server/shop";

/** MKB Shop "Buy now": opens Stripe Checkout for the product (public, rate-limited). */
export const GET = handle<{ slug: string }>(async (req, env, { slug }) => shopCheckout(env, req, String(slug).toLowerCase().slice(0, 80), clientIp(req)));
