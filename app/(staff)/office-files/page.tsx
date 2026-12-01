import type { Metadata } from "next";
import { OfficeFiles } from "@/components/workspace/OfficeFiles";

export const metadata: Metadata = { title: "Office files" };

export default function OfficeFilesPage() {
  return <OfficeFiles />;
}
