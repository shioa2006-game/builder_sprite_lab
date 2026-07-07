# AGENT.md

このプロジェクトは Vite + three.js + WebGL のブラウザゲーム
「職をつぐ者 〜ジパング復興編〜」（ドラゴンクエストビルダーズ・オマージュ）です。
実装の全体像・操作方法は [README.md](README.md) を参照してください。

## 最優先ルール

- ユーザーから「コード修正しないでください」と指示された場合は、コード・アセット・設定ファイルを変更しない。
- 既知の不具合が明示されている場合、同じ確認を最初からやり直さず、対象箇所の整理・設計・修正に集中する。
- ユーザーがスクリーンショットや動作結果を提示している場合、それを一次情報として扱う。

## 回帰テスト（必ず使う）

`tests/` に公式の e2e 回帰テストがある。**コード変更後は必ず実行**し、PASS を確認してから
コミットする。

```bash
npm run test:e2e   # build + 全テスト（Chrome/Chromium を自動検出。無ければ PW_CHROMIUM_PATH で指定）
npm run test:ci    # build + 高速サブセットのみ（sheets + smoke）。PR 必須ゲートと同じ内容
```

### CI は2段構え

ソフトウェアレンダリングのヘッドレスはゲーム内時間が実時間より遅く、重い通し
（story/chapter2 等）はランナー負荷でフレークしやすい。そこで CI を2段に分けている:

- **`.github/workflows/test.yml`（e2e tests (fast)）** … PR 必須ゲート。`npm run test:ci` で
  ビルド健全性＋スプライト框組み（sheets）＋起動スモーク（smoke）だけを高速・決定論で確認。
  マージのブロックはここだけ。数十秒で終わる。
- **`.github/workflows/test-full.yml`（e2e tests (full)）** … 夜間（毎日 18:00 UTC の cron）と
  手動（Actions の "Run workflow"）で `npm run test:e2e`（全テスト）を回す。PR はブロックしない。

新機能の重い通しテストは従来どおり `tests/e2e/*.test.mjs` に足す（フルスイートで回る）。
PR 段階で必ず守りたい不変条件だけ、`tests/run.mjs` の `FAST` セット（sheets/smoke）へ寄せる。

- `tests/e2e/story.test.mjs` … 第1章ストーリー全体の通し回帰
- `tests/e2e/blueprint.test.mjs` … 設計図オートスナップ/破壊優先/障害物
- `tests/e2e/saveload.test.mjs` … セーブ/ロード（設計図baseY・旧形式互換）
- `tests/e2e/jobs.test.mjs` … 職業の書（進捗/復活/セーブ保持/旧セーブ互換）
- `tests/e2e/worldversion.test.mjs` … ワールド生成バージョンの記録と不一致時の警告
- `tests/e2e/chapter2.test.mjs` … 第2章の通し回帰（橋・見えない壁・料理・田んぼ防衛）
- `tests/e2e/chapter3.test.mjs` … 第3章の通し回帰（桟橋・灯台・船3段・授職の儀・クラーケン・出航）
- `tests/e2e/trees.test.mjs` … 木の再生（伐採跡が数日で育ち直す・建築跡は不再生）
- `tests/e2e/routing.test.mjs` … 住民の橋ルーティング（島またぎは海を泳がず必ず橋を経由）
- `tests/e2e/smoke.test.mjs` … 起動スモーク（サブシステム/ワールド寸法/ニューゲーム、PR 必須ゲート）
- 新しい機能・不具合修正には、対応するテストをここに追加する
- 注意: ヘッドレスはソフトウェアレンダリングでゲーム内時間が実時間より遅く進む。
  テストでは固定 sleep でなく**ポーリング**で状態変化を待つこと。
  `tests/helpers.mjs` の `advanceToStage`（ダイアログを進めつつステージ到達を待つ）/
  `waitForStage` / `waitForCond` を使う（固定 `waitForTimeout`＋即 assert はフレークの元）

## ブラウザ確認のルール

このプロジェクトの動作確認で、上記の公式テストスイート以外の自前ブラウザ自動化を組まない。

使ってよいもの:

- `npm run test:e2e`（公式 e2e テスト。新規テストの追加もここへ）
- in-app の Preview / Browser 系ツール（`preview_start` / `preview_screenshot` / `preview_eval` など）
- ユーザーが提示したスクリーンショットと動作報告

やってはいけないこと:

- PowerShell で Edge / Chrome を直接起動して確認環境を作る
- `msedge --headless --screenshot` の一発撮り
- DevTools Protocol / CDP を自作してスクリーンショットを撮る
- `file:///dist/index.html` を開いて WebGL の確認をする
- ポート番号や remote debugging port を総当たりする
- 既存ブラウザプロセスや dev server をむやみに kill する
- 起動・撮影・キー入力を1つの PowerShell コマンドに詰め込む

## dev server の扱い

- `http://localhost:5173/` がすでに動いている場合は再利用する（`.claude/launch.json` の `dev` 構成）。
- dev server は常駐させる。撮影用コマンドの中だけで一時起動しない。
- サーバー起動が必要な場合は、通常の Vite 起動方法を使う。

## プレビューが詰まったときの進め方

このプロジェクトでは、プレビュータブが hidden 状態になると `requestAnimationFrame` が止まり、
スクリーンショットがタイムアウトする・キー入力でキャラが動かない、という事象が起きやすい。
権限エラーなどで実画面確認ができない場合も含め、代替のブラウザ自動化は作らないこと。

その場合の進め方:

1. 「こちらでは実画面確認できない（または描画ループが止まっている）」と明示する。
2. `preview_eval` で **数値的に検証する**（シーン内のメッシュ位置・寸法・回転を読み取る）。
   一時的なデバッグハンドル（例: `window.__char`）を付けた場合は、確認後に必ず削除する。
3. ユーザーのスクリーンショット・動作報告・コード読解を併用して原因を切り分ける。
4. 修正後は、変更点とユーザーに確認してほしいポイントを具体的に伝える。

## アセットの再生成

頭・胴のスプライト `assets/player_body_8dir.png` は、生成元 `assets/player_image.png`
（クロマグリーン背景）から `tools/keygreen.mjs` で作る。元画像が更新されたら再生成する:

```powershell
npm.cmd install pngjs --no-save
node tools/keygreen.mjs
```

### 8方向シートの框組み（重要）

リグは各セル中央（u≈0.494）にキャラ絵がある前提で固定窓を切り出す。手描きシートの
絵がセル境界をはみ出すと固定窓が誤ピクセルを拾い**描画が崩れる**（イナホの頭ずれ・帽子
切れ事例）。新しい `*_body_8dir.png` を入れる/崩れたら、正規化ツールで補正する:

```powershell
node tools/normalize_sheet.mjs art_src/<name>_body_8dir.src.png assets/humanoids/<name>_body_8dir.png
```

- 手描きの原画は `art_src/*_body_8dir.src.png`、ゲーム読込用は `assets/humanoids/*_body_8dir.png`（ツールの出力）。
  原画を `assets/` 配下に置かないこと（Vite の動的URL glob で `dist` に混入する）。
- **新キャラの画像は必ずこの手順を通すこと。生画像を `assets/humanoids/` に直置きすると
  方向ごとに中心がドリフトして描画が崩れる**（ワタリの事例: 中心 0.344〜0.559）。
- `tests/e2e/sheets.test.mjs`（`npm run test:e2e` / CI）が自動検査する:
  「セル境界はみ出し無し」（全シート・FAIL）＋「中心がセル中央 u 0.46〜0.53」
  （`assets/humanoids/` のみ・FAIL＝正規化し忘れ検知。主人公シートは警告のみ）。
  規約外シートを入れると PR が赤くなる。**リグ側に方向別 artCenters 等の個別チューニングを
  足して回避しないこと**（頭と胴で別中心になり首折れの原因になる。Codex #30 の失敗例）。

## 作業方針

- 確認に時間を使いすぎない。Preview がすぐ使えない場合は数値検証・実装・設計・ユーザー確認に戻る。
- キャラ調整は基本的に `src/main.js` 冒頭のパラメータ（[README.md](README.md) 参照）で完結させ、
  ジオメトリ生成ロジックの変更は必要なときだけ行う。
- 作業完了時は、変更内容・確認したこと・ユーザー側で確認してほしいポイントを短く報告する。
