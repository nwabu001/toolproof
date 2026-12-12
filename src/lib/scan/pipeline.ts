// The scan pipeline: inventory -> rules -> (optional) AI review -> report.
// Used by the web API, Toolproof's own MCP server and the CLI.

import { randomUUID } from "node:crypto";
import type { AgentStep, Finding, ScanEvent, ScanReport, ServerSnapshot } from "../types";
import { SEVERITY_ORDER } from "../types";
import { RULES, runRules } from "./rules";
import { buildLockfile, compareLockfiles, parseLockfile } from "./lockfile";
import { buildVerdicts, computeScore, countBySeverity, gradeFor } from "./score";
import { aiReviewAvailable, runReview, type ReviewResult } from "../agent/reviewer";

export interface PipelineOptions {
  deepReview: boolean;
  lockfile?: unknown;
  onEvent?: (e: ScanEvent) => void;
}

function fallbackSummary(snapshot: ServerSnapshot, findings: Finding[], grade: ScanReport["grade"]): string {
  const counts = countBySeverity(findings);
  const serious = counts.critical + counts.high;
  const name = snapshot.serverInfo.name;
  if (!findings.length) return `${name} passed every check. Its ${snapshot.tools.length} tools are clearly described and nothing in them tries to steer the model.`;
  const worst = [...findings].sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))[0];
  return `${serious ? `${serious} serious issue${serious === 1 ? "" : "s"} found across ${name}. The most important is "${worst.title}" on ${worst.target.kind} ${worst.target.name}.` : `No serious issues in ${name}, but ${findings.length === 1 ? "1 item deserves" : `${findings.length} items deserve`} a look.`}`;
}

export async function runScan(snapshot: ServerSnapshot, opts: PipelineOptions): Promise<ScanReport> {
  const started = Date.now();
  const emit = opts.onEvent ?? (() => undefined);

  emit({ type: "inventory", server: snapshot.serverInfo.name, tools: snapshot.tools.length, prompts: snapshot.prompts.length, resources: snapshot.resources.length });

  emit({ type: "status", stage: "rules", message: `Running ${RULES.length} deterministic checks on every definition` });
  let findings = runRules(snapshot);
  const lockfile = buildLockfile(snapshot);
  let drift: ScanReport["drift"];
  if (opts.lockfile) {
    const pinned = parseLockfile(opts.lockfile);
    const cmp = compareLockfiles(pinned, lockfile);
    drift = cmp.drift;
    findings = findings.concat(cmp.findings);
  }
  const c = countBySeverity(findings);
  emit({ type: "rules", findings: findings.length, critical: c.critical, high: c.high });

  const steps: AgentStep[] = [];
  let review: ReviewResult | null = null;
  let aiReview: ScanReport["aiReview"] = { status: "skipped", steps, note: "AI review was turned off for this scan." };

  if (opts.deepReview && snapshot.tools.length) {
    if (!aiReviewAvailable()) {
      aiReview = { status: "skipped", steps, note: "No ANTHROPIC_API_KEY is set on this deployment, so only the deterministic checks ran." };
      emit({ type: "status", stage: "agent", message: "AI review unavailable on this deployment; continuing with rules only" });
    } else {
      emit({ type: "status", stage: "agent", message: "Claude is reviewing the server" });
      try {
        review = await runReview(snapshot, findings, (s) => {
          steps.push(s);
          emit({ type: "agent", step: s });
        });
        aiReview = { status: review.status, model: review.model, note: review.note, steps };
        // The agent adds findings; it never removes rule findings.
        const existing = new Set(findings.map((f) => `${f.target.kind}:${f.target.name}:${f.title.toLowerCase()}`));
        findings = findings.concat(review.findings.filter((f) => !existing.has(`${f.target.kind}:${f.target.name}:${f.title.toLowerCase()}`)));
      } catch (e) {
        const msg = (e as Error).message ?? String(e);
        aiReview = { status: "failed", steps, note: `The AI review could not finish (${msg.slice(0, 160)}). The deterministic results below are complete.` };
        emit({ type: "status", stage: "agent", message: "AI review failed; showing deterministic results" });
      }
    }
  }

  emit({ type: "status", stage: "report", message: "Scoring and writing the report" });
  findings.sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity));
  const score = computeScore(findings);
  const grade = gradeFor(score);
  const verdicts = buildVerdicts(snapshot.tools, findings, review?.verdicts ?? new Map());

  const { tools, prompts, resources, ...meta } = snapshot;
  const report: ScanReport = {
    id: randomUUID(),
    version: 1,
    createdAt: new Date().toISOString(),
    snapshot: { ...meta, toolCount: tools.length, promptCount: prompts.length, resourceCount: resources.length },
    tools,
    prompts,
    resources,
    findings,
    verdicts,
    score,
    grade,
    counts: countBySeverity(findings),
    summary: review?.summary ?? fallbackSummary(snapshot, findings, grade),
    topRisks: review?.topRisks?.length
      ? review.topRisks
      : findings.filter((f) => f.severity === "critical" || f.severity === "high").slice(0, 5).map((f) => `${f.title} (${f.target.kind} ${f.target.name})`),
    aiReview,
    lockfile,
    drift,
    durationMs: Date.now() - started,
  };
  emit({ type: "report", report });
  return report;
}
