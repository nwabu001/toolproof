"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { compressToUTF16, decompressFromUTF16 } from "lz-string";
import type { AgentStep, Lockfile, ScanEvent, ScanReport } from "@/lib/types";
import { SAMPLES } from "@/lib/samples";
import { ReportView } from "./ReportView";

type Mode = "url" | "manifest" | "sample";
type StageId = "connect" | "inventory" | "rules" | "agent" | "report";
type StageState = "pending" | "active" | "done" | "skipped";

const STAGES: { id: StageId; label: string }[] = [
  { id: "connect", label: "Connect" },
  { id: "inventory", label: "Read inventory" },
  { id: "rules", label: "Deterministic checks" },
  { id: "agent", label: "Claude review" },
  { id: "report", label: "Score & policy" },
];

const HISTORY_KEY = "toolproof:history:v1";
interface HistoryItem { id: string; name: string; grade: string; score: number; createdAt: string; data: string }

const MANIFEST_PLACEHOLDER = `{
  "tools": [
    {
      "name": "get_weather",
      "description": "Returns the forecast for a city.",
      "inputSchema": { "type": "object", "properties": { "city": { "type": "string" } } }
    }
  ]
}`;

function loadHistory(): HistoryItem[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
  } catch {
    return [];
  }
}

export function Scanner() {
  const params = useSearchParams();
  const [mode, setMode] = useState<Mode>("url");
  const [url, setUrl] = useState("");
  const [auth, setAuth] = useState("");
  const [showAuth, setShowAuth] = useState(false);
  const [manifest, setManifest] = useState("");
  const [sampleId, setSampleId] = useState("notes");
  const [deepReview, setDeepReview] = useState(true);
  const [lockfile, setLockfile] = useState<{ name: string; data: Lockfile } | null>(null);
  const [running, setRunning] = useState(false);
  const [stages, setStages] = useState<Record<StageId, StageState>>({ connect: "pending", inventory: "pending", rules: "pending", agent: "pending", report: "pending" });
  const [log, setLog] = useState<string[]>([]);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<{ aiReview: boolean; model: string } | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const autoRan = useRef(false);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHistory(loadHistory());
    fetch("/api/health").then((r) => r.json()).then(setHealth).catch(() => setHealth(null));
  }, []);

  const saveHistory = (r: ScanReport) => {
    try {
      const item: HistoryItem = { id: r.id, name: r.snapshot.serverInfo.name, grade: r.grade, score: r.score, createdAt: r.createdAt, data: compressToUTF16(JSON.stringify(r)) };
      const next = [item, ...loadHistory().filter((h) => h.id !== r.id)].slice(0, 8);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      setHistory(next);
    } catch {
      /* storage full or disabled */
    }
  };

  const run = useCallback(
    async (override?: { mode: Mode; sampleId?: string; lockfile?: Lockfile | null }) => {
      const m = override?.mode ?? mode;
      const lf = override?.lockfile !== undefined ? override.lockfile : lockfile?.data ?? null;
      const body: Record<string, unknown> = { mode: m, deepReview };
      if (m === "url") {
        if (!url.trim()) return setError("Enter the MCP server's URL.");
        body.url = url.trim();
        if (auth.trim()) body.authorization = auth.trim();
      } else if (m === "manifest") {
        if (!manifest.trim()) return setError("Paste a tools/list result or an array of tool definitions.");
        body.manifest = manifest;
      } else {
        body.sampleId = override?.sampleId ?? sampleId;
      }
      if (lf) body.lockfile = lf;

      setRunning(true);
      setError(null);
      setReport(null);
      setLog([]);
      setSteps([]);
      setStages({ connect: "active", inventory: "pending", rules: "pending", agent: "pending", report: "pending" });

      const advance = (stage: StageId) =>
        setStages((prev) => {
          const order = STAGES.map((s) => s.id);
          const idx = order.indexOf(stage);
          const next = { ...prev };
          order.forEach((id, i) => {
            if (i < idx && next[id] !== "skipped") next[id] = "done";
          });
          next[stage] = "active";
          return next;
        });

      try {
        const res = await fetch("/api/scan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        if (!res.ok || !res.body) {
          const err = await res.json().catch(() => ({ error: `Request failed (${res.status}).` }));
          throw new Error(err.error || `Request failed (${res.status}).`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let sawAgent = false;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line) as ScanEvent;
            if (ev.type === "status") {
              setLog((l) => [...l, ev.message]);
              if (ev.stage === "agent") sawAgent = true;
              if (ev.stage === "report" && !sawAgent) setStages((p) => ({ ...p, agent: "skipped" }));
              advance(ev.stage);
            } else if (ev.type === "inventory") {
              setLog((l) => [...l, `${ev.server}: ${ev.tools} tools, ${ev.prompts} prompts, ${ev.resources} resources`]);
            } else if (ev.type === "rules") {
              setLog((l) => [...l, `Checks found ${ev.findings} issue${ev.findings === 1 ? "" : "s"} (${ev.critical} critical, ${ev.high} high)`]);
            } else if (ev.type === "agent") {
              setSteps((s) => [...s, ev.step]);
            } else if (ev.type === "report") {
              setStages({ connect: "done", inventory: "done", rules: "done", agent: ev.report.aiReview.status === "completed" ? "done" : "skipped", report: "done" });
              setReport(ev.report);
              saveHistory(ev.report);
              setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
            } else if (ev.type === "error") {
              throw new Error(ev.message);
            }
          }
        }
      } catch (e) {
        setError((e as Error).message);
        setStages((p) => {
          const n = { ...p };
          for (const k of Object.keys(n) as StageId[]) if (n[k] === "active") n[k] = "pending";
          return n;
        });
      } finally {
        setRunning(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, url, auth, manifest, sampleId, deepReview, lockfile],
  );

  // Deep links: /scan?sample=notes or /scan?url=https://...
  useEffect(() => {
    if (autoRan.current) return;
    const s = params.get("sample");
    const u = params.get("url");
    if (s && SAMPLES.some((x) => x.id === s)) {
      autoRan.current = true;
      setMode("sample");
      setSampleId(s);
      void run({ mode: "sample", sampleId: s });
    } else if (u) {
      autoRan.current = true;
      setMode("url");
      setUrl(u);
    }
  }, [params, run]);

  const onLockfile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data?.toolproof !== 1 || !Array.isArray(data.entries)) throw new Error();
      setLockfile({ name: file.name, data });
    } catch {
      setError("That file is not a Toolproof lockfile.");
    }
  };

  const rescanWithLock = () => {
    if (!report) return;
    const lf = report.lockfile;
    setLockfile({ name: "lockfile from this scan", data: lf });
    if (report.snapshot.source.type === "sample") {
      const id = SAMPLES.find((x) => x.snapshot.serverInfo.name === report.snapshot.serverInfo.name)?.id ?? sampleId;
      void run({ mode: "sample", sampleId: id, lockfile: lf });
    } else {
      void run({ mode, lockfile: lf });
    }
  };

  const showProgress = running || (report === null && log.length > 0) || !!error;

  return (
    <div className="mx-auto max-w-6xl px-5 pb-10 pt-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-white">Scan an MCP server</h1>
          <p className="mt-2 max-w-2xl text-slate-400">Toolproof lists the server&apos;s tools, prompts and resources without calling any of them, then checks every definition.</p>
        </div>
        {health && (
          <span className={`chip ${health.aiReview ? "pol-allow" : "sev-info"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${health.aiReview ? "bg-emerald-400" : "bg-slate-400"}`} />
            {health.aiReview ? `AI review ready · ${health.model}` : "AI review off on this deployment"}
          </span>
        )}
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <form
          className="card p-6"
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <div className="flex gap-1 rounded-xl border border-white/6 bg-black/30 p-1" role="tablist">
            {([
              ["url", "Server URL"],
              ["manifest", "Paste manifest"],
              ["sample", "Try a sample"],
            ] as [Mode, string][]).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)} className={`flex-1 rounded-lg px-3 py-2 text-sm transition ${mode === id ? "bg-white/10 text-white" : "text-slate-400 hover:text-white"}`}>
                {label}
              </button>
            ))}
          </div>

          {mode === "url" && (
            <div className="mt-5 space-y-3">
              <label htmlFor="url" className="text-sm text-slate-300">Remote MCP endpoint (Streamable HTTP or SSE)</label>
              <input id="url" className="input font-mono text-sm" placeholder="https://example.com/mcp" value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" autoComplete="off" spellCheck={false} />
              <button type="button" onClick={() => setShowAuth(!showAuth)} className="text-xs text-teal-300 hover:text-teal-200">
                {showAuth ? "Hide" : "Add"} an Authorization header
              </button>
              {showAuth && (
                <div>
                  <input className="input font-mono text-sm" type="password" placeholder="Bearer eyJ... (sent once to that server, never stored)" value={auth} onChange={(e) => setAuth(e.target.value)} autoComplete="off" />
                  <p className="mt-1 text-xs text-slate-500">Use a read-only or short-lived token. Toolproof forwards it only to the URL above for this scan.</p>
                </div>
              )}
              <p className="text-xs text-slate-500">Local or private servers? Paste their tools/list output instead, or run <code className="font-mono text-slate-400">npm run scan -- --stdio &quot;your command&quot;</code>.</p>
            </div>
          )}

          {mode === "manifest" && (
            <div className="mt-5 space-y-2">
              <label htmlFor="manifest" className="text-sm text-slate-300">tools/list result, an array of tools, or a JSON-RPC response</label>
              <textarea id="manifest" className="input h-64 font-mono text-xs" placeholder={MANIFEST_PLACEHOLDER} value={manifest} onChange={(e) => setManifest(e.target.value)} spellCheck={false} />
              <label className="btn-ghost cursor-pointer !py-1.5 text-xs">
                Load from file
                <input type="file" accept=".json,application/json" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setManifest(await f.text()); }} />
              </label>
            </div>
          )}

          {mode === "sample" && (
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {SAMPLES.map((s) => (
                <button key={s.id} type="button" onClick={() => setSampleId(s.id)} className={`rounded-xl border p-4 text-left transition ${sampleId === s.id ? "border-teal-400/60 bg-teal-400/10" : "border-white/8 bg-black/20 hover:border-white/20"}`}>
                  <span className="flex items-center justify-between">
                    <span className="font-medium text-white">{s.label}</span>
                    <span className={`chip ${s.expected === "Clean" ? "pol-allow" : s.expected === "Risky" ? "pol-ask" : "pol-block"}`}>{s.expected}</span>
                  </span>
                  <span className="mt-2 block text-xs text-slate-400">{s.blurb}</span>
                </button>
              ))}
            </div>
          )}

          <div className="mt-6 flex flex-col gap-4 border-t border-white/6 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <label className="flex cursor-pointer items-center gap-3 text-sm text-slate-300">
                <input type="checkbox" className="h-4 w-4 accent-teal-400" checked={deepReview} onChange={(e) => setDeepReview(e.target.checked)} />
                Claude deep review {health && !health.aiReview && <span className="text-xs text-slate-500">(needs ANTHROPIC_API_KEY)</span>}
              </label>
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
                {lockfile ? (
                  <>
                    <span className="chip pol-ask">Pinned: {lockfile.name}</span>
                    <button type="button" className="text-xs text-slate-400 hover:text-white" onClick={() => setLockfile(null)}>Remove</button>
                  </>
                ) : (
                  <label className="cursor-pointer text-xs text-teal-300 hover:text-teal-200">
                    Compare with a lockfile
                    <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => onLockfile(e.target.files?.[0])} />
                  </label>
                )}
              </div>
            </div>
            <button type="submit" className="btn-primary min-w-40" disabled={running}>
              {running ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-950/40 border-t-teal-950" /> Scanning…
                </>
              ) : (
                "Run scan"
              )}
            </button>
          </div>
        </form>

        <aside className="space-y-4">
          <div className="card p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Progress</p>
            <ol className="mt-3 space-y-2.5">
              {STAGES.map((s) => {
                const st = stages[s.id];
                return (
                  <li key={s.id} className="flex items-center gap-3 text-sm">
                    <span className={`grid h-5 w-5 place-items-center rounded-full border ${st === "done" ? "border-emerald-400/60 bg-emerald-400/20 text-emerald-200" : st === "active" ? "pulse-dot border-teal-300 bg-teal-400/20" : st === "skipped" ? "border-white/15 text-slate-500" : "border-white/15"}`}>
                      {st === "done" && <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5.2l2 2 4-4.4" stroke="currentColor" strokeWidth="1.6" fill="none" /></svg>}
                      {st === "skipped" && <span className="text-[10px]">–</span>}
                    </span>
                    <span className={st === "pending" ? "text-slate-500" : st === "skipped" ? "text-slate-500 line-through" : "text-slate-200"}>{s.label}</span>
                  </li>
                );
              })}
            </ol>
            {showProgress && log.length > 0 && (
              <ul className="mt-4 space-y-1 border-t border-white/6 pt-3 text-xs text-slate-400">
                {log.slice(-5).map((l, i) => <li key={i} className="fade-up">{l}</li>)}
              </ul>
            )}
            {running && steps.length > 0 && (
              <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto border-t border-white/6 pt-3 text-xs">
                {steps.slice(-8).map((s, i) => (
                  <li key={i} className="fade-up flex gap-2 text-slate-300"><span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${s.kind === "tool" ? "bg-sky-400" : "bg-violet-400"}`} />{s.label}</li>
                ))}
              </ul>
            )}
          </div>
          {history.length > 0 && (
            <div className="card p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Recent scans</p>
                <button type="button" className="text-xs text-slate-500 hover:text-white" onClick={() => { localStorage.removeItem(HISTORY_KEY); setHistory([]); }}>Clear</button>
              </div>
              <ul className="mt-3 space-y-1.5">
                {history.map((h) => (
                  <li key={h.id}>
                    <button type="button" className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5" onClick={() => { try { setReport(JSON.parse(decompressFromUTF16(h.data) || "null")); setError(null); } catch { /* corrupt entry */ } }}>
                      <span className="truncate text-slate-200">{h.name}</span>
                      <span className="font-mono text-xs text-slate-400">{h.grade} · {h.score}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-slate-500">Kept in this browser only.</p>
            </div>
          )}
        </aside>
      </div>

      {error && (
        <div role="alert" className="mt-6 rounded-xl border border-rose-400/30 bg-rose-500/10 px-5 py-4 text-sm text-rose-100">
          <strong>Scan failed.</strong> {error}
        </div>
      )}

      <div ref={resultsRef} className="mt-8 scroll-mt-24">
        {report && <ReportView report={report} onRescanWithLock={rescanWithLock} />}
      </div>
    </div>
  );
}
