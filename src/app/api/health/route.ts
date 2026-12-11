import { aiReviewAvailable, DEFAULT_MODEL } from "@/lib/agent/reviewer";
import { RULES } from "@/lib/scan/rules";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({
    ok: true,
    service: "toolproof",
    version: "1.0.0",
    aiReview: aiReviewAvailable(),
    model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
    rules: RULES.length,
  });
}
