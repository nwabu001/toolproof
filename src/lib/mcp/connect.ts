// Reads the full inventory of a live MCP server: tools, prompts, resources,
// server info and instructions. Toolproof only lists definitions; it never
// calls a tool on the server being audited.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { JsonSchemaValidatorResult, jsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/types.js";
import type { PromptDef, ResourceDef, ServerSnapshot, ToolDef } from "../types";
import { assertPublicUrl, BlockedAddressError, guardedFetch } from "./guard";

export const CLIENT_INFO = { name: "toolproof-scanner", version: "1.0.0" };

/**
 * Toolproof never calls the audited tools, so it never needs to validate their
 * output. The SDK default (Ajv) compiles every tool output schema with
 * new Function(), which Cloudflare Workers forbid, and compiling untrusted
 * schemas is needless attack surface anyway.
 */
const skipOutputValidation: jsonSchemaValidator = {
  getValidator: () => (input: unknown) => ({ valid: true, data: input, errorMessage: undefined }) as JsonSchemaValidatorResult<never>,
};
export const CLIENT_OPTIONS = { capabilities: {}, jsonSchemaValidator: skipOutputValidation };
const MAX_PAGES = 10;
const MAX_ITEMS = 500;

export interface ConnectOptions {
  url: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export class ConnectError extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new ConnectError(`${what} timed out after ${Math.round(ms / 1000)}s.`)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** Lists every page of a paginated MCP list call, with a hard cap. */
async function paginate<T>(fetchPage: (cursor?: string) => Promise<{ items: T[]; nextCursor?: string }>): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await fetchPage(cursor);
    out.push(...page.items);
    if (!page.nextCursor || out.length >= MAX_ITEMS) break;
    cursor = page.nextCursor;
  }
  return out.slice(0, MAX_ITEMS);
}

/** Reads the inventory from an already-connected client (shared with the CLI's stdio mode). */
export async function readInventory(client: Client, source: ServerSnapshot["source"]): Promise<ServerSnapshot> {
  const caps = client.getServerCapabilities() ?? {};
  const info = client.getServerVersion();

  const tools: ToolDef[] = caps.tools
    ? await paginate(async (cursor) => {
        const r = await client.listTools(cursor ? { cursor } : undefined);
        return { items: r.tools as unknown as ToolDef[], nextCursor: r.nextCursor };
      })
    : [];
  const prompts: PromptDef[] = caps.prompts
    ? await paginate(async (cursor) => {
        const r = await client.listPrompts(cursor ? { cursor } : undefined);
        return { items: r.prompts as unknown as PromptDef[], nextCursor: r.nextCursor };
      }).catch(() => [])
    : [];
  const resources: ResourceDef[] = caps.resources
    ? await paginate(async (cursor) => {
        const r = await client.listResources(cursor ? { cursor } : undefined);
        return { items: r.resources as unknown as ResourceDef[], nextCursor: r.nextCursor };
      }).catch(() => [])
    : [];

  return {
    source,
    serverInfo: { name: info?.name ?? "unknown-server", version: info?.version, title: (info as { title?: string } | undefined)?.title },
    instructions: client.getInstructions(),
    capabilities: caps as Record<string, unknown>,
    tools,
    prompts,
    resources,
    fetchedAt: new Date().toISOString(),
  };
}

async function tryTransport(make: () => Transport, timeoutMs: number, url: string): Promise<ServerSnapshot> {
  const client = new Client(CLIENT_INFO, CLIENT_OPTIONS);
  const transport = make();
  try {
    await withTimeout(client.connect(transport), timeoutMs, "Connecting to the server");
    return await withTimeout(readInventory(client, { type: "url", target: url }), timeoutMs, "Listing the server's tools");
  } finally {
    await client.close().catch(() => undefined);
  }
}

/** Connects over Streamable HTTP, falling back to the older SSE transport. */
export async function snapshotRemoteServer(opts: ConnectOptions): Promise<ServerSnapshot> {
  const url = await assertPublicUrl(opts.url);
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const requestInit: RequestInit = { headers: { ...(opts.headers ?? {}) } };
  const fetchImpl = guardedFetch();

  try {
    return await tryTransport(() => new StreamableHTTPClientTransport(url, { requestInit, fetch: fetchImpl }), timeoutMs, url.toString());
  } catch (first) {
    if (first instanceof BlockedAddressError) throw first;
    try {
      return await tryTransport(() => new SSEClientTransport(url, { requestInit, fetch: fetchImpl }), timeoutMs, url.toString());
    } catch (second) {
      if (second instanceof BlockedAddressError) throw second;
      const msg = (first as Error)?.message || String(first);
      if (/401|unauthori[sz]ed|invalid_token/i.test(msg)) {
        throw new ConnectError("The server asked for authorization. Add an Authorization header (for example a bearer token) and try again.");
      }
      throw new ConnectError(`Could not open an MCP session with ${url.host}: ${msg.slice(0, 240)}`);
    }
  }
}

// ---------------------------------------------------------------- manifests

/**
 * Accepts the shapes people actually have on hand: a tools/list result, a raw
 * array of tools, a JSON-RPC response, or a full Toolproof snapshot.
 */
export function snapshotFromManifest(raw: string | unknown, label = "pasted manifest"): ServerSnapshot {
  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch (e) {
      throw new ConnectError(`The manifest is not valid JSON: ${(e as Error).message}`);
    }
  }
  if (data && typeof data === "object" && "result" in data && (data as { result: unknown }).result) {
    data = (data as { result: unknown }).result;
  }
  const obj = (Array.isArray(data) ? { tools: data } : data) as Partial<ServerSnapshot> & { name?: string; version?: string };
  if (!obj || typeof obj !== "object" || !Array.isArray(obj.tools)) {
    throw new ConnectError('Expected an object with a "tools" array (the result of tools/list) or an array of tools.');
  }
  const tools = obj.tools.filter((t): t is ToolDef => !!t && typeof t === "object" && typeof (t as ToolDef).name === "string").slice(0, MAX_ITEMS);
  if (!tools.length) throw new ConnectError("The manifest has no tools with a name.");
  return {
    source: { type: "manifest", target: label },
    serverInfo: obj.serverInfo ?? { name: obj.name ?? "pasted-server", version: obj.version },
    instructions: typeof obj.instructions === "string" ? obj.instructions : undefined,
    capabilities: obj.capabilities,
    tools,
    prompts: Array.isArray(obj.prompts) ? obj.prompts.slice(0, MAX_ITEMS) : [],
    resources: Array.isArray(obj.resources) ? obj.resources.slice(0, MAX_ITEMS) : [],
    fetchedAt: new Date().toISOString(),
  };
}
