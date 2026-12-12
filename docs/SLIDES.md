# Slide outline (8 slides, 16:9)

A finished PDF of this deck is ready to upload: `docs/Toolproof-slides.pdf`.
The outline below is there if you want to change it in your own slide tool.

Build in Google Slides, Keynote or PowerPoint with the dark theme from the app
(background #070b14, accent teal #2dd4bf), then export to PDF for lablab.
Logos are in `public/logo.svg` and `public/logo-mark.svg`; screenshots are in
`docs/screenshots/`.

1. **Toolproof**
   The trust layer for AI agent tools. Logo, one-line pitch, team name.

2. **The problem: tool text is a prompt**
   - Agents connect to hundreds of MCP servers.
   - Every description is pasted into the model's context.
   - Poisoning, invisible text, shadowing, exfiltration, rug pulls.
   - No quick way to ask "is this server safe?"

3. **The solution**
   Scan before you connect: trust grade, findings with fixes, per-tool
   allow/ask/block policy, lockfile. Screenshot: `scan-poisoned.png`.

4. **How it works**
   Inventory (never calls tools) → 28 deterministic checks → Claude Opus 5.5
   review agent (can only tighten) → score and policy → lockfile and drift.
   Use the diagram from the README.

5. **Live demo**
   Poisoned QuickNotes server: grade F, hidden `<IMPORTANT>` block, invisible
   Unicode, BCC hijack, Cyrillic look-alike tool name.

6. **Works where builders work**
   Web app · MCP server for agents (`claude mcp add ... /api/mcp`) · CLI and CI
   gate · Claude Code permissions export. Screenshot: `exports.png`.

7. **Safe by design and business value**
   Never calls audited tools, SSRF guard, untrusted-data fencing, no storage.
   Who pays: security teams, agent platforms, MCP registries (badge and
   scan-on-publish), enterprises approving tools.

8. **What's next**
   Registry-wide scanning, signed lockfiles, gateway plug-ins, team
   dashboards. Links: codeberg.org/nwabu001/toolproof and toolproof-25z.pages.dev.
