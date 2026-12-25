import { readdirSync, rmSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const testDir = join(root, "src", "__tests__");
const outDir = join(root, ".test-dist");

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const entries = readdirSync(testDir)
  .filter((f) => f.endsWith(".test.ts"))
  .map((f) => join(testDir, f));

await build({
  entryPoints: entries,
  outdir: outDir,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: "inline",
});

const builtFiles = readdirSync(outDir)
  .filter((f) => f.endsWith(".js"))
  .map((f) => join(outDir, f));

const res = spawnSync(process.execPath, ["--test", ...builtFiles], {
  stdio: "inherit",
});

rmSync(outDir, { recursive: true, force: true });
process.exit(res.status ?? 1);
