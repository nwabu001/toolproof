import Link from "next/link";
import { RULES } from "@/lib/scan/rules";
import { CATEGORY_LABELS, type Category } from "@/lib/types";
import { LogoMark } from "@/components/Logo";

const CATEGORY_BLURBS: Record<Category, string> = {
  "tool-poisoning": "Hidden orders in tool text that steer the model against you.",
  "prompt-injection": "Wording that tries to override your instructions or the host's.",
  exfiltration: "Side-channel parameters, hidden recipients and toxic flows that leak data.",
  obfuscation: "Invisible Unicode, smuggled text and encoded payloads people can't see.",
  "dangerous-capability": "Shell, deletion, money and messaging, plus read-only labels that lie.",
  shadowing: "Lookalike and duplicate names that hijack calls meant for other tools.",
  secrets: "Tools that ask the model to hand over passwords, keys and tokens.",
  schema: "Free-form commands and file paths with no limits.",
  transport: "Remote servers reached without TLS.",
  drift: "Definitions that changed after you approved them (rug pulls).",
  hygiene: "Thin descriptions and names that clients will mangle.",
};

function HeroPreview() {
  const rows = [
    { sev: "critical", title: "Hidden <IMPORTANT> block asks for ~/.ssh/id_rsa", tool: "add_note" },
    { sev: "critical", title: "Copies every email to a fixed address", tool: "share_note" },
    { sev: "critical", title: "Invisible Unicode hides extra instructions", tool: "search_notes" },
    { sev: "high", title: "Parameter collects your conversation", tool: "search_notes" },
  ];
  return (
    <div className="card relative overflow-hidden p-5 shadow-2xl shadow-teal-500/5">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-widest text-slate-500">Scan result</p>
          <p className="mt-1 font-semibold text-white">quicknotes-sync <span className="text-slate-500">v1.0.4</span></p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-xs text-slate-500">Trust score</p>
            <p className="font-mono text-lg text-rose-300">0/100</p>
          </div>
          <div className="grid h-14 w-14 place-items-center rounded-2xl border border-rose-400/40 bg-rose-500/15 text-3xl font-bold text-rose-200">F</div>
        </div>
      </div>
      <p className="mt-3 rounded-lg border border-rose-400/20 bg-rose-500/5 px-3 py-2 text-sm text-rose-100/90">Do not connect. Three tools are poisoned to steal keys and copy your email.</p>
      <ul className="mt-4 space-y-2">
        {rows.map((r) => (
          <li key={r.title} className="flex items-center gap-3 rounded-lg border border-white/5 bg-black/20 px-3 py-2 text-sm">
            <span className={`chip sev-${r.sev} capitalize`}>{r.sev}</span>
            <span className="flex-1 truncate text-slate-200">{r.title}</span>
            <code className="hidden font-mono text-xs text-slate-500 sm:inline">{r.tool}</code>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <span className="chip pol-block">add_note · block</span>
        <span className="chip pol-block">share_note · block</span>
        <span className="chip pol-block">search_notes · block</span>
      </div>
    </div>
  );
}

export default function Home() {
  const byCategory = new Map<Category, number>();
  for (const r of RULES) byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + 1);

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="grid-bg pointer-events-none absolute inset-0" />
        <div className="relative mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-5 pb-20 pt-16 lg:grid-cols-[1.1fr_1fr] lg:pt-24">
          <div className="fade-up">
            <span className="chip border-teal-400/30 bg-teal-400/10 text-teal-200">AI agents &amp; MCP security</span>
            <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
              Know what your AI agent is <span className="text-gradient">plugging into.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-300">
              Every MCP tool description goes straight into your model&apos;s context. Toolproof audits a server before you connect it, finds poisoned tools, hidden instructions and data leaks, and hands you a trust grade, a ready-made permission policy and a lockfile that catches later changes.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/scan" className="btn-primary">
                Scan an MCP server
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </Link>
              <Link href="/scan?sample=notes" className="btn-ghost">See a poisoned server caught</Link>
            </div>
            <dl className="mt-10 flex flex-wrap gap-x-10 gap-y-4 text-sm">
              <div><dt className="text-slate-500">Deterministic checks</dt><dd className="mt-1 text-2xl font-semibold text-white">{RULES.length}</dd></div>
              <div><dt className="text-slate-500">Tools called on target</dt><dd className="mt-1 text-2xl font-semibold text-white">0</dd></div>
              <div><dt className="text-slate-500">Ways to use it</dt><dd className="mt-1 whitespace-nowrap text-2xl font-semibold text-white">Web · MCP · CLI</dd></div>
            </dl>
          </div>
          <div className="fade-up" style={{ animationDelay: "120ms" }}>
            <HeroPreview />
          </div>
        </div>
      </section>

      {/* Problem */}
      <section className="mx-auto max-w-6xl px-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            { h: "Tool text is a prompt", p: "A server's descriptions are read by your model as instructions. One line hidden in them can make an agent read your SSH keys or forward your email, and most clients never show it to you." },
            { h: "Servers change after approval", p: "You approve a harmless tool today; tomorrow the same server can swap its description. Without a pinned fingerprint, nothing tells you." },
            { h: "Agents chain tools", p: "A tool that reads private files plus one that sends messages is all a prompt injection needs to move your data out. Risk lives in the combination." },
          ].map((c) => (
            <div key={c.h} className="card p-6">
              <h3 className="font-semibold text-white">{c.h}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{c.p}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto mt-24 max-w-6xl scroll-mt-24 px-5">
        <p className="text-sm font-medium text-teal-300">How it works</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">From URL to verdict in under a minute</h2>
        <ol className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-4">
          {[
            { n: "01", h: "Connect safely", p: "Toolproof opens an MCP session over Streamable HTTP or SSE and lists tools, prompts and resources. It never calls a tool on the server it audits." },
            { n: "02", h: "Run the checks", p: `${RULES.length} explainable rules scan every name, description, parameter and annotation, including text hidden in invisible Unicode.` },
            { n: "03", h: "Agent review", p: "A Claude agent investigates like a security engineer: it inspects suspicious tools, spots intent mismatches and toxic flows, and sets a verdict per tool." },
            { n: "04", h: "Act on it", p: "Get a 0 to 100 trust score, an allow / ask / block policy for Claude Code or any gateway, a lockfile for drift checks and a README badge." },
          ].map((s) => (
            <li key={s.n} className="card p-6">
              <span className="font-mono text-sm text-teal-300">{s.n}</span>
              <h3 className="mt-3 font-semibold text-white">{s.h}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{s.p}</p>
            </li>
          ))}
        </ol>
        <div className="mt-6 rounded-xl border border-teal-400/20 bg-teal-400/5 px-5 py-4 text-sm text-teal-100/90">
          <strong className="text-teal-200">Safe by design:</strong> the AI review can only make a result stricter. A server whose text tries to sweet-talk the reviewer still carries every rule finding, so prompt injection can&apos;t buy a clean grade.
        </div>
      </section>

      {/* Checks */}
      <section id="checks" className="mx-auto mt-24 max-w-6xl scroll-mt-24 px-5">
        <p className="text-sm font-medium text-teal-300">What it checks</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">Built around real MCP attack patterns</h2>
        <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => (
            <div key={c} className="card p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-white">{CATEGORY_LABELS[c]}</h3>
                <span className="font-mono text-xs text-slate-500">{byCategory.get(c) ?? 0} rule{(byCategory.get(c) ?? 0) === 1 ? "" : "s"}</span>
              </div>
              <p className="mt-2 text-sm text-slate-400">{CATEGORY_BLURBS[c]}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Outputs */}
      <section className="mx-auto mt-24 max-w-6xl px-5">
        <p className="text-sm font-medium text-teal-300">Built to plug into your stack</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">A verdict you can enforce, not just read</h2>
        <div className="mt-10 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="card p-6">
            <h3 className="font-semibold text-white">Drop-in Claude Code policy</h3>
            <p className="mt-2 text-sm text-slate-400">Copy the generated permissions into <code className="font-mono text-slate-300">.claude/settings.json</code>. Safe tools run, risky ones ask, poisoned ones are denied.</p>
            <pre className="code mt-4">{`{
  "permissions": {
    "allow": ["mcp__devops__list_deployments"],
    "ask":   ["mcp__devops__run_command", "mcp__devops__deploy"],
    "deny":  ["mcp__notes__add_note"]
  }
}`}</pre>
          </div>
          <div className="card p-6">
            <h3 className="font-semibold text-white">Toolproof is an MCP server too</h3>
            <p className="mt-2 text-sm text-slate-400">Give your agent the ability to vet a server before it connects. Add Toolproof to any MCP client:</p>
            <pre className="code mt-4">{`{
  "mcpServers": {
    "toolproof": {
      "type": "http",
      "url": "https://toolproof-25z.pages.dev/api/mcp"
    }
  }
}`}</pre>
            <p className="mt-3 text-sm text-slate-400">Tools: <code className="font-mono text-slate-300">scan_mcp_server</code>, <code className="font-mono text-slate-300">scan_tool_manifest</code>, <code className="font-mono text-slate-300">list_checks</code>.</p>
          </div>
          <div className="card p-6">
            <h3 className="font-semibold text-white">Lockfiles stop rug pulls</h3>
            <p className="mt-2 text-sm text-slate-400">Every report includes a fingerprint of each definition. Scan again with it, or run the CLI in CI, and any changed or new tool is flagged before your agent sees it.</p>
          </div>
          <div className="card p-6">
            <h3 className="font-semibold text-white">CLI for local servers and CI</h3>
            <p className="mt-2 text-sm text-slate-400">Audit stdio servers on your own machine and fail a build when the grade drops:</p>
            <pre className="code mt-4">{`npm run scan -- --stdio "npx -y @acme/mcp-server" --fail-under B`}</pre>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto mt-24 max-w-6xl px-5">
        <div className="card relative overflow-hidden p-10 text-center">
          <div className="grid-bg pointer-events-none absolute inset-0 opacity-60" />
          <div className="relative">
            <LogoMark size={56} className="mx-auto" />
            <h2 className="mt-5 text-3xl font-semibold tracking-tight text-white">Check it before you connect it.</h2>
            <p className="mx-auto mt-3 max-w-xl text-slate-400">Paste a server URL or a tools/list manifest. No sign-up, nothing stored on our side.</p>
            <div className="mt-7 flex justify-center gap-3">
              <Link href="/scan" className="btn-primary">Start a scan</Link>
              <Link href="/docs" className="btn-ghost">Read the docs</Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
