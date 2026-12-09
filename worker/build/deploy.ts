import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { build, resolveDataDir, WORKER_DIR } from "./build.js";

const wrangler = (args: string[], capture = false): string =>
  execFileSync("pnpm", ["exec", "wrangler", ...args], {
    cwd: WORKER_DIR,
    shell: true,
    stdio: capture ? ["inherit", "pipe", "inherit"] : "inherit",
    encoding: "utf8",
  }) ?? "";

const configOnly = process.argv.includes("--config-only");
// Deploying overwrites the live manifest: never fall back silently to the sample ../data.
// Default source is the git-ignored ../localdata/data; --data / MEWROUTE_DATA override it.
const args = process.argv.slice(2);
const localData = path.resolve(WORKER_DIR, "../localdata/data");
let dataDir = "";
if (args.includes("--sample")) {
  dataDir = path.resolve(WORKER_DIR, "../data");
} else if (args.includes("--data") || process.env.MEWROUTE_DATA) {
  dataDir = resolveDataDir(args);
} else if (existsSync(localData)) {
  dataDir = localData;
} else {
  console.error("no data dir: create ../localdata/data, set MEWROUTE_DATA / --data <path>, or pass --sample");
  process.exit(1);
}
console.log(`deploying data from ${dataDir}`);
const m = await build(dataDir, WORKER_DIR);
const putManifest = () =>
  wrangler(["kv", "key", "put", "manifest", "--path=.mewroute/manifest.json", "--binding=MANIFEST", "--remote"]);

if (configOnly) {
  let remote = "";
  try {
    remote = wrangler(["kv", "key", "get", "assets-hash", "--binding=MANIFEST", "--remote", "--text"], true).trim();
  } catch {
    /* missing key: treated as mismatch */
  }
  if (remote !== m.assetsHash) {
    console.error("files changed since last deploy; run pnpm run deploy");
    process.exit(1);
  }
  putManifest();
} else {
  // Assets first: a new manifest must never reference files that are not live yet.
  wrangler(["deploy"]);
  putManifest();
  wrangler(["kv", "key", "put", "assets-hash", m.assetsHash, "--binding=MANIFEST", "--remote"]);
}
