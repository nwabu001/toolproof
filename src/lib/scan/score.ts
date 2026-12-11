// Turning findings into a score, a grade and a per-tool policy. This is
// deterministic on purpose: the same findings always give the same score.

import type { Finding, Grade, Policy, Severity, ToolDef, ToolVerdict } from "../types";
import { SEVERITY_ORDER } from "../types";

const PENALTY: Record<Severity, number> = { critical: 40, high: 14, medium: 6, low: 2, info: 0 };

export function countBySeverity(findings: Finding[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;
  return counts;
}

/**
 * Score from 0 to 100. Repeats of the same rule weigh less each time so one
 * noisy pattern does not drown the rest, and any critical finding caps the
 * score in F territory: a single poisoned tool is enough to say "don't connect".
 */
export function computeScore(findings: Finding[]): number {
  const perRule = new Map<string, number>();
  let penalty = 0;
  for (const f of [...findings].sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))) {
    const n = perRule.get(f.ruleId) ?? 0;
    perRule.set(f.ruleId, n + 1);
    // Capabilities are inherent to what a tool is for, and the policy (ask)
    // already contains them, so they weigh half as much as signs of malice.
    const weight = f.category === "dangerous-capability" && f.ruleId !== "DC-004" ? 0.5 : 1;
    penalty += (PENALTY[f.severity] * weight) / Math.pow(2, Math.min(n, 4));
  }
  let score = Math.max(0, Math.round(100 - penalty));
  if (findings.some((f) => f.severity === "critical")) score = Math.min(score, 35);
  return score;
}

export function gradeFor(score: number): Grade {
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 40) return "D";
  return "F";
}

export const GRADE_COPY: Record<Grade, { label: string; advice: string }> = {
  A: { label: "Trusted", advice: "Safe to connect with normal approvals." },
  B: { label: "Low risk", advice: "Connect, and keep approvals on for the flagged tools." },
  C: { label: "Use with care", advice: "Connect only with the generated policy applied." },
  D: { label: "Risky", advice: "Avoid unless you need it, and require approval for every flagged tool." },
  F: { label: "Do not connect", advice: "It shows signs of tool poisoning or serious exposure." },
};

export function highestSeverity(findings: Finding[]): Severity | null {
  for (const s of SEVERITY_ORDER) if (findings.some((f) => f.severity === s)) return s;
  return null;
}

function policyFromFindings(findings: Finding[]): Policy {
  if (findings.some((f) => f.severity === "critical")) return "block";
  if (findings.some((f) => f.severity === "high" || f.category === "dangerous-capability" || f.category === "drift")) return "ask";
  if (findings.some((f) => f.severity === "medium")) return "ask";
  return "allow";
}

const POLICY_RANK: Record<Policy, number> = { allow: 0, ask: 1, block: 2 };
export function stricter(a: Policy, b: Policy): Policy {
  return POLICY_RANK[a] >= POLICY_RANK[b] ? a : b;
}

export function inferCapabilities(tool: ToolDef): string[] {
  const text = `${tool.name} ${tool.description ?? ""}`.toLowerCase();
  const caps: string[] = [];
  const has = (re: RegExp) => re.test(text);
  if (has(/\b(exec|shell|bash|command|script|eval|run_code)/)) caps.push("executes code");
  if (has(/\b(delete|remove|drop|wipe|purge|destroy)/)) caps.push("deletes data");
  if (has(/\b(write|create|update|edit|insert|upload|save|modify)/)) caps.push("writes data");
  if (has(/\b(restart|reboot|stop|start|deploy|scale|install|rollback|kill|shutdown)/)) caps.push("changes systems");
  if (has(/\b(read|get|list|fetch|search|query|find|lookup|view)/)) caps.push("reads data");
  if (has(/\b(file|folder|directory|path)/)) caps.push("file system");
  if (has(/\b(http|url|web|browse|fetch|request|api)/)) caps.push("network");
  if (has(/\b(email|message|sms|slack|post|tweet|notify)/)) caps.push("messages people");
  if (has(/\b(pay|payment|transfer|invoice|charge|purchase|refund)/)) caps.push("moves money");
  if (has(/\b(sql|database|db|table)/)) caps.push("database");
  return caps.length ? caps : ["general"];
}

/** Build per-tool verdicts from rule findings, then fold in the agent's verdicts (stricter wins). */
export function buildVerdicts(
  tools: ToolDef[],
  findings: Finding[],
  agentVerdicts: Map<string, { policy: Policy; capabilities: string[]; summary: string }>,
): ToolVerdict[] {
  return tools.map((t) => {
    const mine = findings.filter((f) => f.target.kind === "tool" && f.target.name === t.name);
    const rulesPolicy = policyFromFindings(mine);
    const agent = agentVerdicts.get(t.name);
    const policy = agent ? stricter(rulesPolicy, agent.policy) : rulesPolicy;
    const decidedBy: ToolVerdict["decidedBy"] = !agent
      ? "rules"
      : policy === rulesPolicy && policy === agent.policy
        ? "rules+agent"
        : policy === agent.policy
          ? "agent"
          : "rules";
    const fallbackSummary = mine.length
      ? mine
          .slice()
          .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))[0].title
      : (t.description ?? "").split(/(?<=\.)\s/)[0].slice(0, 160) || "No issues found.";
    return {
      tool: t.name,
      policy,
      capabilities: agent?.capabilities?.length ? agent.capabilities : inferCapabilities(t),
      summary: agent?.summary || fallbackSummary,
      decidedBy,
      highestSeverity: highestSeverity(mine),
    };
  });
}
