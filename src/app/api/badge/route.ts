// GET /api/badge?grade=A&score=97 : an SVG badge for READMEs.

const COLORS: Record<string, string> = { A: "#10b981", B: "#22c55e", C: "#eab308", D: "#f97316", F: "#ef4444" };

export function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const grade = (searchParams.get("grade") ?? "").toUpperCase();
  const g = /^[ABCDF]$/.test(grade) ? grade : "?";
  const scoreRaw = Number(searchParams.get("score"));
  const score = Number.isFinite(scoreRaw) ? Math.max(0, Math.min(100, Math.round(scoreRaw))) : null;
  const right = score === null ? g : `${g} · ${score}`;
  const leftW = 84;
  const rightW = 14 + right.length * 7;
  const w = leftW + rightW;
  const color = COLORS[g] ?? "#64748b";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="Toolproof: ${right}">
<title>Toolproof: ${right}</title>
<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-opacity=".12"/></linearGradient>
<clipPath id="r"><rect width="${w}" height="20" rx="4" fill="#fff"/></clipPath>
<g clip-path="url(#r)"><rect width="${leftW}" height="20" fill="#0b1220"/><rect x="${leftW}" width="${rightW}" height="20" fill="${color}"/><rect width="${w}" height="20" fill="url(#s)"/></g>
<g transform="translate(6 3)"><path d="M7 0.6 L13 2.8 V7.4 C13 10.9 10.5 13.3 7 14.4 C3.5 13.3 1 10.9 1 7.4 V2.8 Z" fill="none" stroke="#5eead4" stroke-width="1.4"/><path d="M4.4 7.3 L6.3 9.2 L9.8 5.4" fill="none" stroke="#5eead4" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="${(leftW + 18) / 2}" y="14">toolproof</text><text x="${leftW + rightW / 2}" y="14" font-weight="bold">${right}</text></g>
</svg>`;
  return new Response(svg, { headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
