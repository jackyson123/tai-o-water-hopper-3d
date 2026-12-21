# 大澳棚屋・水上跳躍王 3D · Tai O Water Hopper 3D 🐱🏮

黃昏大澳漁村，戴住竹帽嘅貓漁夫喺**棚屋木橋、搖擺木舢舨同會下沉嘅浮桶**之間一路向前跳！  
**一撳即明**：點一下／空白鍵向前跳，左右滑動／A D 轉排；儲**蝦醬樽**同**鹹魚串**開 Combo 同 Fever 2×，偶爾仲有**中華白海豚**跳出水面同你打氣。

A cel-shaded 3D Tai O fishing-village arcade hopper at golden sunset — hop across stilt-house wooden piers, ride drifting wooden sampans, leap off sinking floating barrels, collect shrimp-paste jars (蝦醬樽) and dried salted fish (鹹魚串) to build Combo & Fever 2× score, while pink Chinese white dolphins (中華白海豚) occasionally leap out of the turquoise water.

| Live | Repo |
| --- | --- |
| **https://tai-o-water-hopper-3d.vercel.app** | **https://github.com/jackyson123/tai-o-water-hopper-3d** |

![Tai O Water Hopper 3D](public/og.png)

---

## 點樣玩 · How to Play

| 動作 | 桌面 | 手機／觸控 |
| --- | --- | --- |
| **向前跳一排** | 點一下畫面／`Space`／`W`／`↑` | 點一下畫面 |
| **向左／右轉排** | `A` / `D` 或 `←` / `→` | 向左／右滑動 |
| **暫停／繼續** | `Esc` 或 `P`、右上暫停掣 | 右上暫停掣 |
| **靜音** | `M` 或右下喇叭掣 | 右下喇叭掣 |
| **開始／再嚟一次** | 撳「開始跳躍！」／`Space`／`Enter` | 撳「開始跳躍！」／「再嚟一次」 |

> 連續向前跳半秒內再跳 = **PERFECT**（額外分數 + 儲 Fever）。跳得太快冇問題：系統會緩衝你嘅下一次輸入（每 0.24 秒一跳）。

---

## 大澳有咩玩 · Features

- **五排版圖**：5 條跳躍線（columns）、無限向前生成嘅大澳水道，難度隨住去得越遠慢慢升。
- **四種落腳點**：
  - **棚屋木橋（Pier）**：最安全；有紅燈籠柱、魚箱、竹籮做障礙（撞到會彈返原位、Combo 歸零，唔會即刻死）。有時係窄身**風化木橋**（只夠 3 排）。
  - **木舢舨（Sampan）**：喺水道左右穿梭，**企上去會跟住隻艇一齊郁**；畀隻艇帶到出界（|x| > 5.4）就漂流出海 Game Over。
  - **浮桶（Barrel）**：企上去 1.6 秒後下沉（桶身會震 + 紅光警告 + 水花）；跳返上棚屋就冇事，跳返上同一隻桶會重置 1.6 秒。
  - **落水**：跳錯位／踩中沉咗嘅桶 = 即時 Game Over。
- **收集品**：
  - **蝦醬樽（+50，Fever +0.3）**：會旋轉、有「蝦醬」招紙同暖光。
  - **鹹魚串（+100）**：竹枝晾住三條鹹魚。
- **Combo 連跳**：連續向前跳 3／6／10 次升到 **x2 → x3 → x5**，Combo bar 顯示距離下一級仲差幾跳；撞障礙會清空。
- **Fever 2×**：Fever 條儲滿就開 8 秒 Fever —— 全部分數 ×2、金色星塵拖尾、金色光環、兩條粉紅**中華白海豚**喺兩邊水道躍出水面。
- **中華白海豚彩蛋**：平時都有機會無聲無息喺旁邊水道跳一嘢（配海豚哨聲）。
- **PERFECT 時機**：落地後 0.36 秒內再起跳裁定為 PERFECT，+15×倍率分同額外 Fever。
- **Web Audio 合成音效**：木板「咚」、水花、蝦醬樽叮噹、鹹魚串、Combo 升級、海豚哨、Fever 和弦、海浪環境聲 —— 全部即時用 Oscillator／Filtered Noise 合成，冇任何音效檔，可一撳靜音。
- **最佳紀錄**：`localStorage` 記住最高分、最高連跳同靜音設定（locale 無關格式，SSR 零 hydration mismatch）。
- **手機手感**：`touch-action: none`、pointer 事件＋`pointercancel` 處理、防誤觸縮放／捲動；桌面、平板（980×1400）、手機（390×844）三個視口都調好鏡頭同 HUD。

---

## 畫面 · Art Direction

- **Cel-shaded 卡通黑邊**：所有角色／舢舨／浮桶／燈籠都用 `MeshToonMaterial`（3 段色階）＋ inverted-hull 黑邊；大件棚屋同木橋用 `EdgesGeometry` 墨線。
- **黃昏大澳**：暖金方向光 + 粉橙天空光 + 霧氣；藍綠色（turquoise）水面用自寫 GLSL shader 畫分層浪帶、閃粉、遠處暖色夕照倒影；遠山剪影、雲朵、太陽光暈、木樁、紅燈籠串、鹹魚架、漁網、浮標、陶罐、六款顏色嘅**錫皮屋頂棚屋**（部分窗戶亮燈）。
- **角色**：戴斗笠、藍綠衫、揹住魚竿嘅貓漁夫 —— 跳躍時擠壓拉伸、手腳擺動、落地彈跳；左右跳會側傾；搭舢舨會跟住搖；FEVER 有金色光環同拖尾。
- **HUD**：對照預覽圖嘅奶油色圓角紙牌風格 —— 貓爪分數牌、Combo bar + 倍率、Fever 條、暫停／靜音圓掣、浮動提示 toast、Fever 橫額、標題／暫停／Game Over 對話框。

---

## 技術 · Tech Stack

- **Next.js 15**（App Router、static prerender）＋ **React 19** ＋ **TypeScript**（strict）
- **Three.js r187**：`WebGLRenderer`、`MeshToonMaterial`、`LatheGeometry`、`ExtrudeGeometry`、自寫 `ShaderMaterial`（水面、粒子）
- **Tailwind CSS v4**（postcss）＋ 手寫 CSS 設計系統／動畫
- **Vitest** 單元測試、**Playwright** E2E（3 個視口）
- 零外部圖片／音效／3D 模型：所有貼圖用 Canvas 2D 即場畫、音效用 Web Audio 合成、模型用程式砌

### 架構 · Architecture

```
src/lib/game/        純邏輯（唔依賴 DOM／three.js，Vitest 可直接測）
  constants.ts       格子間距、跳躍時間、浮桶下沉時間、Fever 長度…
  lanes.ts           LaneGenerator：可重現（mulberry32 seed）嘅無限大澳排圖生成器
  scoring.ts         Combo 級別、Fever 條、分數公式
  simulation.ts      GameSim：狀態機、跳躍、舢舨騎乘、浮桶計時、碰撞、Game Over
  storage.ts         localStorage 最佳紀錄
src/lib/scene/       3D 世界
  textures.ts        Canvas 貼圖（木板、錫皮、蝦醬招紙、天空、遠山、雲）
  materials.ts       共用 toon／glow／outline 材質同六款棚屋配色
  props.ts           PropKit：貓、舢舨、浮桶、蝦醬樽、鹹魚串、棚屋、燈籠、海豚…（共用 geometry）
  world.ts           GameWorld：renderer、鏡頭、水面、池化（object pooling）場景同步、粒子、海豚
  audio.ts           GameAudio：Web Audio 合成音效
src/components/      GameShell（rAF loop、輸入、debug hooks）、Hud、Overlays、icons
tests/               Vitest：lane generation、scoring、simulation、endless 200+ 排（29 tests）
e2e/                 Playwright：boot、gameplay、motion、stability、endless（42 tests × 3 viewports）
```

### 效能同穩定 · Performance & Stability

- **Object pooling**：棚屋、舢舨、浮桶、蝦醬樽、鹹魚串、障礙物、燈籠串、鹹魚架、小擺設、海豚全部開機按可見窗口（`VIEW_BEHIND + VIEW_AHEAD + 1 = 20` 排）預建，每格只切換 `visible`／位置；過咗鏡頭嘅木橋 view 會還原去 pool。萬一任何 pool 用盡，`slotAt` 會即時擴充補充，唔會再靜靜哋漏畫平台或裝飾。全程 **~250–340 draw calls、~35–45k triangles**（每個視口），長時間跑唔會漏 geometry／texture。
- **無限排圖（+15 排緩衝）**：`GameSim.ensureAhead()` 喺起步、每次跳躍落腳同每一 frame 都保證已生成到 `player.row + VIEW_AHEAD`（15 排），`prune()` 只刪 8 排以前嘅舊格；由第 1 排到 200+ 排，前面永遠有木橋／舢舨／浮桶同棚屋，唔會再出現「第 13 排後得返一片海水」。
- **共用 geometry／material**：所有重複部件合併（`mergeGeometries`）。
- **WebGL context loss**：監聽 `webglcontextlost`／`webglcontextrestored`，自動暫停 rendering 並恢復。
- **每 frame 同步角色 mesh**：跳躍、搭舢舨、浮桶震動都喺同一個 simulation step 之後即刻同步去 Three.js mesh，E2E 會逐 frame 驗證位置有郁（唔會「物理郁、畫面唔郁」）。

---

## 開發 · Development

```bash
npm install
npm run dev          # http://localhost:3000

npm run typecheck    # tsc --noEmit
npm run lint         # eslint .
npm test             # Vitest（29 tests）
npm run build && npm run start
npm run test:e2e     # Playwright（1440×900 / 980×1400 / 390×844）
```

- `/?quality=low` 會用 DPR 1、關 anti-aliasing（慢機／測試用）。
- 測試用 debug hooks：`window.__taio`（`getState()`、`advance(sec)`、`simFrames(n)`、`sceneAudit()`、`hop(dir)`、`lane(i)`、`loseContext()`…），只供自動化測試用。

### E2E 覆蓋 · What the tests verify

- 三個視口（desktop 1440×900、tablet 980×1400、mobile 390×844）：標題畫面、HUD 按鈕全部喺視口內、零 console／page error、冇 overflow。
- 真實輸入：撳「開始跳躍！」、`Space` 向前跳、`KeyD`／`←` 轉排、手機 CDP 真實 touch swipe、canvas touch tap。
- 核心玩法：收集蝦醬樽加分＋toast、鹹魚串、浮桶 1.6 秒下沉 Game Over、跌水 Game Over、Game Over modal 分數／新紀錄／`localStorage`、再嚟一次保留最佳紀錄、暫停／繼續、靜音持久化、Fever 2× 加分＋8 秒後結束。
- 逐 frame 動作：向前跳時角色世界座標每個 rAF frame 遞進（唔係瞬移）、有跳起弧線；搭移動舢舨時角色 rendered x 每個 frame 遞進；鏡頭跟住玩家向前。
- 穩定性：連續 38 局（唔同 seed）後 geometry／texture／scene child 數量零增長；`WEBGL_lose_context` 失去／恢復 context 後照常渲染。
- 無限世界（迴歸測試）：按真規則自動跳過第 33 排（row 32）；每一步都檢查邏輯上 `row+1`..`row+15` 嘅排全部存在，並且用 `sceneAudit()` 讀 Three.js pool 實際 visible mesh，確認每排都有平台（木橋／舢舨／浮桶）同棚屋裝飾；明確檢查第 13、20、30 排（row 12/19/29，另加 row 13/20/30）前面唔係空白海水。Vitest 亦用真 generated lanes（seed 1444）連跳 200+ 排驗證一直有 +15 排緩衝。

---

## 授權 · License

[MIT](LICENSE) © 2026 Jacky — https://github.com/jackyson123
