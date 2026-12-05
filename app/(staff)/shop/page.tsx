import type { Metadata } from "next";
import { ShopPage } from "@/components/marketing/ShopPage";

export const metadata: Metadata = { title: "Shop" };

export default function Shop() {
  return <ShopPage />;
}
