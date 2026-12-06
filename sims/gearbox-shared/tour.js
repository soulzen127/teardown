// 把自動導覽整段預先模擬一次，存成每一格的狀態。影片的 render(t) 只讀這張表，所以它是 t 的純函數：
// 任何時間、任何順序擷取都得到同一格。也可以在 node 裡跑（timeline.mjs 用它算出配樂的時間點）。
import {createDrive} from './drive.js';
import {DISPLAY0, DURATION, TOUR, VIEW_FN, clamp, sm, wrap} from './script.js';
import {GEARS, PH} from './trans.js';

const VIEWS = Object.keys(VIEW_FN);
const DISPLAY = Object.keys(DISPLAY0);
const SHIFT_KEYS = ['R', 'N', '1', '2', '3', '4', '5'];

export function simulateTour({fps = 60, sub = 4} = {}) {
  const dt = 1 / (fps * sub);
  const drive = createDrive();
  let T = 0;
  let throttle = 0;
  let brake = 0;
  let view = 'hero';
  let viewAt0 = 0;
  let lastSync = 's12';
  const disp = Object.fromEntries(DISPLAY.map((k) => [k, {on: DISPLAY0[k], t: -9}]));
  let idx = 0;
  drive.step(0);
  let snap = drive.snapshot();
  const cam = {...VIEW_FN.hero(0, snap)};
  const frames = [];
  const engage = []; // 套筒咬上結合齒的時刻（配樂的「喀」）
  const clicks = []; // 導覽游標按下的時刻
  const eased = (k, dur) => {
    const x = sm((T - disp[k].t) / dur);
    return disp[k].on ? x : 1 - x;
  };
  const N = Math.round(DURATION * fps);
  for (let f = 0; f < N; f++) {
    const tf = f / fps;
    while (T < tf - 1e-9) {
      while (idx < TOUR.length && TOUR[idx][0] <= T + 1e-9) {
        const a = TOUR[idx][1];
        clicks.push(TOUR[idx][0]);
        if (typeof a === 'string') {
          if (SHIFT_KEYS.includes(a)) drive.request(a);
          else if (VIEWS.includes(a)) {
            view = a;
            viewAt0 = T;
          } else if (DISPLAY.includes(a)) {
            disp[a].on = disp[a].on ? 0 : 1;
            disp[a].t = T;
          }
        } else if ('thr' in a) throttle = a.thr;
        else brake = a.brake;
        idx++;
      }
      const before = drive.S.shiftT;
      drive.step(dt, {throttle, brake});
      const after = drive.S.shiftT;
      if (GEARS[drive.S.gear] && before < PH.engage[0] && (after >= PH.engage[0] || after === Infinity) && before !== Infinity) engage.push(+(T + dt).toFixed(3));
      T += dt;
      snap = drive.snapshot();
      if (snap.activeSync) lastSync = snap.activeSync;
      snap.activeSync = snap.activeSync ?? lastSync;
      const tgt = VIEW_FN[view](T - viewAt0, snap);
      tgt.az += disp.orbit.on ? 10 * (T - disp.orbit.t) : 0;
      tgt.el = clamp(tgt.el, -25, 85);
      tgt.d *= 1 + 0.18 * eased('explode', 0.9);
      const k = 1 - Math.exp(-dt / 0.35);
      cam.az += wrap(tgt.az - cam.az) * k;
      for (const key of ['tx', 'ty', 'tz', 'el', 'd']) cam[key] += (tgt[key] - cam[key]) * k;
    }
    frames.push({
      T,
      snap: structuredClone(snap),
      throttle,
      brake,
      view,
      since: T - viewAt0,
      lastSync,
      disp: structuredClone(disp),
      cam: {...cam},
    });
  }
  return {frames, fps, engage, clicks};
}
