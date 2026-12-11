// Validates scan requests (shared by the web API and Toolproof's MCP server)
// and turns them into a server snapshot.

import { z } from "zod";
import type { ServerSnapshot } from "../types";
import { snapshotFromManifest, snapshotRemoteServer } from "../mcp/connect";
import { sampleSnapshot } from "../samples";

export const ScanRequest = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("url"),
    url: z.string().url().max(2048),
    authorization: z.string().max(4096).optional(),
    deepReview: z.boolean().default(true),
    lockfile: z.unknown().optional(),
  }),
  z.object({
    mode: z.literal("manifest"),
    manifest: z.string().min(2).max(1_500_000),
    deepReview: z.boolean().default(true),
    lockfile: z.unknown().optional(),
  }),
  z.object({
    mode: z.literal("sample"),
    sampleId: z.string().max(40),
    deepReview: z.boolean().default(true),
    lockfile: z.unknown().optional(),
  }),
]);
export type ScanRequest = z.infer<typeof ScanRequest>;

export async function snapshotFor(req: ScanRequest): Promise<ServerSnapshot> {
  switch (req.mode) {
    case "url": {
      const headers: Record<string, string> = {};
      if (req.authorization?.trim()) {
        const v = req.authorization.trim();
        headers.Authorization = /^(bearer|basic|token)\s/i.test(v) ? v : `Bearer ${v}`;
      }
      return snapshotRemoteServer({ url: req.url, headers });
    }
    case "manifest":
      return snapshotFromManifest(req.manifest);
    case "sample": {
      const snap = sampleSnapshot(req.sampleId);
      if (!snap) throw new Error(`Unknown sample "${req.sampleId}".`);
      return snap;
    }
  }
}
