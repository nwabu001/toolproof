// Packages the OpenNext build (.open-next) as a Cloudflare Pages project in dist-pages/.
// Static files go to dist-pages/public; the bundled server becomes an advanced-mode _worker.js.
//   npm run cf:build   (opennextjs-cloudflare build + wrangler bundle + this script)
//   npm run cf:deploy
import { cpSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = "dist-pages";
const pub = join(out, "public");
rmSync(out, { recursive: true, force: true });
mkdirSync(pub, { recursive: true });

cpSync(".open-next/assets", pub, { recursive: true });
cpSync(".wrangler-bundle/worker.js", join(pub, "_worker.js"));

// Static files skip the worker; everything else (pages, API routes) runs through it.
const exclude = ["/_next/static/*"];
for (const name of readdirSync(".open-next/assets")) {
  if (name === "_next") continue;
  exclude.push(statSync(join(".open-next/assets", name)).isDirectory() ? `/${name}/*` : `/${name}`);
}
writeFileSync(join(pub, "_routes.json"), JSON.stringify({ version: 1, include: ["/*"], exclude }, null, 2));

writeFileSync(
  join(out, "wrangler.jsonc"),
  JSON.stringify(
    {
      name: "toolproof",
      pages_build_output_dir: "./public",
      compatibility_date: "2026-12-01",
      compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"],
    },
    null,
    2,
  ),
);
console.log(`Cloudflare Pages output ready in ${out}/ (exclude: ${exclude.join(", ")})`);
