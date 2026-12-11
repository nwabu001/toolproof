// POST /api/scan: runs a scan and streams progress as newline-delimited JSON.

import { ScanRequest, snapshotFor } from "@/lib/scan/input";
import { runScan } from "@/lib/scan/pipeline";
import { clientKey, rateLimit } from "@/lib/ratelimit";
import type { ScanEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

export async function POST(req: Request) {
  let parsed: ScanRequest;
  try {
    const body = await req.json();
    const result = ScanRequest.safeParse(body);
    if (!result.success) {
      return json(400, { error: result.error.issues.map((i) => `${i.path.join(".") || "request"}: ${i.message}`).join("; ") });
    }
    parsed = result.data;
  } catch {
    return json(400, { error: "Send a JSON body." });
  }

  const who = clientKey(req);
  const scans = rateLimit(`scan:${who}`, 12, 60_000);
  if (!scans.ok) return json(429, { error: `Too many scans. Try again in ${scans.retryAfter}s.` }, { "retry-after": String(scans.retryAfter) });
  let deepReview = parsed.deepReview;
  let throttledNote = false;
  if (deepReview && parsed.mode !== "sample") {
    const ai = rateLimit(`ai:${who}`, 6, 10 * 60_000);
    if (!ai.ok) {
      deepReview = false;
      throttledNote = true;
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ScanEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        send({ type: "status", stage: "connect", message: parsed.mode === "url" ? `Connecting to ${new URL(parsed.url).host}` : "Loading the server definition" });
        const snapshot = await snapshotFor(parsed);
        send({ type: "status", stage: "inventory", message: `Read ${snapshot.tools.length} tools from ${snapshot.serverInfo.name}` });
        if (throttledNote) send({ type: "status", stage: "agent", message: "AI review limit reached for now; running the deterministic checks only" });
        await runScan(snapshot, { deepReview, lockfile: parsed.lockfile, onEvent: send });
      } catch (e) {
        send({ type: "error", message: (e as Error).message || "The scan failed." });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
