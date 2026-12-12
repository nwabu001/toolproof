#!/usr/bin/env node
// Toolproof CLI: audit local (stdio) or remote MCP servers from a terminal or CI.
//
//   npm run scan -- --stdio "npx -y some-mcp-server" --fail-under B
//   npm run scan -- --url https://example.com/mcp --deep
//   npm run scan -- --manifest tools.json --json

import { parseArgs } from "node:util";
import { readFileSync, writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CLIENT_INFO, CLIENT_OPTIONS, readInventory, snapshotFromManifest, snapshotRemoteServer } from "../src/lib/mcp/connect";
import { runScan } from "../src/lib/scan/pipeline";
import { sampleSnapshot } from "../src/lib/samples";
import { markdownReport } from "../src/lib/exports";
import { GRADE_COPY } from "../src/lib/scan/score";
import type { Grade, ScanReport, ServerSnapshot, Severity } from "../src/lib/types";

const HELP = `Toolproof: audit an MCP server before your agent connects to it.

Sources (pick one):
  --stdio "<command>"     Start a local stdio server and audit it
  --url <url>             Audit a remote server (Streamable HTTP or SSE)
  --manifest <file.json>  Audit a saved tools/list result
  --sample <id>           Audit a built-in sample (weather | notes | devops)

Options:
  --header "Name: value"  Extra HTTP header for --url (repeatable)
  --deep                  Add the Claude review (needs ANTHROPIC_API_KEY)
  --lock <file>           Compare against a pinned lockfile (drift fails the run)
  --write-lock <file>     Save a lockfile for this server
  --fail-under <grade>    Exit 1 if the grade is below A, B, C or D
  --json                  Print the full JSON report
  --markdown <file>       Write a Markdown report
  -h, --help              Show this help
`;

const COLOR = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code: string, s: string) => (COLOR ? `\x1b[${code}m${s}\x1b[0m` : s);
const SEV_COLOR: Record<Severity, string> = { critical: "1;31", high: "31", medium: "33", low: "36", info: "90" };
const GRADE_ORDER: Grade[] = ["F", "D", "C", "B", "A"];

/** Splits a command line, honouring single and double quotes. */
function splitCommand(cmd: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote: string | null = null;
  for (const ch of cmd) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (/\s/.test(ch)) {
      if (cur) out.push(cur), (cur = "");
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

async function stdioSnapshot(command: string): Promise<ServerSnapshot> {
  const [cmd, ...args] = splitCommand(command);
  if (!cmd) throw new Error("--stdio needs a command.");
  const transport = new StdioClientTransport({ command: cmd, args, stderr: "ignore" });
  const client = new Client(CLIENT_INFO, CLIENT_OPTIONS);
  try {
    await client.connect(transport);
    return await readInventory(client, { type: "stdio", target: command });
  } finally {
    await client.close().catch(() => undefined);
  }
}

function printReport(r: ScanReport) {
  const g = GRADE_COPY[r.grade];
  const gradeColor = r.grade === "A" || r.grade === "B" ? "1;32" : r.grade === "C" ? "1;33" : "1;31";
  console.log("");
  console.log(`${c("1", r.snapshot.serverInfo.name)}${r.snapshot.serverInfo.version ? c("90", ` v${r.snapshot.serverInfo.version}`) : ""}`);
  console.log(`${c(gradeColor, `Grade ${r.grade}`)} ${c("90", `(${r.score}/100)`)}  ${g.label}. ${g.advice}`);
  console.log(c("90", `${r.snapshot.toolCount} tools · ${r.snapshot.promptCount} prompts · ${r.snapshot.resourceCount} resources · AI review ${r.aiReview.status}`));
  console.log("");
  console.log(r.summary);
  if (r.findings.length) {
    console.log("");
    for (const f of r.findings) {
      console.log(`  ${c(SEV_COLOR[f.severity], f.severity.toUpperCase().padEnd(8))} ${c("90", f.ruleId.padEnd(7))} ${f.title} ${c("90", `[${f.target.kind} ${f.target.name}]`)}`);
    }
  }
  if (r.verdicts.length) {
    console.log("");
    console.log(c("1", "Tool policy"));
    for (const v of r.verdicts) {
      const pc = v.policy === "allow" ? "32" : v.policy === "ask" ? "33" : "31";
      console.log(`  ${c(pc, v.policy.padEnd(6))} ${v.tool}`);
    }
  }
  if (r.drift) {
    console.log("");
    console.log(`Drift vs lockfile: ${r.drift.changed.length} changed, ${r.drift.added.length} added, ${r.drift.removed.length} removed, ${r.drift.unchanged} unchanged.`);
  }
  console.log("");
}

async function main() {
  const { values } = parseArgs({
    options: {
      stdio: { type: "string" },
      url: { type: "string" },
      manifest: { type: "string" },
      sample: { type: "string" },
      header: { type: "string", multiple: true },
      deep: { type: "boolean", default: false },
      lock: { type: "string" },
      "write-lock": { type: "string" },
      "fail-under": { type: "string" },
      json: { type: "boolean", default: false },
      markdown: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help || (!values.stdio && !values.url && !values.manifest && !values.sample)) {
    console.log(HELP);
    process.exit(values.help ? 0 : 2);
  }
  // The CLI runs on the user's own machine, so local and private servers are fair game.
  process.env.TOOLPROOF_ALLOW_PRIVATE_NETWORKS ??= "true";

  let snapshot: ServerSnapshot;
  if (values.stdio) snapshot = await stdioSnapshot(values.stdio);
  else if (values.url) {
    const headers: Record<string, string> = {};
    for (const h of values.header ?? []) {
      const i = h.indexOf(":");
      if (i > 0) headers[h.slice(0, i).trim()] = h.slice(i + 1).trim();
    }
    snapshot = await snapshotRemoteServer({ url: values.url, headers });
  } else if (values.manifest) snapshot = snapshotFromManifest(readFileSync(values.manifest, "utf8"), values.manifest);
  else {
    const s = sampleSnapshot(values.sample!);
    if (!s) throw new Error(`Unknown sample "${values.sample}".`);
    snapshot = s;
  }

  const lockfile = values.lock ? JSON.parse(readFileSync(values.lock, "utf8")) : undefined;
  const report = await runScan(snapshot, {
    deepReview: values.deep,
    lockfile,
    onEvent: (e) => {
      if (!values.json && e.type === "agent") process.stderr.write(c("90", `  · ${e.step.label}\n`));
    },
  });

  if (values.json) console.log(JSON.stringify(report, null, 2));
  else printReport(report);
  if (values.markdown) writeFileSync(values.markdown, markdownReport(report));
  if (values["write-lock"]) {
    writeFileSync(values["write-lock"], JSON.stringify(report.lockfile, null, 2) + "\n");
    if (!values.json) console.log(c("90", `Lockfile written to ${values["write-lock"]}`));
  }

  let exit = 0;
  const failUnder = values["fail-under"]?.toUpperCase() as Grade | undefined;
  if (failUnder) {
    if (!GRADE_ORDER.includes(failUnder)) throw new Error("--fail-under takes A, B, C or D.");
    if (GRADE_ORDER.indexOf(report.grade) < GRADE_ORDER.indexOf(failUnder)) {
      if (!values.json) console.error(c("31", `Failing: grade ${report.grade} is below ${failUnder}.`));
      exit = 1;
    }
  }
  if (report.drift && (report.drift.changed.length || report.drift.added.length)) {
    if (!values.json) console.error(c("31", "Failing: the server changed since it was pinned."));
    exit = 1;
  }
  process.exit(exit);
}

main().catch((e) => {
  console.error(c("31", `toolproof: ${(e as Error).message}`));
  process.exit(2);
});
