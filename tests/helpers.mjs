// Shared helpers for the e2e test suite (playwright-core + headless Chromium).
//
// Browser resolution is environment-agnostic: an explicit PW_CHROMIUM_PATH wins,
// then well-known install locations (cloud dev container, Linux CI, Windows,
// macOS), then playwright-core's own registry. No downloads are performed here.

import fs from "node:fs";
import { chromium } from "playwright-core";

const CHROMIUM_CANDIDATES = [
  process.env.PW_CHROMIUM_PATH,
  "/opt/pw-browsers/chromium", // Claude Code cloud container
  "/usr/bin/google-chrome", // GitHub Actions ubuntu runner
  "/usr/bin/chromium-browser",
  "/usr/bin/chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

export function resolveChromium() {
  for (const p of CHROMIUM_CANDIDATES) {
    if (p && fs.existsSync(p)) return p;
  }
  try {
    return chromium.executablePath(); // playwright-managed browser, if installed
  } catch {
    throw new Error(
      "Chromium が見つかりません。PW_CHROMIUM_PATH 環境変数で Chrome/Chromium の実行ファイルを指定してください。",
    );
  }
}

// SwiftShader flags let WebGL run headless without a GPU.
export async function launchBrowser() {
  return chromium.launch({
    executablePath: resolveChromium(),
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
  });
}

export const BASE_URL = process.env.BASE_URL ?? "http://localhost:4174/builder_sprite_lab/";
export const SAVE_KEY = "shoku_wo_tsugumono_save_v1"; // src/game/save.js と一致させる

// Boots the game to the title screen with a clean localStorage.
export async function openGame(page, { collectErrors } = {}) {
  if (collectErrors) {
    page.on("console", (m) => m.type() === "error" && collectErrors.push(m.text()));
    page.on("pageerror", (e) => collectErrors.push(e.message));
  }
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.waitForTimeout(2000);
}

// Starts a new game and skips the intro cutscene.
export async function newGame(page) {
  await page.click(".btn-new");
  await page.waitForTimeout(400);
  await dlg(page);
}

// Advances dialogue with Enter while the dialogue window is open.
export async function dlg(page, max = 30) {
  for (let i = 0; i < max; i += 1) {
    const open = await page.evaluate(() => window.__game.ui.dialogue.open);
    if (!open) break;
    await page.keyboard.press("Enter");
    await page.waitForTimeout(110);
  }
}

export const stage = (page) => page.evaluate(() => window.__game.quests.stage);

export function expect(cond, message) {
  if (!cond) throw new Error(`ASSERT FAILED: ${message}`);
  console.log(`  ok - ${message}`);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
