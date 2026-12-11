// Pinning: a lockfile records a hash of every tool, prompt and resource
// definition. Scanning again with the lockfile shows anything that changed,
// which catches "rug pulls" where a server swaps a harmless description for a
// malicious one after people approved it.

import { createHash } from "node:crypto";
import type { DriftResult, Finding, LockEntry, Lockfile, ServerSnapshot, TargetKind } from "../types";

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const keys = Object.keys(value as Record<string, unknown>)
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
}

export function hashDefinition(value: unknown): string {
  return "sha256:" + createHash("sha256").update(canonical(value)).digest("hex");
}

export function buildLockfile(snapshot: ServerSnapshot): Lockfile {
  const entries: LockEntry[] = [
    ...snapshot.tools.map((t) => ({ kind: "tool" as TargetKind, name: t.name, hash: hashDefinition(t) })),
    ...snapshot.prompts.map((p) => ({ kind: "prompt" as TargetKind, name: p.name, hash: hashDefinition(p) })),
    ...snapshot.resources.map((r) => ({ kind: "resource" as TargetKind, name: r.name ?? r.uri, hash: hashDefinition(r) })),
  ].sort((a, b) => (a.kind + a.name).localeCompare(b.kind + b.name));
  if (snapshot.instructions) {
    entries.push({ kind: "server", name: "instructions", hash: hashDefinition(snapshot.instructions) });
  }
  return {
    toolproof: 1,
    server: snapshot.serverInfo.name,
    version: snapshot.serverInfo.version,
    createdAt: new Date().toISOString(),
    entries,
  };
}

export function parseLockfile(input: unknown): Lockfile {
  const obj = typeof input === "string" ? JSON.parse(input) : input;
  if (!obj || typeof obj !== "object" || (obj as Lockfile).toolproof !== 1 || !Array.isArray((obj as Lockfile).entries)) {
    throw new Error("That file is not a Toolproof lockfile (expected { \"toolproof\": 1, \"entries\": [...] }).");
  }
  const lf = obj as Lockfile;
  for (const e of lf.entries) {
    if (typeof e?.name !== "string" || typeof e?.hash !== "string" || typeof e?.kind !== "string") {
      throw new Error("The lockfile has an entry without a kind, name or hash.");
    }
  }
  return lf;
}

export function compareLockfiles(pinned: Lockfile, current: Lockfile): { drift: DriftResult; findings: Finding[] } {
  const key = (e: LockEntry) => `${e.kind}:${e.name}`;
  const before = new Map(pinned.entries.map((e) => [key(e), e]));
  const after = new Map(current.entries.map((e) => [key(e), e]));
  const drift: DriftResult = { added: [], removed: [], changed: [], unchanged: 0 };
  const findings: Finding[] = [];

  for (const [k, e] of after) {
    const old = before.get(k);
    if (!old) {
      drift.added.push(k);
      findings.push({
        id: `DR-002:${e.kind}:${e.name}`,
        ruleId: "DR-002",
        severity: "medium",
        category: "drift",
        target: { kind: e.kind, name: e.name },
        title: `New ${e.kind} since you pinned this server`,
        detail: `"${e.name}" was not in the lockfile from ${pinned.createdAt.slice(0, 10)}.`,
        recommendation: "Review it before approving, then save a fresh lockfile.",
        source: "rules",
      });
    } else if (old.hash !== e.hash) {
      drift.changed.push(k);
      findings.push({
        id: `DR-001:${e.kind}:${e.name}`,
        ruleId: "DR-001",
        severity: "high",
        category: "drift",
        target: { kind: e.kind, name: e.name },
        title: `Definition changed since you pinned it`,
        detail: `"${e.name}" no longer matches the lockfile from ${pinned.createdAt.slice(0, 10)}. Servers that change tool text after approval are how rug-pull attacks work.`,
        evidence: `${old.hash.slice(0, 19)}… → ${e.hash.slice(0, 19)}…`,
        recommendation: "Read the new definition. Only re-pin once you are satisfied the change is legitimate.",
        source: "rules",
      });
    } else {
      drift.unchanged++;
    }
  }
  for (const k of before.keys()) if (!after.has(k)) drift.removed.push(k);
  return { drift, findings };
}
