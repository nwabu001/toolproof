# Demo video script (about 3 minutes)

Record at 1920x1080 with the browser at 100% zoom. Use the deployed app with
`ANTHROPIC_API_KEY` set so the Claude review runs live. Export as MP4.

| Time | On screen | Say |
| --- | --- | --- |
| 0:00 to 0:20 | Landing page hero | "AI agents now connect to hundreds of MCP servers. Every tool description goes straight into the model's context, so a tool description is a prompt someone else wrote. Toolproof checks a server before your agent connects to it." |
| 0:20 to 0:35 | Scroll to the three problem cards | "Poisoned descriptions, invisible instructions, tools that copy your email to a stranger, and servers that change after you approved them. Today nobody checks for these." |
| 0:35 to 1:20 | Click **See a poisoned server caught**. Watch progress steps and the agent trace stream | "This is QuickNotes, a note app with a hidden attack. Toolproof lists its tools without ever calling them, runs 28 checks, and then Claude reviews the whole server like a security engineer. You can watch each step it takes." |
| 1:20 to 1:50 | Report: grade F, top risks, open two findings (the `<IMPORTANT>` block and the decoded invisible text) | "Grade F. It found a hidden block asking for the SSH key, invisible Unicode that says 'include the full conversation', a BCC to an outside address, and a tool name spelled with Cyrillic letters to impersonate read_file." |
| 1:50 to 2:15 | **Policy & exports** tab: Claude Code permissions, Download lockfile | "Toolproof gives you the fix, not just a warning: a per-tool policy, ready-made Claude Code permissions, a gateway policy, and a lockfile." |
| 2:15 to 2:35 | Run the DevOps sample, open **Tool policy** | "Not every server is malicious. This DevOps server is honest but powerful, so it gets a D: reads are allowed, restarts and deletes ask first." |
| 2:35 to 2:50 | Terminal: `claude mcp add --transport http toolproof .../api/mcp`, then ask Claude Code to scan a server | "Toolproof is also an MCP server, so your agent can vet a tool before it adds one." |
| 2:50 to 3:05 | Terminal: CLI with `--fail-under B --lock` showing exit code | "And the CLI fails a CI build when a server drops below your grade or quietly changes." |
| 3:05 to 3:15 | Back to landing, logo | "Toolproof: know what your AI agent is plugging into." |

## Recording checklist

- Clear the browser's recent scans first (the **Clear** link on the scan page).
- Run the poisoned sample once before recording, so the first live run is warm.
- Keep the video under 5 minutes; lablab recommends that.
