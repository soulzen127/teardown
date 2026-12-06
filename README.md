# 手排變速箱模擬器（GitHub Pages）

線上網址：https://soulzen127.github.io/teardown/

這個分支只放打包好的網頁（單一 HTML 檔，three.js 與字型都已內嵌），由 GitHub Pages 發佈。
原始碼在 `claude/gearbox-simulator` 分支（合併後在 `main`）的 `sims/gearbox-*`。

## 支援的螢幕

- 桌機、筆電、平板橫放：完整控制台
- 手機直式、平板直放：上方 3D 畫面，下方可捲動的面板
- 手機橫式：左方 3D 畫面，右側可捲動的面板

## 更新這個頁面

1. 在原始碼分支執行 `node sims/build.mjs gearbox-live`
2. 把 `teardown-out/dist/gearbox-live.html` 複製成這個分支的 `index.html`
3. commit 後推送 `gh-pages`，一兩分鐘後網址就會更新
