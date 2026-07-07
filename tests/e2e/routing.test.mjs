// 住民の橋ルーティング（Villager.routeViaBridge）の回帰テスト。
// 北の島⇔南の村をまたぐ移動は海峡を泳がず必ず橋（x30-31, z57-72）を経由し、
// 海峡の水中に落ちた住民も橋のたもとへ退避して自力で上陸できることを検証する。
// （直進すると第3章の桟橋・船の船体に水中で引っかかって出られなくなる不具合の再発防止）

import { launchBrowser, openGame, newGame, expect } from "../helpers.mjs";

const errors = [];
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  await openGame(page, { collectErrors: errors });
  await newGame(page);

  const r = await page.evaluate(() => {
    const g = window.__game;
    const v = g.spawnVillager("pino", 20, 44); // 北の島・拠点の西（橋の軸線から外れた位置）
    const out = {};
    // 北→南（食堂 z80 へ）: まず自分側（北）のたもとへ向かう。
    out.crossFromNorth = v.routeViaBridge({ x: 38.5, z: 80.5 });
    // 橋の軸線上（x31付近）にいる場合: 対岸（南）のたもとへ直進。
    v.pos.set(31.2, 5, 44);
    out.onAxis = v.routeViaBridge({ x: 38.5, z: 80.5 });
    // 海峡の水中（船のそば x36,z60）から北の家へ: 北のたもとへ退避。
    v.pos.set(36, 3.5, 60);
    out.rescueToNorth = v.routeViaBridge({ x: 32, z: 44 });
    // 橋の上を渡っている途中: 行き先（南）のたもとへ。
    v.pos.set(31.0, 5, 64);
    out.onDeck = v.routeViaBridge({ x: 38.5, z: 80.5 });
    // 同じ島の中の移動: 目的地そのまま（差し替えない）。
    v.pos.set(30, 5, 50);
    out.sameSide = v.routeViaBridge({ x: 25, z: 40 });
    // 海峡内が目的地（クラーケン防衛の船 z59）: 直進（差し替えない）。
    v.pos.set(33, 5, 54);
    out.inStraitTarget = v.routeViaBridge({ x: 39, z: 59 });
    return out;
  });

  const BX = 31; // 橋の桁の中央
  const near = (a, b, tol = 0.01) => Math.abs(a - b) < tol;
  expect(near(r.crossFromNorth.x, BX) && r.crossFromNorth.z < 57, `北→南は北のたもとへ (${JSON.stringify(r.crossFromNorth)})`);
  expect(near(r.onAxis.x, BX) && r.onAxis.z > 72, `橋の軸線上なら南のたもとへ直進 (${JSON.stringify(r.onAxis)})`);
  expect(near(r.rescueToNorth.x, BX) && r.rescueToNorth.z < 57, `海峡の水中から北のたもとへ退避 (${JSON.stringify(r.rescueToNorth)})`);
  expect(near(r.onDeck.x, BX) && r.onDeck.z > 72, `橋の上では行き先側のたもとへ (${JSON.stringify(r.onDeck)})`);
  expect(r.sameSide.x === 25 && r.sameSide.z === 40, `同じ島は直進 (${JSON.stringify(r.sameSide)})`);
  expect(r.inStraitTarget.x === 39 && r.inStraitTarget.z === 59, `海峡内が目的地なら直進（防衛戦の船） (${JSON.stringify(r.inStraitTarget)})`);

  // --- 徘徊先の水没マス回避: 波打ち際が home でも海の中を徘徊先に選ばない ----------
  const wander = await page.evaluate(() => {
    const g = window.__game;
    const v = g.spawnVillager("gonta", 34, 54); // 漂着の浜＝波打ち際（第3章の介抱シーンの持ち場）
    v.home.set(34.5, 5, 54.5);
    let land = 0, water = 0, none = 0;
    for (let i = 0; i < 300; i += 1) {
      const t = v.pickWanderTarget(g.world);
      if (!t) { none += 1; continue; }
      if (g.world.terrainSurfaceY(t.x, t.z) > 3) land += 1; else water += 1;
    }
    return { land, water, none };
  });
  expect(wander.water === 0, `徘徊先に水没マスを選ばない (300回中 water=${wander.water})`);
  expect(wander.land > 0, `陸側の徘徊先は選べる (land=${wander.land})`);

  expect(errors.length === 0, `コンソールエラーゼロ (${JSON.stringify(errors.slice(0, 5))})`);
  console.log("routing.test: PASS");
} finally {
  await browser.close();
}
