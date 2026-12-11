// Toolproof as an MCP server (Streamable HTTP, stateless). Any agent can add
// this endpoint and vet another MCP server before it connects to it.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { snapshotFor } from "@/lib/scan/input";
import { runScan } from "@/lib/scan/pipeline";
import { RULES } from "@/lib/scan/rules";
import { GRADE_COPY } from "@/lib/scan/score";
import { clientKey, rateLimit } from "@/lib/ratelimit";
import type { ScanReport } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function compact(report: ScanReport) {
  return {
    server: report.snapshot.serverInfo,
    grade: report.grade,
    score: report.score,
    verdict: GRADE_COPY[report.grade].label,
    advice: GRADE_COPY[report.grade].advice,
    summary: report.summary,
    topRisks: report.topRisks,
    counts: report.counts,
    toolPolicy: Object.fromEntries(report.verdicts.map((v) => [v.tool, v.policy])),
    findings: report.findings.slice(0, 25).map((f) => ({
      rule: f.ruleId,
      severity: f.severity,
      target: `${f.target.kind}:${f.target.name}`,
      title: f.title,
      fix: f.recommendation,
    })),
    aiReview: report.aiReview.status,
    lockfile: report.lockfile,
  };
}

function result(report: ScanReport) {
  const data = compact(report);
  const header = `${data.server.name}: grade ${data.grade} (${data.score}/100), ${data.verdict}. ${data.advice}`;
  return { content: [{ type: "text" as const, text: `${header}\n\n${JSON.stringify(data, null, 2)}` }] };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

function buildServer(who: string) {
  const server = new McpServer(
    { name: "toolproof", version: "1.0.0" },
    {
      instructions:
        "Toolproof audits other MCP servers for tool poisoning, prompt injection, data exfiltration and dangerous capabilities. Call scan_mcp_server before connecting to an unfamiliar server and follow the per-tool policy it returns.",
    },
  );

  server.registerTool(
    "scan_mcp_server",
    {
      title: "Scan an MCP server",
      description:
        "Connects to a public remote MCP server (Streamable HTTP or SSE), lists its tools, prompts and resources without calling any of them, and returns a trust grade, findings and an allow/ask/block policy for each tool.",
      inputSchema: {
        url: z.string().url().max(2048).describe("The server's https:// MCP endpoint"),
        deep_review: z.boolean().optional().describe("Add Claude's AI review on top of the deterministic checks (default true)"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
    },
    async ({ url, deep_review }) => {
      const limit = rateLimit(`mcp:${who}`, 10, 60_000);
      if (!limit.ok) return fail(`Rate limit reached. Try again in ${limit.retryAfter}s.`);
      try {
        const snapshot = await snapshotFor({ mode: "url", url, deepReview: deep_review ?? true });
        return result(await runScan(snapshot, { deepReview: deep_review ?? true }));
      } catch (e) {
        return fail((e as Error).message);
      }
    },
  );

  server.registerTool(
    "scan_tool_manifest",
    {
      title: "Scan a tool manifest",
      description:
        "Audits MCP tool definitions supplied as JSON (the result of tools/list, or an array of tools). Use it for local or private servers that cannot be reached over the internet.",
      inputSchema: {
        manifest: z.string().min(2).max(1_500_000).describe("JSON text of the tools/list result or an array of tool definitions"),
        deep_review: z.boolean().optional().describe("Add Claude's AI review (default true)"),
      },
      annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
    },
    async ({ manifest, deep_review }) => {
      const limit = rateLimit(`mcp:${who}`, 10, 60_000);
      if (!limit.ok) return fail(`Rate limit reached. Try again in ${limit.retryAfter}s.`);
      try {
        const snapshot = await snapshotFor({ mode: "manifest", manifest, deepReview: deep_review ?? true });
        return result(await runScan(snapshot, { deepReview: deep_review ?? true }));
      } catch (e) {
        return fail((e as Error).message);
      }
    },
  );

  server.registerTool(
    "list_checks",
    {
      title: "List Toolproof checks",
      description: "Lists every deterministic check Toolproof runs, with its id, category, default severity and what it looks for.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false, idempotentHint: true },
    },
    async () => ({ content: [{ type: "text" as const, text: JSON.stringify(RULES, null, 2) }] }),
  );

  return server;
}

async function handle(req: Request): Promise<Response> {
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = buildServer(clientKey(req));
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // Stateless: one server per request.
    void server.close().catch(() => undefined);
  }
}

export async function POST(req: Request) {
  return handle(req);
}

export async function GET() {
  return new Response(JSON.stringify({ error: "This MCP endpoint is stateless. Send JSON-RPC requests with POST." }), {
    status: 405,
    headers: { "content-type": "application/json", allow: "POST" },
  });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
