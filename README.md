# teardown

A Claude Code skill that turns any machine into a 3D simulator you can take apart.

Ask how something works. Claude builds it as one offline HTML page: the machine runs in the middle, every panel around it reads the real numbers, a button opens the part doing the work, and when nobody touches it the page tours itself.

![Mellis HB-7 robotic bee simulator](docs/bee.gif)

| Telson SC-8 robotic scorpion | Pelagos OC-8 robotic octopus |
|---|---|
| ![Telson SC-8 robotic scorpion](docs/scorpion.gif) | ![Pelagos OC-8 robotic octopus](docs/octopus.gif) |

## Install

```
npx skills add elvarofficial/teardown -g -a claude-code
```

Then, once, in the installed folder:

```
npm install && npx playwright install chromium
```

You need Node.js 20 or newer. For the video you also need `ffmpeg`, and for the sound Python 3.

## Use

Ask Claude Code in plain words:

> Build me a simulator of a 4-stroke motorcycle engine I can take apart.

> How does a mechanical watch keep time? Show me as a simulator.

> Make a teardown of a hydraulic excavator arm and record a 20-second video of it.

Or open one of the 4 examples first:

```
node sims/build.mjs v8-live          # teardown-out/dist/v8-live.html
node sims/build.mjs cessna-live
node sims/build.mjs strandbeest-live
node sims/build.mjs gearbox-live     # a 5-speed manual gearbox, UI in Traditional Chinese
```

## 手排變速箱模擬器 · Manual gearbox simulator

**線上試玩 / Live demo：https://soulzen127.github.io/teardown/**

5 速 + 倒檔的手排變速箱互動 3D 模擬器：常嚙合副軸式、斜齒輪、鎖環同步器，換檔的六個步驟（踩離合、退檔、選檔、同步、嚙合、放離合）都看得到。沒人操作時會自動導覽，點一下就接手。

版面會跟著螢幕自動調整（RWD）：

| 螢幕 | 版面 |
|---|---|
| 桌機、筆電、平板橫放（寬 ≥ 960 px） | 完整控制台：3D 在中間，左右各三塊面板，等比縮放 |
| 手機直式、平板直放 | 上方 3D 畫面，下方可捲動的面板（寬度夠時排兩欄） |
| 手機橫式 | 左方 3D 畫面，右側可捲動的面板 |

手機版的 3D 畫面左上角有小儀表（檔位、車速、轉速），面板順序是 排檔 → 視角 → 顯示 → 同步器 → 檔位 → 轉速 → 齒比。旋轉手機時版面會即時切換，並避開瀏海與圓角的安全區域。

操作 / Controls：

- 換檔：R N 1–5 按鈕（鍵盤 R N 1–5）
- 油門：拖曳滑桿（鍵盤 ↑ ↓）；煞車：按住按鈕（鍵盤空白鍵）
- 3D 畫面：拖曳旋轉，滾輪或雙指捏合縮放
- 網址加上 `?q=0`、`?q=1`、`?q=2` 可指定畫質（0 最高）；不指定時會依裝置與實際幀率自動調整

建置與發佈 / Build and publish：

```
node sims/build.mjs gearbox-live     # → teardown-out/dist/gearbox-live.html（單一檔案，可離線開啟）
```

公開網址由 `gh-pages` 分支提供：把上面產生的 `gearbox-live.html` 複製成該分支的 `index.html` 再推送即可。
影片版（60 fps、附配樂）的錄製方式見 `sims/gearbox-film/` 與 `sims/gearbox-shared/score.py`。

## What is inside

| | |
|---|---|
| `SKILL.md` | What Claude reads: how a machine is built, the rules that make it look right, the review loop. |
| `sims/kit/` | Runtime, stage, shader warm-up. |
| `sims/v8-*`, `sims/cessna-*`, `sims/strandbeest-*` | 3 complete machines. `-shared` is the machine, `-live` the page you drive, `-film` the recorded tour. |
| `sims/gearbox-*` | A 5-speed + reverse manual gearbox: countershaft, helical gears, baulk-ring synchros, a shift you can watch phase by phase. Its film is precomputed from the tour (`gearbox-shared/tour.js`), and `gearbox-shared/timeline.mjs` writes the score's cue times. |
| `sims/build.mjs` | Bundles a machine into one HTML file, three.js and fonts inlined. |
| `sims/capture.mjs` | Renders the film frame by frame to a 60 fps mp4, or to review sheets of stills. |
| `sfx/`, `run_sfx.py` | Procedural sound on the film's timeline, mastered to −14 LUFS. |

## Credits

Built on [whaleyxbt/claude-motion](https://github.com/whaleyxbt/claude-motion) (MIT): the runtime, frame capture, sound engine and review rules come from there. Recorded samples are CC0 from Freesound, prepared by [Barty-Bart/motion-graphics](https://github.com/Barty-Bart/motion-graphics); sources in `sfx/samples/SOURCES.md`.

MIT licence.
