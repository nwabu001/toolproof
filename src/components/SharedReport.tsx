"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { decompressFromEncodedURIComponent } from "lz-string";
import type { ScanReport } from "@/lib/types";
import { ReportView } from "./ReportView";

function isReport(x: unknown): x is ScanReport {
  return !!x && typeof x === "object" && (x as ScanReport).version === 1 && Array.isArray((x as ScanReport).findings) && Array.isArray((x as ScanReport).verdicts);
}

export function SharedReport() {
  const [report, setReport] = useState<ScanReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = () => {
      const m = window.location.hash.match(/r=([^&]+)/);
      if (!m) return;
      try {
        const data = JSON.parse(decompressFromEncodedURIComponent(m[1]) || "null");
        if (!isReport(data)) throw new Error();
        setReport(data);
        setError(null);
      } catch {
        setError("This share link is damaged or incomplete.");
      }
    };
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-white">Toolproof report</h1>
          <p className="mt-1 text-sm text-slate-500">Shared reports live entirely in the link. Nothing is stored on a server.</p>
        </div>
        <div className="flex gap-2">
          <label className="btn-ghost cursor-pointer text-sm">
            Open a JSON report
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  const data = JSON.parse(await f.text());
                  if (!isReport(data)) throw new Error();
                  setReport(data);
                  setError(null);
                } catch {
                  setError("That file is not a Toolproof JSON report.");
                }
              }}
            />
          </label>
          <Link href="/scan" className="btn-primary text-sm">New scan</Link>
        </div>
      </div>
      {error && <div className="mb-6 rounded-xl border border-rose-400/30 bg-rose-500/10 px-5 py-4 text-sm text-rose-100">{error}</div>}
      {report ? <ReportView report={report} /> : !error && <div className="card p-10 text-center text-slate-400">Open a share link or a JSON report to view it here.</div>}
    </div>
  );
}
