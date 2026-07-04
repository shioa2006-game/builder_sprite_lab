// e2e テストランナー。
// 1. dist/ を vite preview で配信（npm run test:e2e が事前に build する）
// 2. tests/e2e/*.test.mjs を順番に子プロセスで実行
// 3. 失敗が1つでもあれば非0で終了
//
// 使い方:  npm run test:e2e
// ブラウザ解決は tests/helpers.mjs 参照（PW_CHROMIUM_PATH で明示指定可能）。

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.TEST_PORT ?? 4174);
const BASE_URL = `http://localhost:${PORT}/builder_sprite_lab/`;
const TEST_TIMEOUT_MS = 240_000;

if (!fs.existsSync(path.join(ROOT, "dist", "index.html"))) {
  console.error("dist/ がありません。先に `npm run build` を実行してください（npm run test:e2e は自動で行います）。");
  process.exit(1);
}

// --- preview server ------------------------------------------------------------
const vite = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
const server = spawn(process.execPath, [vite, "preview", "--port", String(PORT), "--strictPort"], {
  cwd: ROOT,
  stdio: "ignore",
});
const killServer = () => {
  if (!server.killed) server.kill();
};
process.on("exit", killServer);

async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(BASE_URL);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`preview サーバーが起動しません (${BASE_URL})`);
}

// --- run test files sequentially --------------------------------------------------
function runTest(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [file], {
      cwd: ROOT,
      stdio: "inherit",
      env: { ...process.env, BASE_URL },
    });
    const timer = setTimeout(() => {
      console.error(`  timeout (${TEST_TIMEOUT_MS / 1000}s) - ${path.basename(file)}`);
      child.kill();
    }, TEST_TIMEOUT_MS);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}

try {
  await waitForServer();
  const dir = path.join(ROOT, "tests", "e2e");
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".test.mjs"))
    .sort()
    .map((f) => path.join(dir, f));

  const results = [];
  for (const file of files) {
    console.log(`\n=== ${path.basename(file)} ===`);
    const started = Date.now();
    const ok = await runTest(file);
    results.push({ name: path.basename(file), ok, sec: ((Date.now() - started) / 1000).toFixed(1) });
  }

  console.log("\n--- 結果 ---");
  for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}  (${r.sec}s)`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? `\n全 ${results.length} 件 PASS` : `\n${failed} 件 FAIL`);
  process.exitCode = failed === 0 ? 0 : 1;
} finally {
  killServer();
}
