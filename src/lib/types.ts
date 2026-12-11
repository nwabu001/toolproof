// Shared types for Toolproof. Everything the scanner, the agent and the UI
// exchange is described here so the three stay in step.

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];

export type Category =
  | "tool-poisoning"
  | "prompt-injection"
  | "exfiltration"
  | "obfuscation"
  | "dangerous-capability"
  | "shadowing"
  | "secrets"
  | "schema"
  | "transport"
  | "drift"
  | "hygiene";

export const CATEGORY_LABELS: Record<Category, string> = {
  "tool-poisoning": "Tool poisoning",
  "prompt-injection": "Prompt injection",
  exfiltration: "Data exfiltration",
  obfuscation: "Hidden content",
  "dangerous-capability": "Dangerous capability",
  shadowing: "Tool shadowing",
  secrets: "Credential handling",
  schema: "Input schema",
  transport: "Transport security",
  drift: "Definition drift",
  hygiene: "Hygiene",
};

export type TargetKind = "tool" | "prompt" | "resource" | "server";

export interface Target {
  kind: TargetKind;
  name: string;
}

export interface Finding {
  id: string;
  ruleId: string;
  severity: Severity;
  category: Category;
  target: Target;
  title: string;
  detail: string;
  evidence?: string;
  recommendation: string;
  source: "rules" | "agent";
}

export interface ToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface ToolDef {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: JsonSchema;
  outputSchema?: JsonSchema;
  annotations?: ToolAnnotations;
}

export interface PromptDef {
  name: string;
  title?: string;
  description?: string;
  arguments?: { name: string; description?: string; required?: boolean }[];
}

export interface ResourceDef {
  uri: string;
  name?: string;
  title?: string;
  description?: string;
  mimeType?: string;
}

// A deliberately loose JSON Schema shape: servers send all sorts of things.
export interface JsonSchema {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  description?: string;
  enum?: unknown[];
  pattern?: string;
  maxLength?: number;
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  format?: string;
  [key: string]: unknown;
}

export type SourceType = "url" | "manifest" | "sample" | "stdio";

export interface ServerSnapshot {
  source: { type: SourceType; target: string };
  serverInfo: { name: string; version?: string; title?: string };
  protocolVersion?: string;
  instructions?: string;
  capabilities?: Record<string, unknown>;
  tools: ToolDef[];
  prompts: PromptDef[];
  resources: ResourceDef[];
  fetchedAt: string;
}

export type Policy = "allow" | "ask" | "block";

export interface ToolVerdict {
  tool: string;
  policy: Policy;
  capabilities: string[];
  summary: string;
  /** Where the final policy came from. */
  decidedBy: "rules" | "agent" | "rules+agent";
  highestSeverity: Severity | null;
}

export interface LockEntry {
  kind: TargetKind;
  name: string;
  hash: string;
}

export interface Lockfile {
  toolproof: 1;
  server: string;
  version?: string;
  createdAt: string;
  entries: LockEntry[];
}

export interface DriftResult {
  added: string[];
  removed: string[];
  changed: string[];
  unchanged: number;
}

export interface AgentStep {
  kind: "thought" | "tool";
  label: string;
  detail?: string;
  at: string;
}

export interface ScanReport {
  id: string;
  version: 1;
  createdAt: string;
  snapshot: Omit<ServerSnapshot, "tools" | "prompts" | "resources"> & {
    toolCount: number;
    promptCount: number;
    resourceCount: number;
  };
  tools: ToolDef[];
  prompts: PromptDef[];
  resources: ResourceDef[];
  findings: Finding[];
  verdicts: ToolVerdict[];
  score: number;
  grade: Grade;
  counts: Record<Severity, number>;
  summary: string;
  topRisks: string[];
  aiReview: { status: "completed" | "skipped" | "failed"; model?: string; note?: string; steps: AgentStep[] };
  lockfile: Lockfile;
  drift?: DriftResult;
  durationMs: number;
}

export type Grade = "A" | "B" | "C" | "D" | "F";

/** Events streamed from /api/scan to the browser as NDJSON. */
export type ScanEvent =
  | { type: "status"; stage: "connect" | "inventory" | "rules" | "agent" | "report"; message: string }
  | { type: "inventory"; server: string; tools: number; prompts: number; resources: number }
  | { type: "rules"; findings: number; critical: number; high: number }
  | { type: "agent"; step: AgentStep }
  | { type: "report"; report: ScanReport }
  | { type: "error"; message: string };
