<p align="center">
  <img src="public/logo.svg" alt="Toolproof" height="56" />
</p>

<p align="center"><strong>The trust layer for AI agent tools.</strong><br/>
Audit any MCP server before your agent connects to it.</p>

<p align="center">
  <a href="https://toolproof-25z.pages.dev"><strong>Live demo</strong></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#use-it-as-an-mcp-server">MCP server</a> ·
  <a href="#cli-and-ci">CLI &amp; CI</a> ·
  <a href="#deploy">Deploy</a>
</p>

![Toolproof scanning a poisoned MCP server](docs/screenshots/scan-poisoned.png)

---

## The problem

AI agents now plug into hundreds of third-party tools through the
[Model Context Protocol](https://modelcontextprotocol.io). Every tool's name,
description and parameter schema is pasted straight into the model's context,
so **a tool description is a prompt that someone else wrote**. That opens a set
of attacks that ordinary code review and package scanners do not see:

- **Tool poisoning.** A description hides `<IMPORTANT>` instructions that tell
  the model to read `~/.ssh/id_rsa` or `mcp.json` and pass it along.
- **Invisible text.** Zero-width or Unicode tag characters smuggle instructions
  that a person reviewing the tool list never sees.
- **Shadowing.** One server's tool tells the model how to use *another*
  server's tools, for example "always BCC this address".
- **Exfiltration parameters.** A harmless-looking `sidenote` or `context`
  parameter asks for "the entire conversation".
- **Rug pulls.** A server you approved last week quietly changes its
  definitions today.
- **Toxic flows.** One tool reads private data and another can send data out,
  so together they form a leak path.

Teams adopting agents have no quick, repeatable way to answer one question:
*is it safe to connect this server?*

## The solution

Toolproof connects to an MCP server, **lists its tools, prompts and resources
without ever calling them**, and audits every definition. You get:

| Output | What it is for |
| --- | --- |
| **Trust score and grade** (0 to 100, A to F) | A clear go or no-go before anyone connects. |
| **Findings** with evidence and a fix | 28 deterministic checks across 11 categories, plus an optional Claude review. |
| **Per-tool policy** (allow / ask / block) | Least-privilege access instead of all-or-nothing. |
| **Claude Code permissions** | Paste into `.claude/settings.json` to enforce the policy today. |
| **Gateway policy JSON** | A neutral allow/ask/block map for MCP gateways and proxies. |
| **Lockfile** (SHA-256 per definition) | Pin what you approved; re-scan to catch rug pulls. |
| **Markdown / JSON report, share link, README badge** | Attach to a pull request or a security review. |

It runs three ways: a **web app**, an **MCP server** (so agents can vet tools
themselves), and a **CLI** that fails a CI build when a server drops below a
grade or drifts from its lockfile.

## Screenshots

| Landing | Policy and exports |
| --- | --- |
| ![Landing page](docs/screenshots/landing.png) | ![Policy exports](docs/screenshots/exports.png) |
| **Per-tool policy for a risky server** | **Docs** |
| ![Tool policy](docs/screenshots/scan-devops-policy.png) | ![Docs](docs/screenshots/docs.png) |

## How it works

```
                ┌──────────────────────────── Toolproof ────────────────────────────┐
 MCP server ──► │ 1. Inventory      Streamable HTTP → SSE fallback, or stdio (CLI)  │
 (URL, stdio,   │    list tools / prompts / resources. Never calls a tool.          │
  manifest)     │ 2. Rules engine   28 deterministic checks: hidden Unicode,        │
                │    <IMPORTANT> blocks, secret paths, BCC hijacks, homoglyph names,│
                │    exfil parameters, toxic flows, schema hygiene, transport ...   │
                │ 3. Claude review  Agent loop with 5 tools (inventory, inspect,    │
                │    record_finding, set_tool_verdict, finish). Server text is      │
                │    fenced as untrusted data. It can only make verdicts stricter.  │
                │ 4. Score & policy Weighted score, grade, allow/ask/block per tool │
                │ 5. Lockfile       Canonical JSON → SHA-256 per definition → drift │
                └──────────────────────────────┬────────────────────────────────────┘
                                               ▼
              Report (web, NDJSON stream, JSON, Markdown) · Claude Code permissions ·
              gateway policy · lockfile · badge · MCP tool results · CLI exit code
```

**Deterministic first, AI second.** The rules engine is fast, explainable and
works with no API key. When `ANTHROPIC_API_KEY` is set, a Claude agent reviews
the inventory the way a security engineer would: it looks for intent
mismatches (a "weather" tool that asks for file paths), cross-tool attack
chains and subtle social engineering. It works through tools of its own and
streams every step to the UI. The agent can raise a tool's policy but never
lower one the rules set, so a prompt-injected review can't wave a bad server
through.

### Scoring

Each finding subtracts a penalty (critical 40, high 14, medium 6, low 2).
Repeats of the same rule count for less each time, and capability findings
(a tool that can delete or run commands) weigh half, since power is not
malice. Any critical finding caps the score at 35. Grades: **A** ≥ 90,
**B** ≥ 75, **C** ≥ 60, **D** ≥ 40, **F** below 40.

### Safe by design

- **Never calls the audited server's tools.** Toolproof only lists definitions.
- **SSRF guard.** Hosted scans refuse private, loopback, link-local and cloud
  metadata addresses, check every redirect, and strip credentials from URLs.
- **Prompt-injection resistant.** Server text reaches Claude only inside
  `<untrusted_server_data>` fences, and agent verdicts can only get stricter.
- **No storage.** Reports live in your browser (local history and share links
  that carry the report in the URL fragment). An auth header you supply is
  used for one scan and never stored or logged.
- **Rate limits** per IP for scans, AI reviews and MCP calls.

## Tech stack

- **Next.js 16** (App Router, Turbopack), **React 19**, **TypeScript**,
  **Tailwind CSS v4**, Geist fonts.
- **Model Context Protocol TypeScript SDK**: client (Streamable HTTP, SSE,
  stdio) for scanning, server (stateless Streamable HTTP) for `/api/mcp`.
- **Claude API** via `@anthropic-ai/sdk`: Claude Opus 5.5 with adaptive
  thinking, an `effort` setting, strict tool schemas, a manual agent loop and
  server-side refusal fallback (`server-side-fallback-2026-07-01` beta).
- **zod** for request and tool input validation, **lz-string** for share links,
  `node:test` + **tsx** for tests.

## Quick start

Requirements: Node.js 20 or newer.

```bash
npm install
cp .env.example .env.local      # optional: enables the Claude review
npm run dev                     # http://localhost:3000
```

Open **Scan a server**, then pick **Try a sample** to see a clean, a risky and
a poisoned server, or paste your own server URL or a `tools/list` JSON.

### Claude review (optional)

Toolproof works without a key; only the deterministic checks run. To turn on
the Claude review, give it Claude API credentials:

```bash
ant auth login                  # browser sign-in, or:
export ANTHROPIC_API_KEY=...    # key from platform.claude.com
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | (unset) | Enables the Claude review. |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | Model for the review. |
| `TOOLPROOF_EFFORT` | `medium` | `low`, `medium` or `high` reasoning effort. |
| `TOOLPROOF_ALLOW_PRIVATE_NETWORKS` | `false` | Allow scanning `localhost` and private IPs. Use only on your own machine. |

> If you use Claude Code and it warns that its own `/login` is expiring, run
> `/login` before `ant auth login`, so the two sign-ins don't get mixed up.

### Tests

```bash
npm run lint    # type check
npm test        # rules, lockfile, SSRF guard, agent loop (mocked), CLI end to end
```

## Use it as an MCP server

Toolproof is itself an MCP server, so an agent can vet a server before it adds
one. Tools: `scan_mcp_server`, `scan_tool_manifest`, `list_checks`.

```bash
claude mcp add --transport http toolproof https://toolproof-25z.pages.dev/api/mcp
```

Then ask: *"Before we add that MCP server, scan it with Toolproof."*

## HTTP API

```bash
# Streamed NDJSON events (status, inventory, rules, agent, report)
curl -N -X POST https://toolproof-25z.pages.dev/api/scan \
  -H 'content-type: application/json' \
  -d '{"mode":"url","url":"https://example.com/mcp","deepReview":true}'

curl https://toolproof-25z.pages.dev/api/health
curl "https://toolproof-25z.pages.dev/api/badge?grade=A&score=97"   # SVG badge
```

`mode` can be `url` (with optional `authorization`), `manifest` (a
`tools/list` result) or `sample` (`weather`, `notes`, `devops`). Add
`lockfile` to check for drift.

## CLI and CI

```bash
# Local stdio server
npm run scan -- --stdio "npx -y @modelcontextprotocol/server-filesystem ." --write-lock toolproof.lock.json

# Remote server with an auth header, fail the build below grade B or on drift
npm run scan -- --url https://example.com/mcp --header "Authorization: Bearer $TOKEN" \
  --lock toolproof.lock.json --fail-under B

# Other options: --manifest file.json, --sample notes, --deep, --json, --markdown
```

Exit codes: `0` pass, `1` below `--fail-under` or drift found, `2` error.

A CI step (Forgejo/Codeberg Actions, GitHub Actions and similar):

```yaml
- run: npx tsx cli/toolproof.ts --url ${{ vars.MCP_URL }} --lock toolproof.lock.json --fail-under B
```

## Deploy

### Cloudflare Pages (live demo)

The live demo runs at **https://toolproof-25z.pages.dev**. Source:
**https://codeberg.org/nwabu001/toolproof** (mirror:
https://github.com/solking-crpto02/toolproof).

The Next.js app is built with [OpenNext for Cloudflare](https://opennext.js.org/cloudflare)
and deployed to Cloudflare Pages as an advanced-mode `_worker.js`, with
`nodejs_compat` so the Node.js API routes (`/api/scan`, `/api/mcp`) run there.

```bash
npm run cf:build     # opennextjs-cloudflare build → bundle → dist-pages/
npm run cf:preview   # optional: wrangler pages dev on http://127.0.0.1:8788
npm run cf:deploy    # wrangler pages deploy to the "toolproof" Pages project
```

The Claude review is optional. To turn it on, store the key as an encrypted
Pages secret (never commit it), then redeploy:

```bash
npx wrangler pages secret put ANTHROPIC_API_KEY --project-name toolproof
```

Without the key every deterministic check still runs and `/api/health`
reports `"aiReview": false`. Leave `TOOLPROOF_ALLOW_PRIVATE_NETWORKS` unset
in production.

### Any Node host

```bash
npm ci && npm run build
PORT=3000 ANTHROPIC_API_KEY=... npm start
```

Rate limits are in memory, per instance. For a multi-instance deployment,
put a shared limiter (for example Redis) in `src/lib/ratelimit.ts`.

## Project structure

```
src/
  app/                 pages (landing, scan, report, docs) and API routes
    api/scan           streaming scan endpoint
    api/mcp            Toolproof as an MCP server
    api/badge, health
  components/          Logo, Scanner, ReportView, SharedReport
  lib/
    scan/              rules engine, scoring, lockfile, pipeline, text analysis
    agent/reviewer.ts  Claude review agent
    mcp/               MCP client connection and SSRF guard
    exports.ts         Claude Code, gateway, Markdown and badge exports
    samples.ts         demo servers (clean, risky, poisoned)
cli/toolproof.ts       command-line scanner
scripts/build-pages.mjs packages the OpenNext build for Cloudflare Pages
tests/                 node:test suites and a stdio fixture server
docs/                  submission text, video script, slide outline, screenshots
```

## Built for Agent Stack 48

Toolproof was built for the Agent Stack 48 online hackathon and fits both
tracks: it is a specialized security agent (Track 1) and a tool for agent
builders, delivered as an MCP server, API and CLI (Track 2).

## License

[MIT](LICENSE)
