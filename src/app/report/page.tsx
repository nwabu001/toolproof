import type { Metadata } from "next";
import { SharedReport } from "@/components/SharedReport";

export const metadata: Metadata = { title: "Shared report" };

export default function ReportPage() {
  return <SharedReport />;
}
