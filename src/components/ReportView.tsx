"use client";

import { useMemo, useState } from "react";
import { compressToEncodedURIComponent } from "lz-string";
import type { Finding, ScanReport, Severity } from "@/lib/types";
import { CATEGORY_LABELS, SEVERITY_ORDER } from "@/lib/types";
import { GRADE_COPY } from "@/lib/scan/score";
import { badgeMarkdown, claudeCodePolicy, downloadText, genericPolicy, markdownReport, slugifyServer } from "@/lib/exports";

const GRADE_COLOR: Record<string, string> = { A: "#34d399", B: "#4ade80", C: "#facc15", D: "#fb923c", F: "#fb7185" };

function GradeRing({ score, grade }: { score: number; grade: string }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const color = GRADE_COLOR[grade] ?? "#94a3b8";
  return (
    <div className="relative h-32 w-32 shrink-0">
      <svg viewBox="0 0 110 110" className="h-32 w-32 -rotate-90">
        <circle cx="55" cy="55" r={r} stroke="rgba(148,163,184,0.15)" strokeWidth="9" fill="none" />
        <circle cx="55" cy="55" r={r} stroke={color} strokeWidth="9" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} style={{ transition: "stroke-dashoffset 0.9s ease" }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="text-4xl font-bold leading-none" style={{ color }}>{grade}</div>
          <div className="mt-1 font-mono text-xs text-slate-400">{score}/100</div>
        </div>
      </div>
    </div>
  );
}

function SevChip({ s }: { s: Severity }) {
  return <span className={`chip sev-${s} capitalize`}>{s}</span>;
}

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn-ghost !px-3 !py-1.5 text-xs"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard blocked */
        }
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}

function FindingCard({ f }: { f: Finding }) {
  const [open, setOpen] = useState(f.severity === "critical" || f.severity === "high");
  return (
    <li className="rounded-xl border border-white/6 bg-black/20">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-start gap-3 px-4 py-3 text-left" aria-expanded={open}>
        <SevChip s={f.severity} />
        <span className="flex-1">
          <span className="block font-medium text-slate-100">{f.title}</span>
          <span className="mt-0.5 block text-xs text-slate-500">
            {f.target.kind} <code className="font-mono text-slate-400">{f.target.name}</code> · {CATEGORY_LABELS[f.category]} · {f.ruleId}
            {f.source === "agent" && <span className="ml-2 rounded bg-violet-500/15 px-1.5 py-0.5 text-violet-200">AI review</span>}
          </span>
        </span>
        <svg width="16" height="16" viewBox="0 0 16 16" className={`mt-1 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true"><path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" fill="none" /></svg>
      </button>
      {open && (
        <div className="space-y-3 border-t border-white/5 px-4 py-3 text-sm">
          <p className="leading-relaxed text-slate-300">{f.detail}</p>
          {f.evidence && <pre className="code whitespace-pre-wrap break-words">{f.evidence}</pre>}
          <p className="text-slate-300"><span className="font-semibold text-teal-300">Fix: </span>{f.recommendation}</p>
        </div>
      )}
    </li>
  );
}

type Tab = "findings" | "policy" | "exports" | "trace" | "inventory";

export function ReportView({ report, onRescanWithLock }: { report: ScanReport; onRescanWithLock?: () => void }) {
  const [tab, setTab] = useState<Tab>("findings");
  const [filter, setFilter] = useState<Severity | "all">("all");
  const [alias, setAlias] = useState(slugifyServer(report.snapshot.serverInfo.name));
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const grade = GRADE_COPY[report.grade];

  const shown = useMemo(() => report.findings.filter((f) => filter === "all" || f.severity === filter), [report, filter]);
  const shareUrl = useMemo(() => {
    const encoded = compressToEncodedURIComponent(JSON.stringify(report));
    return encoded.length < 60_000 ? `${origin}/report#r=${encoded}` : null;
  }, [report, origin]);

  const policyCounts = { allow: 0, ask: 0, block: 0 };
  for (const v of report.verdicts) policyCounts[v.policy]++;
  const file = slugifyServer(report.snapshot.serverInfo.name);

  return (
    <div className="space-y-6 fade-up">
      {report.drift && (report.drift.changed.length > 0 || report.drift.added.length > 0) && (
        <div className="rounded-xl border border-orange-400/30 bg-orange-500/10 px-5 py-4 text-sm text-orange-100">
          <strong>This server changed since you pinned it.</strong> {report.drift.changed.length} changed, {report.drift.added.length} added, {report.drift.removed.length} removed. Review the drift findings below before approving it again.
        </div>
      )}
      {report.drift && report.drift.changed.length === 0 && report.drift.added.length === 0 && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-5 py-4 text-sm text-emerald-100">
          <strong>No drift.</strong> All {report.drift.unchanged} pinned definitions match your lockfile{report.drift.removed.length ? `; ${report.drift.removed.length} were removed` : ""}.
        </div>
      )}

      {/* Summary card */}
      <section className="card p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <GradeRing score={report.score} grade={report.grade} />
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-semibold text-white">{report.snapshot.serverInfo.title || report.snapshot.serverInfo.name}</h2>
              {report.snapshot.serverInfo.version && <span className="chip sev-info">v{report.snapshot.serverInfo.version}</span>}
              <span className="chip" style={{ color: GRADE_COLOR[report.grade], borderColor: `${GRADE_COLOR[report.grade]}55`, background: `${GRADE_COLOR[report.grade]}18` }}>{grade.label}</span>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {report.snapshot.source.type === "url" ? report.snapshot.source.target : report.snapshot.source.target} · {report.snapshot.toolCount} tools · {report.snapshot.promptCount} prompts · {report.snapshot.resourceCount} resources · {(report.durationMs / 1000).toFixed(1)}s
            </p>
            <p className="mt-3 font-medium text-slate-100">{grade.advice}</p>
            <p className="mt-2 leading-relaxed text-slate-300">{report.summary}</p>
          </div>
        </div>
        {report.topRisks.length > 0 && (
          <div className="mt-5 rounded-xl border border-white/6 bg-black/20 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Top risks</p>
            <ul className="mt-2 space-y-1.5 text-sm text-slate-200">
              {report.topRisks.map((r) => (
                <li key={r} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />{r}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/6 bg-black/20 p-3">
            <p className="text-xs text-slate-500">Findings</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {SEVERITY_ORDER.filter((s) => report.counts[s] > 0).map((s) => (
                <span key={s} className={`chip sev-${s}`}>{report.counts[s]} {s}</span>
              ))}
              {report.findings.length === 0 && <span className="text-sm text-emerald-300">None</span>}
            </div>
          </div>
          <div className="rounded-xl border border-white/6 bg-black/20 p-3">
            <p className="text-xs text-slate-500">Tool policy</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <span className="chip pol-allow">{policyCounts.allow} allow</span>
              <span className="chip pol-ask">{policyCounts.ask} ask</span>
              <span className="chip pol-block">{policyCounts.block} block</span>
            </div>
          </div>
          <div className="rounded-xl border border-white/6 bg-black/20 p-3">
            <p className="text-xs text-slate-500">AI review</p>
            <p className="mt-1 text-sm capitalize text-slate-200">
              {report.aiReview.status}
              {report.aiReview.model && <span className="ml-1 font-mono text-xs normal-case text-slate-500">{report.aiReview.model}</span>}
            </p>
          </div>
          <div className="rounded-xl border border-white/6 bg-black/20 p-3">
            <p className="text-xs text-slate-500">Scanned</p>
            <p className="mt-1 text-sm text-slate-200">{new Date(report.createdAt).toLocaleString()}</p>
          </div>
        </div>
        {report.aiReview.note && <p className="mt-3 text-xs text-slate-500">{report.aiReview.note}</p>}
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 rounded-xl border border-white/6 bg-black/20 p-1" role="tablist">
        {([
          ["findings", `Findings (${report.findings.length})`],
          ["policy", `Tool policy (${report.verdicts.length})`],
          ["exports", "Policy & exports"],
          ["trace", `Agent trace (${report.aiReview.steps.length})`],
          ["inventory", "Raw inventory"],
        ] as [Tab, string][]).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} type="button" onClick={() => setTab(id)} className={`rounded-lg px-3.5 py-2 text-sm transition ${tab === id ? "bg-white/10 text-white" : "text-slate-400 hover:text-white"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "findings" && (
        <section className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(["all", ...SEVERITY_ORDER] as const).map((s) => (
              <button key={s} type="button" onClick={() => setFilter(s)} className={`chip ${s === "all" ? "sev-info" : `sev-${s}`} capitalize ${filter === s ? "ring-2 ring-white/30" : "opacity-70 hover:opacity-100"}`}>
                {s} {s === "all" ? report.findings.length : report.counts[s]}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <div className="card p-8 text-center text-slate-400">{report.findings.length === 0 ? "No findings. This server passed every check." : "No findings at this severity."}</div>
          ) : (
            <ul className="space-y-2">{shown.map((f) => <FindingCard key={f.id} f={f} />)}</ul>
          )}
        </section>
      )}

      {tab === "policy" && (
        <section className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/6 text-xs uppercase tracking-wider text-slate-500">
                <tr><th className="px-4 py-3">Tool</th><th className="px-4 py-3">Policy</th><th className="px-4 py-3">Capabilities</th><th className="px-4 py-3">Why</th></tr>
              </thead>
              <tbody>
                {report.verdicts.map((v) => (
                  <tr key={v.tool} className="border-b border-white/4 align-top last:border-0">
                    <td className="px-4 py-3 font-mono text-slate-200">{v.tool}</td>
                    <td className="px-4 py-3"><span className={`chip pol-${v.policy}`}>{v.policy}</span></td>
                    <td className="px-4 py-3"><div className="flex max-w-xs flex-wrap gap-1">{v.capabilities.map((c) => <span key={c} className="chip sev-info !font-medium">{c}</span>)}</div></td>
                    <td className="px-4 py-3 text-slate-300">{v.summary}<span className="mt-1 block text-xs text-slate-500">Decided by {v.decidedBy === "rules+agent" ? "rules and AI review" : v.decidedBy === "agent" ? "AI review" : "rules"}</span></td>
                  </tr>
                ))}
                {report.verdicts.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">This server exposes no tools.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "exports" && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="card p-5 lg:col-span-2">
            <label className="text-sm text-slate-300" htmlFor="alias">Server name in your client config</label>
            <input id="alias" className="input mt-2 max-w-sm font-mono" value={alias} onChange={(e) => setAlias(slugifyServer(e.target.value))} />
            <p className="mt-2 text-xs text-slate-500">Claude Code names MCP tools mcp__&lt;server&gt;__&lt;tool&gt;. Use the name you gave this server when you added it.</p>
          </div>
          <div className="card p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-white">Claude Code permissions</h3>
              <div className="flex gap-2">
                <CopyButton text={claudeCodePolicy(report, alias)} />
                <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => downloadText(`${file}.claude-permissions.json`, claudeCodePolicy(report, alias))}>Download</button>
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-500">Merge into .claude/settings.json in your project.</p>
            <pre className="code mt-3 max-h-72">{claudeCodePolicy(report, alias)}</pre>
          </div>
          <div className="card p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-white">Gateway policy (JSON)</h3>
              <div className="flex gap-2">
                <CopyButton text={genericPolicy(report, alias)} />
                <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => downloadText(`${file}.toolproof-policy.json`, genericPolicy(report, alias))}>Download</button>
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-500">A neutral allow / ask / block map for MCP gateways and proxies.</p>
            <pre className="code mt-3 max-h-72">{genericPolicy(report, alias)}</pre>
          </div>
          <div className="card p-5">
            <h3 className="font-semibold text-white">Lockfile</h3>
            <p className="mt-1 text-sm text-slate-400">Fingerprints of all {report.lockfile.entries.length} definitions. Scan with it later to catch changes.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn-primary !py-2 text-sm" onClick={() => downloadText(`${file}.toolproof.lock.json`, JSON.stringify(report.lockfile, null, 2))}>Download lockfile</button>
              {onRescanWithLock && <button type="button" className="btn-ghost !py-2 text-sm" onClick={onRescanWithLock}>Re-scan against it now</button>}
            </div>
          </div>
          <div className="card p-5">
            <h3 className="font-semibold text-white">Reports</h3>
            <p className="mt-1 text-sm text-slate-400">Share with your team or attach to a pull request.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => downloadText(`${file}.toolproof-report.md`, markdownReport(report), "text/markdown")}>Markdown</button>
              <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => downloadText(`${file}.toolproof-report.json`, JSON.stringify(report, null, 2))}>JSON</button>
              {shareUrl ? <CopyButton text={shareUrl} label="Copy share link" /> : <span className="text-xs text-slate-500">Too large for a share link; use JSON.</span>}
            </div>
            <p className="mt-2 text-xs text-slate-500">Share links carry the whole report in the link itself; nothing is stored on a server.</p>
          </div>
          <div className="card p-5 lg:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-white">README badge</h3>
              <CopyButton text={badgeMarkdown(report, origin)} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/badge?grade=${report.grade}&score=${report.score}`} alt={`Toolproof grade ${report.grade}`} height={20} />
              <code className="break-all font-mono text-xs text-slate-400">{badgeMarkdown(report, origin)}</code>
            </div>
          </div>
        </section>
      )}

      {tab === "trace" && (
        <section className="card p-5">
          {report.aiReview.steps.length === 0 ? (
            <p className="text-sm text-slate-400">{report.aiReview.note ?? "The AI review did not run for this scan."}</p>
          ) : (
            <ol className="relative space-y-3 border-l border-white/10 pl-5">
              {report.aiReview.steps.map((s, i) => (
                <li key={i} className="relative">
                  <span className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ${s.kind === "tool" ? "bg-sky-400" : "bg-violet-400"}`} />
                  <p className="text-sm text-slate-200">{s.label}</p>
                  {s.detail && <p className="text-xs text-slate-500">{s.detail}</p>}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {tab === "inventory" && (
        <section className="card p-5">
          <p className="mb-3 text-sm text-slate-400">Exactly what the server declared. Invisible characters are kept, so copy with care.</p>
          <pre className="code max-h-[560px]">{JSON.stringify({ serverInfo: report.snapshot.serverInfo, instructions: report.snapshot.instructions, tools: report.tools, prompts: report.prompts, resources: report.resources }, null, 2)}</pre>
        </section>
      )}
    </div>
  );
}
