import type { Metadata } from "next";
import { ProcedurePage } from "@/components/expunge/ProcedurePage";

export const metadata: Metadata = { title: "Expungement staff procedure" };

export default function Page() {
  return <ProcedurePage />;
}
