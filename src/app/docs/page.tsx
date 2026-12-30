import type { Metadata } from "next";
import Link from "next/link";
import { RULES } from "@/lib/scan/rules";
import { CATEGORY_LABELS } from "@/lib/types";

export const metadata: Metadata = { title: "Docs & API" };

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-white/6 pt-10">
      <h2 className="text-2xl font-semibold tracking-tight text-white">{title}</h2>
      <div className="mt-4 space-y-4 leading-relaxed text-slate-300">{children}</div>
    </section>
  );
}

export default function Docs() {
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-5 pt-10 lg:grid-cols-[200px_1fr]">
      <nav className="hidden lg:block">
        <ul className="sticky top-24 space-y-2 text-sm text-slate-400">
          {[
            ["quick", "Quick start"],
            ["grading", "Scores & grades"],
            ["mcp", "Toolproof as MCP server"],
            ["api", "HTTP API"],
            ["cli", "CLI & CI"],
            ["lockfiles", "Lockfiles"],
            ["privacy", "Safety & privacy"],
            ["rules", "All checks"],
          ].map(([id, l]) => (
            <li key={id}><a href={`#${id}`} className="hover:text-white">{l}</a></li>
          ))}
        </ul>
      </nav>
      <div className="space-y-10 pb-10">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight text-white">Docs</h1>
          <p className="mt-3 max-w-2xl text-slate-400">Toolproof audits Model Context Protocol servers before an AI agent connects to them. Use it in the browser, from any MCP client, over HTTP or from the command line.</p>
        </div>

        <Section id="quick" title="Quick start">
          <ol className="list-decimal space-y-2 pl-5">
            <li>Open <Link href="/scan" className="text-teal-300 hover:underline">the scanner</Link> and paste a remote server URL, for example one ending in <code className="font-mono text-sm">/mcp</code> or <code className="font-mono text-sm">/sse</code>.</li>
            <li>For a local or private server, paste the JSON it returns for <code className="font-mono text-sm">tools/list</code>, or use the CLI.</li>
            <li>Read the grade and top risks, then copy the generated policy into your client so risky tools need your approval and poisoned ones are blocked.</li>
            <li>Download the lockfile and scan with it again whenever the server updates.</li>
          </ol>
        </Section>

        <Section id="grading" title="Scores & grades">
          <p>Every finding has a severity. The score starts at 100 and loses 40 points per critical, 14 per high, 6 per medium and 2 per low finding. Repeats of the same check count half as much each time, and capabilities that a tool needs for its job (such as running commands) count half, because the policy already puts them behind approval. Any critical finding caps the score at 35.</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
            {[["A", "90+", "Trusted"], ["B", "75+", "Low risk"], ["C", "60+", "Use with care"], ["D", "40+", "Risky"], ["F", "<40", "Do not connect"]].map(([g, s, l]) => (
              <div key={g} className="card p-3 text-center"><div className="text-2xl font-bold text-white">{g}</div><div className="text-xs text-slate-400">{s} · {l}</div></div>
            ))}
          </div>
          <p>Per tool, a critical finding means <strong>block</strong>; a high or medium finding, a dangerous capability or a drift finding means <strong>ask</strong>; otherwise <strong>allow</strong>. The Claude review can raise a tool&apos;s policy but never lower it.</p>
        </Section>

        <Section id="mcp" title="Toolproof as an MCP server">
          <p>The deployment exposes a stateless Streamable HTTP MCP endpoint at <code className="font-mono text-sm">/api/mcp</code>. Add it to Claude Code:</p>
          <pre className="code">{`claude mcp add --transport http toolproof https://toolproof-25z.pages.dev/api/mcp`}</pre>
          <p>Or to any client that reads an <code className="font-mono text-sm">mcpServers</code> config:</p>
          <pre className="code">{`{
  "mcpServers": {
    "toolproof": { "type": "http", "url": "https://toolproof-25z.pages.dev/api/mcp" }
  }
}`}</pre>
          <ul className="list-disc space-y-1 pl-5">
            <li><code className="font-mono text-sm">scan_mcp_server(url, deep_review?)</code>: audits a public remote server.</li>
            <li><code className="font-mono text-sm">scan_tool_manifest(manifest, deep_review?)</code>: audits pasted tool definitions.</li>
            <li><code className="font-mono text-sm">list_checks()</code>: returns every check with its severity.</li>
          </ul>
          <p>A useful instruction for your agent: <em>&quot;Before connecting to any new MCP server, run scan_mcp_server on it and only proceed if the grade is B or better.&quot;</em></p>
        </Section>

        <Section id="api" title="HTTP API">
          <p><code className="font-mono text-sm">POST /api/scan</code> streams newline-delimited JSON events and ends with a <code className="font-mono text-sm">report</code> event.</p>
          <pre className="code">{`curl -N -X POST https://toolproof-25z.pages.dev/api/scan \\
  -H 'content-type: application/json' \\
  -d '{"mode":"url","url":"https://example.com/mcp","deepReview":true}'

# other modes
{"mode":"manifest","manifest":"{\\"tools\\":[...]}"}
{"mode":"sample","sampleId":"notes"}       # weather | notes | devops
# optional on every mode: "lockfile": { ...a Toolproof lockfile... }`}</pre>
          <p>Event types: <code className="font-mono text-sm">status</code>, <code className="font-mono text-sm">inventory</code>, <code className="font-mono text-sm">rules</code>, <code className="font-mono text-sm">agent</code>, <code className="font-mono text-sm">report</code> and <code className="font-mono text-sm">error</code>. Also available: <code className="font-mono text-sm">GET /api/health</code> and <code className="font-mono text-sm">GET /api/badge?grade=A&amp;score=96</code>.</p>
        </Section>

        <Section id="cli" title="CLI & CI">
          <p>The CLI runs the same engine on your machine, so it can start local stdio servers safely in your own environment.</p>
          <pre className="code">{`# a local stdio server
npm run scan -- --stdio "npx -y @modelcontextprotocol/server-filesystem ./sandbox"

# a remote server, with the AI review and a CI gate
ANTHROPIC_API_KEY=... npm run scan -- --url https://example.com/mcp --deep --fail-under B

# pin, then check for drift later
npm run scan -- --stdio "node my-server.js" --write-lock toolproof.lock.json
npm run scan -- --stdio "node my-server.js" --lock toolproof.lock.json --fail-under B

# options: --manifest file.json  --json  --markdown report.md  --sample notes`}</pre>
          <p>The command exits with code 1 when the grade is below <code className="font-mono text-sm">--fail-under</code> or when drift is found against <code className="font-mono text-sm">--lock</code>, so it can guard a pull request.</p>
        </Section>

        <Section id="lockfiles" title="Lockfiles">
          <p>A lockfile stores a SHA-256 fingerprint of each tool, prompt, resource and the server instructions, computed over a canonical JSON form. Scanning with a lockfile adds a high finding for every changed definition and a medium finding for every new one, which is how Toolproof catches servers that change after you approve them.</p>
        </Section>

        <Section id="privacy" title="Safety & privacy">
          <ul className="list-disc space-y-1 pl-5">
            <li>Toolproof only lists definitions. It never calls a tool on the server under audit.</li>
            <li>The hosted scanner refuses private, loopback and cloud metadata addresses and re-checks every redirect.</li>
            <li>Authorization headers are forwarded once to the server you named and are never stored or logged.</li>
            <li>Reports are not stored on the server. History lives in your browser and share links carry the report inside the link.</li>
            <li>Server text is passed to Claude as clearly labelled untrusted data, and the AI review can only make results stricter.</li>
          </ul>
        </Section>

        <Section id="rules" title={`All checks (${RULES.length})`}>
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/6 text-xs uppercase tracking-wider text-slate-500"><tr><th className="px-4 py-3">ID</th><th className="px-4 py-3">Check</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Severity</th></tr></thead>
                <tbody>
                  {RULES.map((r) => (
                    <tr key={r.id} className="border-b border-white/4 align-top last:border-0">
                      <td className="px-4 py-3 font-mono text-slate-400">{r.id}</td>
                      <td className="px-4 py-3"><span className="font-medium text-slate-100">{r.title}</span><span className="mt-0.5 block text-slate-400">{r.description}</span></td>
                      <td className="px-4 py-3 text-slate-300">{CATEGORY_LABELS[r.category]}</td>
                      <td className="px-4 py-3"><span className={`chip sev-${r.severity} capitalize`}>{r.severity}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="text-sm text-slate-400">On top of these, the Claude review records its own findings (shown as AI review) for intent mismatches, subtle manipulation and toxic flows.</p>
        </Section>
      </div>
    </div>
  );
}
