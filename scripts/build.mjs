// Assemble the static site in _site/: the page, its modules and the shared src/ modules.
import { cp, mkdir, readdir, rm } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const out = new URL("_site/", root);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const f of await readdir(new URL("web/", root))) await cp(new URL(`web/${f}`, root), new URL(f, out), { recursive: true });
for (const f of (await readdir(new URL("src/", root))).filter((f) => f.endsWith(".js"))) await cp(new URL(`src/${f}`, root), new URL(f, out));
console.log("built _site/");
