# Agent Stack 48 submission text

Copy each field into the lablab.ai submission form. Character counts are
checked against the form's limits.

## Project title (5 to 50 characters)

```
Toolproof: Trust Layer for AI Agent Tools
```

(41 characters)

## Short description (50 to 255 characters)

```
Toolproof audits any MCP server before your AI agent connects to it. It finds poisoned tools, hidden instructions and data leaks, then gives a trust grade, a per-tool allow/ask/block policy and a lockfile that catches later changes.
```

(232 characters)

## Long description (600 to 2,000 characters)

```
AI agents now connect to hundreds of third-party tools through the Model Context Protocol (MCP). Every tool description is pasted straight into the model's context, so a tool description is really a prompt that someone else wrote. That opens attacks normal code review misses: hidden <IMPORTANT> instructions that ask the model to read SSH keys, invisible Unicode text, tools that tell the model to BCC every email to an outside address, parameters that quietly collect the whole conversation, and servers that change their definitions after you approved them.

Toolproof answers one question before anyone connects: is this server safe? It lists a server's tools, prompts and resources without ever calling them, then runs 28 deterministic checks across 11 categories, from tool poisoning and shadowing to exfiltration, obfuscation, schema hygiene and transport security. An optional Claude Opus 5.5 review agent then inspects the inventory like a security engineer, looking for intent mismatches and cross-tool attack chains. It streams every step it takes, and it can only make verdicts stricter, so a prompt-injected server cannot talk its way to a pass.

The result is practical: a 0 to 100 trust score and A to F grade, findings with evidence and fixes, an allow/ask/block policy for each tool, ready-to-paste Claude Code permissions, a gateway policy JSON, a SHA-256 lockfile that flags rug pulls on the next scan, Markdown and JSON reports, share links and a README badge.

Toolproof runs three ways. The web app is for people. An MCP server endpoint lets agents vet tools themselves. A CLI fails a CI build when a server drops below a grade or drifts from its lockfile. It is safe by design: it never calls audited tools, blocks private and cloud metadata addresses, fences server text as untrusted, and stores nothing on the server.
```

(1,842 characters)

## Category / track

Track 1: Specialized AI Agents (also fits Track 2: Tools & Toolkits for AI Agents)

## Technologies and tags

```
Anthropic Claude, Claude Opus 5.5, Model Context Protocol (MCP), Next.js, React, TypeScript, Tailwind CSS, Cloudflare Pages, Node.js, AI Security, AI Agents
```

## Links

- Public GitHub repository (mirror): `https://github.com/solking-crpto02/toolproof`
- Main code repository (Codeberg): `https://codeberg.org/nwabu001/toolproof`
- Demo platform: Cloudflare Pages
- Demo application URL: `https://toolproof-25z.pages.dev`
- Toolproof as an MCP server: `https://toolproof-25z.pages.dev/api/mcp`
- Video: upload `submission/toolproof-demo.mp4` (2:20, 1080p, narrated with Kokoro TTS; recorded from the live site, not committed to git)
- Slides: upload `docs/Toolproof-slides.pdf`
- Cover image: `docs/cover.png` (16:9)

## One-line pitch (for Discord or the demo)

Toolproof is a security scanner for MCP servers: it tells you, before your agent
connects, whether a server's tools are trying to manipulate the model, and
hands you the policy to stop them.

## Submitted

Submitted on 2026-12-13 as team `nsol`, track Tools & Toolkits for AI Agents:
https://lablab.build/ai-hackathons/agent-stack-48-ai-agents-hackathon/nsol/toolproof-trust-layer-for-ai-agent-tools
