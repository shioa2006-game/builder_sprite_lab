// 設計図まわりの回帰テスト。
// - ゴースト直接クリックのオートスナップ（実マウス経路）
// - 材料不足時は設置されない
// - 障害物セルの赤フラグ
// - ハンマー選択中は破壊優先（オートスナップ無効）
// - 全マス充填で設計図が完成扱いになる

import { launchBrowser, openGame, newGame, expect } from "../helpers.mjs";

const errors = [];
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await openGame(page, { collectErrors: errors });
  await newGame(page);

  // ストーリーに依存せず、平地に小屋の設計図を直接起動する。
  const setup = await page.evaluate(() => {
    const g = window.__game;
    const P = { x: 20, z: 20 };
    const baseY = g.world.terrainSurfaceY(P.x + 2, P.z + 2);
    const bp = g.blueprints.activate("hut", P, baseY);
    g.inventory.add("wall", 40);
    g.inventory.add("plank", 20);
    g.inventory.add("door", 3);
    g.inventory.add("bed", 4);
    g.inventory.add("hammer_wood", 1);
    const wall = bp.cells
      .filter((c) => c.block === 10 && g.world.get(c.x, c.y, c.z) === 0 && c.y === baseY)
      .sort((a, b) => a.y - b.y)[0];
    g.player.pos.set(wall.x + 1.6, baseY + 0.1, wall.z + 0.5);
    return { wall: { x: wall.x, y: wall.y, z: wall.z }, baseY };
  });
  await page.waitForTimeout(800); // カメラが追従するのを待つ

  // ゴースト中心をスクリーン座標へ投影してマウスを合わせる。
  const sp = await page.evaluate((w) => {
    const g = window.__game;
    const v = new (Object.getPrototypeOf(g.player.pos).constructor)(w.x + 0.5, w.y + 0.5, w.z + 0.5);
    v.project(g.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }, setup.wall);
  await page.mouse.move(sp.x, sp.y);
  await page.waitForTimeout(200);

  // --- ブロック所持: オートスナップがゴーストを狙う -----------------------------
  const caseBlock = await page.evaluate(() => {
    const g = window.__game;
    g.inventory.selected = g.inventory.slots.findIndex((s) => s && s.id === "wall");
    g.updateAim();
    return g.aimGhost ? { x: g.aimGhost.x, y: g.aimGhost.y, z: g.aimGhost.z } : null;
  });
  expect(caseBlock !== null, `ブロック所持中はaimGhostがゴーストを指す (${JSON.stringify(caseBlock)})`);

  // --- ハンマー所持: 破壊優先でオートスナップ無効 --------------------------------
  const caseTool = await page.evaluate(() => {
    const g = window.__game;
    g.inventory.selected = g.inventory.slots.findIndex((s) => s && s.id === "hammer_wood");
    g.updateAim();
    return g.aimGhost;
  });
  expect(caseTool === null, "ハンマー所持中はaimGhostがnull（破壊優先）");

  // --- 実マウスクリックでオートスナップ設置 --------------------------------------
  // カメラ角度によってはカーソル前方の別ゴーストが最寄りになるため、期待セルは
  // ゲームが実際に照準しているセル(aimGhost)から取る。
  const before = await page.evaluate(() => {
    const g = window.__game;
    g.inventory.selected = g.inventory.slots.findIndex((s) => s && s.id === "wall");
    g.updateAim();
    const c = g.aimGhost;
    const mats = ["wall", "plank", "door", "bed"].reduce((n, id) => n + g.inventory.count(id), 0);
    return { target: { x: c.x, y: c.y, z: c.z, block: c.block }, mats };
  });
  await page.mouse.click(sp.x, sp.y);
  await page.waitForTimeout(250);
  const after = await page.evaluate(
    (t) => ({
      block: window.__game.world.get(t.x, t.y, t.z),
      mats: ["wall", "plank", "door", "bed"].reduce((n, id) => n + window.__game.inventory.count(id), 0),
    }),
    before.target,
  );
  expect(after.block === before.target.block, `クリックで必要ブロックが設置される (0 -> ${after.block}, 要求${before.target.block})`);
  expect(after.mats === before.mats - 1, `材料が1消費される (${before.mats} -> ${after.mats})`);

  // --- 材料不足: 設置されない ------------------------------------------------------
  const noMat = await page.evaluate(() => {
    const g = window.__game;
    const bp = g.blueprints.active;
    const door = bp.cells.find((c) => c.block === 16 && g.world.get(c.x, c.y, c.z) === 0);
    g.inventory.remove("door", g.inventory.count("door"));
    g.fillGhostCell(door);
    return g.world.get(door.x, door.y, door.z);
  });
  expect(noMat === 0, "扉の材料が無いと設置されない");

  // --- 障害物: 赤フラグ -------------------------------------------------------------
  const obstacle = await page.evaluate(() => {
    const g = window.__game;
    const bp = g.blueprints.active;
    const wall = bp.cells.find((c) => c.block === 10 && g.world.get(c.x, c.y, c.z) === 0);
    g.world.set(wall.x, wall.y, wall.z, 3); // B.STONE を障害物として置く
    g.blueprints.refresh();
    const cell = bp.cells.find((c) => c.x === wall.x && c.y === wall.y && c.z === wall.z);
    const res = { obstacle: cell.obstacle, color: cell.ghost.material.color.getHexString() };
    g.world.set(wall.x, wall.y, wall.z, 0); // 片付け
    return res;
  });
  expect(obstacle.obstacle === true, "誤ブロックのセルはobstacle=true");
  expect(obstacle.color === "ff5a4a", `障害物ゴーストは赤 (#${obstacle.color})`);

  // --- 全マス充填で完成 --------------------------------------------------------------
  const done = await page.evaluate(() => {
    const g = window.__game;
    const bp = g.blueprints.active;
    g.inventory.add("door", 3);
    for (const c of [...bp.cells]) {
      if (g.blueprints.active && g.world.get(c.x, c.y, c.z) !== c.block) g.fillGhostCell(c);
    }
    return { completed: g.blueprints.completed.has("hut"), active: !!g.blueprints.active };
  });
  expect(done.completed && !done.active, "全マス充填で設計図が完成扱いになる");

  expect(errors.length === 0, `コンソールエラーゼロ (${JSON.stringify(errors.slice(0, 5))})`);
  console.log("blueprint.test: PASS");
} finally {
  await browser.close();
}
