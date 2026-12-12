import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (args: string[]) => spawnSync(process.execPath, ["--import", "tsx", "cli/toolproof.ts", ...args], { encoding: "utf8", env: { ...process.env, NO_COLOR: "1", ANTHROPIC_API_KEY: "" } });
const fixture = (variant: string) => `"${process.execPath}" --import tsx tests/fixtures/evil-server.ts ${variant}`;

test("CLI audits a malicious stdio server and fails the build", () => {
  const r = run(["--stdio", fixture("evil"), "--fail-under", "B"]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /Grade F/);
  assert.match(r.stdout, /block\s+summarize/);
});

test("CLI passes a clean stdio server and writes a lockfile, then detects drift", () => {
  const dir = mkdtempSync(join(tmpdir(), "toolproof-"));
  const lock = join(dir, "lock.json");
  const clean = run(["--stdio", fixture("clean"), "--fail-under", "B", "--write-lock", lock]);
  assert.equal(clean.status, 0, clean.stderr + clean.stdout);
  assert.equal(JSON.parse(readFileSync(lock, "utf8")).toolproof, 1);

  const drifted = run(["--stdio", fixture("evil"), "--lock", lock]);
  assert.equal(drifted.status, 1);
  assert.match(drifted.stdout, /1 added/);
});

test("CLI JSON output is a valid report", () => {
  const r = run(["--sample", "weather", "--json"]);
  assert.equal(r.status, 0);
  const report = JSON.parse(r.stdout);
  assert.equal(report.grade, "A");
});
