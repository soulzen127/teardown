// 影片：自動導覽錄成 60 fps。載入時把整段導覽模擬一次（tour.js），render(t) 只讀那一格的狀態，
// 再用即時頁面同一套舞台與控制台畫出來，所以畫面、數字與游標和互動頁完全一致。
import {runSim} from '../kit/runtime.js';
import {flowSet} from './box.js';
import {createConsole, DISPLAY} from './console.js';
import {DURATION, spotOfFor, sm, tourCursor} from './script.js';
import {createStage} from './stage.js';
import {simulateTour} from './tour.js';

const W = 1600;
const H = 900;
const FPS = 60;
const D2R = Math.PI / 180;
const DEFAULTS = {duration: DURATION, fps: FPS, theme: 'light', hud: {enabled: false}, director: {enabled: false}};
const CSS = `
html,body{background:#e9ecef;overflow:hidden}
#app{position:absolute!important;inset:auto!important;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0}
.bt,.toast{transition:none!important}
`;

export function run() {
  runSim(DEFAULTS, async ({canvas, cfg}) => {
    document.title = '手排變速箱 · 自動導覽';
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    const app = document.getElementById('app');
    const st = createStage({canvas});
    // 畫質：--config 可給 {"quality": {"ao": false, "samples": 4, "shadow": 2048}}
    if (cfg.quality) st.setQuality(cfg.quality);
    const ui = createConsole(app);
    const spotOf = spotOfFor(ui);
    const {frames} = simulateTour({fps: FPS});
    // 同步器 Δrpm 的歷史：每一格只看自己之前 4 秒
    const dr = frames.map((f) => (f.snap.shifting && f.snap.gear !== 'N' ? Math.abs(f.snap.dRpm) : 0));
    let scale = 1;
    const resize = () => {
      scale = Math.min(innerWidth / W, innerHeight / H);
      app.style.transform = `translate(${(innerWidth - W * scale) / 2}px, ${(innerHeight - H * scale) / 2}px) scale(${scale})`;
      st.resize(W, H, (devicePixelRatio || 1) * scale);
    };
    resize();
    const render = (t) => {
      const i = Math.min(frames.length - 1, Math.max(0, Math.round(t * FPS)));
      const fr = frames[i];
      const T = fr.T;
      const eased = (k, dur = 0.6) => {
        const x = sm((T - fr.disp[k].t) / dur);
        return fr.disp[k].on ? x : 1 - x;
      };
      const sn = fr.snap;
      const flowK = eased('flow');
      st.frame(
        {
          th: sn.th,
          sleeves: sn.sleeves,
          lever: sn.lever,
          clutch: sn.clutch,
          syncing: sn.syncing,
          explode: eased('explode', 0.9),
          housing: eased('housing') * 0.9,
          flow: flowK > 0.01 && !sn.shifting ? flowSet(sn.gear) : null,
          flowK,
          pulse: Math.sin(T * 5),
        },
        {...fr.cam, az: fr.cam.az * D2R, el: fr.cam.el * D2R, sx: 0, sy: -10},
      );
      const hist = [];
      for (let j = Math.max(0, i - 4 * FPS); j <= i; j += 2) hist.push([frames[j].T, dr[j]]);
      ui.update({
        T,
        snap: sn,
        lastSync: fr.lastSync,
        view: fr.view,
        display: Object.fromEntries(DISPLAY.map((x) => [x, fr.disp[x].on])),
        labels: eased('labels', 0.5) * sm((fr.since - 0.6) / 0.6) * (1 - eased('explode', 0.4)) * (fr.view === 'end' ? 0 : 1),
        project: (key) => st.project(st.box.anchor(key)),
        throttle: fr.throttle,
        brake: fr.brake,
        toast: null,
        cursor: tourCursor(t, spotOf),
        hist,
      });
      return {};
    };
    return {render, resize};
  });
}
