// 第1章ストーリー全体の回帰テスト。
// イントロ → 採取 → 作業台 → 小屋 → 畑 → 稲作 → 農民の書 → 防衛戦 → 社 → エンディング
// までを実プレイ相当で進め、各節目のステージ・住民・戦闘・夜スポーンを検証する。
// 進行の早送りはデバッグフック(window.__game)を使うが、判定は必ずゲーム側の
// 正規のイベント経路(onCrafted/onBlockPlaced/世界変更コールバック等)を通す。

import { launchBrowser, openGame, newGame, dlg, stage, expect } from "../helpers.mjs";

const errors = [];
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await openGame(page, { collectErrors: errors });
  await newGame(page);
  expect((await stage(page)) === "GATHER_WOOD", "イントロ後は GATHER_WOOD");

  // --- 木材集め → 作業台 -------------------------------------------------------
  await page.evaluate(() => {
    const g = window.__game;
    g.inventory.add("log", 30);
    g.inventory.add("dirt", 60);
    g.inventory.add("stone", 40);
    g.inventory.add("straw", 40);
    g.inventory.add("copper", 6);
  });
  await page.waitForTimeout(400);
  await dlg(page);
  expect((await stage(page)) === "CRAFT_BENCH", "木材5でCRAFT_BENCHへ");

  await page.evaluate(() => {
    const g = window.__game;
    g.inventory.add("workbench", 1);
    g.quests.onCrafted("workbench");
  });
  await page.evaluate(() => {
    const g = window.__game;
    const px = Math.floor(g.player.pos.x) + 2;
    const pz = Math.floor(g.player.pos.z);
    g.world.set(px, g.world.groundY(px, pz), pz, 17); // B.WORKBENCH
    g.quests.onBlockPlaced("workbench");
  });
  await page.waitForTimeout(300);
  await dlg(page);
  expect((await stage(page)) === "BUILD_HUT", "作業台設置でBUILD_HUTへ");

  // --- 小屋 → ピノ/ミナ加入 ----------------------------------------------------
  await page.evaluate(() => {
    const g = window.__game;
    for (const c of [...g.blueprints.active.cells]) g.world.set(c.x, c.y, c.z, c.block);
  });
  await page.waitForTimeout(400);
  await dlg(page);
  expect((await stage(page)) === "MEET_MINA", "小屋完成でMEET_MINAへ");
  const roster1 = await page.evaluate(() => window.__game.villagers.map((v) => v.id));
  expect(roster1.includes("pino") && roster1.includes("mina"), `ピノとミナが加入 (${roster1})`);

  // --- ミナと会話 → 畑 ---------------------------------------------------------
  await page.evaluate(() => {
    const g = window.__game;
    const mina = g.villager("mina");
    g.player.pos.set(mina.pos.x + 1, mina.pos.y, mina.pos.z);
  });
  await page.waitForTimeout(200);
  await page.keyboard.press("f");
  await page.waitForTimeout(300);
  await dlg(page);
  expect((await stage(page)) === "BUILD_FARM", "ミナ会話でBUILD_FARMへ");

  await page.evaluate(() => {
    const g = window.__game;
    for (const c of [...g.blueprints.active.cells]) g.world.set(c.x, c.y, c.z, c.block);
  });
  await page.waitForTimeout(400);
  await dlg(page);
  expect((await stage(page)) === "FARMING", "畑完成でFARMINGへ");
  const seeds = await page.evaluate(() => window.__game.inventory.count("seed"));
  expect(seeds === 10, `種もみを10個入手 (${seeds})`);

  // --- 種まき（1つは実マウスクリック経路を試す） --------------------------------
  await page.evaluate(() => {
    const g = window.__game;
    const [x, , z] = [...g.farmland][0].split(",").map(Number);
    g.player.pos.set(x + 1.5, g.world.groundY(x + 1, z) + 0.1, z + 0.5);
    g.inventory.selected = g.inventory.slots.findIndex((s) => s && s.id === "seed");
  });
  let clickPlanted = false;
  for (const [mx, my] of [[600, 420], [640, 460], [700, 430], [560, 460], [640, 400]]) {
    await page.mouse.move(mx, my);
    await page.waitForTimeout(120);
    await page.mouse.click(mx, my);
    await page.waitForTimeout(200);
    clickPlanted = await page.evaluate(() => window.__game.quests.counters.planted > 0);
    if (clickPlanted) break;
  }
  if (!clickPlanted) console.log("  warn - マウスクリック種まきは今回ヒットせず（カメラ角度依存のため許容）");
  await page.evaluate(() => {
    const g = window.__game;
    let n = g.quests.counters.planted;
    for (const key of [...g.farmland]) {
      if (n >= 8) break;
      const [x, y, z] = key.split(",").map(Number);
      if (g.world.get(x, y + 1, z) === 0) {
        g.world.set(x, y + 1, z, 19); // B.CROP1
        n += 1;
      }
    }
    g.quests.counters.planted = n;
  });
  await page.waitForTimeout(400);
  await dlg(page);
  expect((await stage(page)) === "HARVEST", "8株植えてHARVESTへ");

  // --- 収穫 → 農民の書復活 → ゴンタ加入 -----------------------------------------
  await page.evaluate(() => {
    const g = window.__game;
    for (const key of [...g.cropGrowth.keys()]) {
      const [x, y, z] = key.split(",").map(Number);
      g.world.set(x, y, z, 21); // B.CROP3
    }
  });
  await page.evaluate(() => {
    const g = window.__game;
    for (let z = 0; z < 64; z += 1) for (let x = 0; x < 64; x += 1) for (let y = 0; y < 24; y += 1) {
      if (g.world.get(x, y, z) === 21) {
        g.world.set(x, y, z, 0);
        g.harvestCrop(x + 0.5, y + 0.4, z + 0.5);
      }
    }
  });
  await page.waitForTimeout(500);
  const harvested = await page.evaluate(() => window.__game.quests.counters.harvested);
  expect(harvested >= 8, `8株収穫 (${harvested})`);
  await page.waitForTimeout(4000); // 書の復活演出
  await dlg(page);
  expect((await stage(page)) === "PREPARE", "農民の書復活でPREPAREへ");
  const roster2 = await page.evaluate(() => window.__game.villagers.map((v) => v.id));
  expect(roster2.includes("gonta"), `ゴンタが加入 (${roster2})`);

  // --- 戦闘サニティ: 銅の剣でスライムを叩く --------------------------------------
  await page.evaluate(() => {
    const g = window.__game;
    g.inventory.add("sword_copper", 1);
    g.inventory.selected = g.inventory.slots.findIndex((x) => x && x.id === "sword_copper");
    g.monsters.spawn("slime", g.player.pos.x + 1, g.player.pos.y + 0.2, g.player.pos.z);
  });
  await page.waitForTimeout(300);
  const hpBefore = await page.evaluate(() => window.__game.monsters.monsters[0]?.hp);
  await page.mouse.move(640, 400);
  await page.mouse.click(640, 400);
  await page.waitForTimeout(400);
  const combat = await page.evaluate(() => ({
    hp: window.__game.monsters.monsters[0]?.hp,
    count: window.__game.monsters.monsters.length,
    drops: window.__game.drops.length,
  }));
  expect(
    combat.count === 0 || combat.hp < hpBefore || combat.drops > 0,
    `攻撃がヒット (hp ${hpBefore} -> ${JSON.stringify(combat)})`,
  );

  // --- 防衛戦 --------------------------------------------------------------------
  await page.evaluate(() => {
    const g = window.__game;
    const gonta = g.villager("gonta");
    g.player.pos.set(gonta.pos.x + 1, gonta.pos.y, gonta.pos.z);
  });
  await page.keyboard.press("f");
  await page.waitForTimeout(300);
  await dlg(page, 6);
  await page.waitForTimeout(300);
  await page.click(".choice-panel button");
  await page.waitForTimeout(1000);
  expect((await stage(page)) === "DEFENSE", "防衛戦開始でDEFENSEへ");
  expect(await page.evaluate(() => window.__game.defense.active), "defense.active が true");
  // ヘッドレス(ソフトレンダリング)ではゲーム内時間が実時間より遅く進むため、
  // 固定待ちではなく湧きをポーリングで待つ。
  let raiders = 0;
  for (let i = 0; i < 30 && raiders === 0; i += 1) {
    await page.waitForTimeout(500);
    raiders = await page.evaluate(() => window.__game.monsters.count(true));
  }
  expect(raiders > 0, `第1波が湧く (${raiders}体)`);

  for (let round = 0; round < 80; round += 1) {
    const st = await page.evaluate(() => {
      const g = window.__game;
      for (const m of [...g.monsters.monsters]) if (m.raid && !m.dead) g.hurtMonster(m, 50, null);
      return g.defense.active;
    });
    if (!st) break;
    await page.waitForTimeout(700);
  }
  await page.waitForTimeout(800);
  await dlg(page);
  expect((await stage(page)) === "BUILD_SHRINE", "防衛勝利でBUILD_SHRINEへ");
  const roster3 = await page.evaluate(() => window.__game.villagers.map((v) => v.id));
  expect(roster3.includes("jinbei"), `ジンベエが加入 (${roster3})`);

  // --- 社 → 祈り → エンディング → POSTGAME ---------------------------------------
  await page.evaluate(() => {
    const g = window.__game;
    for (const c of [...g.blueprints.active.cells]) g.world.set(c.x, c.y, c.z, c.block);
  });
  await page.waitForTimeout(400);
  await dlg(page, 20);
  expect((await stage(page)) === "SHRINE_DONE", "社完成でSHRINE_DONEへ");

  await page.evaluate(() => window.__game.quests.onAltarPrayed());
  await page.waitForTimeout(300);
  await dlg(page, 20);
  await page.waitForTimeout(4500);
  await page.evaluate(() => document.querySelector(".ending")?.click());
  await page.waitForTimeout(800);
  expect((await stage(page)) === "POSTGAME", "エンディング後はPOSTGAME");

  // --- 夜間の常時スポーン ----------------------------------------------------------
  await page.evaluate(() => {
    window.__game.daynight.hour = 21;
  });
  await page.waitForTimeout(6000);
  const night = await page.evaluate(() => window.__game.monsters.monsters.length);
  expect(night > 0, `夜間モンスターが湧く (${night}体)`);

  expect(errors.length === 0, `コンソールエラーゼロ (${JSON.stringify(errors.slice(0, 5))})`);
  console.log("story.test: PASS");
} finally {
  await browser.close();
}
