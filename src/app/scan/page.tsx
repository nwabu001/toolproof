import { Suspense } from "react";
import type { Metadata } from "next";
import { Scanner } from "@/components/Scanner";

export const metadata: Metadata = { title: "Scan a server" };

export default function ScanPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-5 py-16 text-slate-400">Loading scanner…</div>}>
      <Scanner />
    </Suspense>
  );
}
