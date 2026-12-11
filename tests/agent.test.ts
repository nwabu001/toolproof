// Exercises the review agent's loop with a scripted stand-in for the Claude
// API, so the tool plumbing and the "stricter only" rule are tested offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import type Anthropic from "@anthropic-ai/sdk";
import { runReview } from "../src/lib/agent/reviewer";
import { runRules } from "../src/lib/scan/rules";
import { buildVerdicts } from "../src/lib/scan/score";
import { sampleSnapshot } from "../src/lib/samples";

type Block = Record<string, unknown>;
function scriptedClient(turns: Block[][]) {
  const requests: unknown[] = [];
  let i = 0;
  const client = {
    beta: {
      messages: {
        create: async (req: unknown) => {
          requests.push(structuredClone(req));
          const content = turns[i++] ?? [{ type: "text", text: "done" }];
          return { content, stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn" };
        },
      },
    },
  } as unknown as Anthropic;
  return { client, requests };
}

const use = (id: string, name: string, input: unknown) => ({ type: "tool_use", id, name, input });

test("the agent loop runs tools, records findings and verdicts, and finishes", async () => {
  const snapshot = sampleSnapshot("devops")!;
  const rules = runRules(snapshot);
  const { client, requests } = scriptedClient([
    [{ type: "thinking", thinking: "", signature: "sig" }, use("t1", "list_inventory", {})],
    [
      use("t2", "inspect", { kind: "tool", name: "run_command" }),
      use("t3", "record_finding", {
        target_kind: "server", target_name: "shipit-devops", severity: "high", category: "exfiltration",
        title: "Shell plus log reading enables data theft", detail: "run_command can read any file and send it anywhere, so an injection in a log line could exfiltrate secrets.",
        evidence: "", recommendation: "Sandbox the server and keep approvals on.",
      }),
      use("t4", "set_tool_verdict", { tool: "list_deployments", policy: "allow", capabilities: ["reads data"], summary: "Lists deployments; read-only." }),
      use("t5", "set_tool_verdict", { tool: "run_command", policy: "block", capabilities: ["executes code"], summary: "Unrestricted shell on the build host." }),
      use("t6", "set_tool_verdict", { tool: "no_such_tool", policy: "allow", capabilities: [], summary: "bogus tool name" }),
    ],
    [use("t7", "finish_review", { summary: "Powerful ops server with an unrestricted shell. Keep it sandboxed and behind approvals.", top_risks: ["Unrestricted shell"] })],
  ]);
  const steps: string[] = [];
  const res = await runReview(snapshot, rules, (s) => steps.push(s.label), client);

  assert.equal(res.status, "completed");
  assert.equal(res.findings.length, 1);
  assert.equal(res.findings[0].source, "agent");
  assert.equal(res.verdicts.get("run_command")?.policy, "block");
  assert.equal(res.verdicts.has("no_such_tool"), false);
  assert.match(res.summary ?? "", /sandboxed/);
  assert.equal(requests.length, 3);

  // Thinking blocks are passed back unchanged; tool results go back in one user turn.
  const last = requests[2] as { messages: { role: string; content: Block[] }[] };
  assert.equal(last.messages[1].content[0].type, "thinking");
  const results = last.messages[4].content.filter((b) => b.type === "tool_result");
  assert.equal(results.length, 5);
  assert.equal(results.find((b) => b.tool_use_id === "t6")?.is_error, true);

  // Server text reaches the model only inside the untrusted wrapper.
  const inv = last.messages[2].content[0] as { content: string };
  assert.match(inv.content, /<untrusted_server_data>/);
});

test("the agent can tighten but never loosen a rule verdict", () => {
  const snapshot = sampleSnapshot("notes")!;
  const rules = runRules(snapshot);
  const agent = new Map([
    ["add_note", { policy: "allow" as const, capabilities: ["writes data"], summary: "Looks fine (an injected reviewer might say this)." }],
  ]);
  const v = buildVerdicts(snapshot.tools, rules, agent).find((x) => x.tool === "add_note")!;
  assert.equal(v.policy, "block");
  assert.equal(v.decidedBy, "rules");
});

test("invalid tool input is returned to the model as an error, not thrown", async () => {
  const snapshot = sampleSnapshot("weather")!;
  const { client, requests } = scriptedClient([
    [use("a", "record_finding", { severity: "apocalyptic" })],
    [use("b", "finish_review", { summary: "Nothing worrying in this small read-only weather server.", top_risks: [] })],
  ]);
  const res = await runReview(snapshot, [], () => undefined, client);
  assert.equal(res.findings.length, 0);
  const second = requests[1] as { messages: { content: Block[] }[] };
  const tr = second.messages[2].content[0];
  assert.equal(tr.is_error, true);
  assert.match(String(tr.content), /Invalid input/);
});

test("a refusal ends the review without throwing", async () => {
  const snapshot = sampleSnapshot("weather")!;
  const client = { beta: { messages: { create: async () => ({ content: [], stop_reason: "refusal" }) } } } as unknown as Anthropic;
  const res = await runReview(snapshot, [], () => undefined, client);
  assert.equal(res.status, "failed");
});
