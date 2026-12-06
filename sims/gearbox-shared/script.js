// 即時頁面與影片共用的劇本：六個視角、自動導覽的動作表、導覽游標的路徑。沒有 three.js，也沒有 DOM。
import {GEARS, IDLER, SYNC} from './trans.js';

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const sm = (x) => {
  const u = clamp(x, 0, 1);
  return u * u * (3 - 2 * u);
};
export const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const C0 = {tx: 0, ty: 0.01, tz: -0.065};

// 視角：目標點、方位角、仰角（度）、距離（公尺）。方位角取負值，讓引擎在左、輸出在右，動力由左往右流。
// since = 切到這個視角後的秒數，讓畫面一直有一點生命
export const VIEW_FN = {
  hero: (t) => ({...C0, az: -50 + 4 * Math.sin(t * 0.15), el: 20, d: 1.55}),
  side: (t) => ({...C0, ty: 0.02, az: -90, el: 4 + 2 * Math.sin(t * 0.2), d: 1.5}),
  top: (t) => ({...C0, ty: 0, az: -90 + 3 * Math.sin(t * 0.18), el: 76, d: 1.45}),
  end: (t) => ({tx: 0, ty: -0.035, tz: 0, az: 22 + 4 * Math.sin(t * 0.2), el: 18, d: 1.05}),
  sync: (t, sn) => {
    const k = sn.activeSync ?? 's34';
    return {tx: 0, ty: -0.01, tz: SYNC[k].z, az: -68 + 5 * Math.sin(t * 0.25), el: 9, d: 0.7};
  },
  idler: (t) => ({tx: IDLER.x * 0.5, ty: IDLER.y * 0.55, tz: GEARS.R.z - 0.01, az: 112 + 6 * Math.sin(t * 0.22), el: 6, d: 0.78}),
};

// 自動導覽：[時間, 動作]；動作是按鈕名、{thr} 油門、{brake} 煞車
export const TOUR = [
  [1.6, 'housing'],
  [3.2, '1'],
  [5.4, {thr: 0.75}],
  [7.8, '2'],
  [9.4, 'sync'],
  [10.8, '3'],
  [13.8, 'hero'],
  [14.8, 'flow'],
  [16.2, '4'],
  [19.2, '5'],
  [21.0, 'side'],
  [22.8, 'explode'],
  [26.4, 'explode'],
  [27.4, {thr: 0}],
  [28.2, {brake: 1}],
  [29.0, 'N'],
  [34.4, {brake: 0}],
  [35.2, 'idler'],
  [36.4, 'R'],
  [38.4, {thr: 0.35}],
  [41.0, {thr: 0}],
  [41.4, {brake: 1}],
  [43.0, 'N'],
  [43.6, {brake: 0}],
  [44.4, 'hero'],
  [45.2, 'flow'],
  [46.0, 'housing'],
];
export const DURATION = 50;
export const DISPLAY0 = {labels: 1, housing: 1, flow: 0, explode: 0, orbit: 0};

/** 導覽動作在畫面上的位置（按鈕中心或油門滑桿上的點）；ui 來自 console.js */
export const spotOfFor = (ui) => (a) => {
  if (typeof a === 'string') return ui.spots[a];
  if ('thr' in a) return [ui.TH.x + a.thr * ui.TH.w, ui.TH.y];
  return ui.spots.brake;
};

/** 導覽游標：每個動作前 0.85 秒從上一個位置沿弧線移過去，按下，放開；外加點擊時的光圈 */
export function tourCursor(c, spotOf) {
  let i = TOUR.findIndex(([t]) => t > c - 0.15);
  if (i < 0) i = TOUR.length;
  const [x0, y0] = i > 0 ? spotOf(TOUR[i - 1][1]) : [800, 520];
  let cur;
  if (i >= TOUR.length) cur = {x: x0, y: y0, press: false};
  else {
    const [t1, a] = TOUR[i];
    const [x1, y1] = spotOf(a);
    const k = sm((c - (t1 - 0.85)) / 0.7);
    const lift = Math.sin(k * Math.PI) * Math.min(60, Math.hypot(x1 - x0, y1 - y0) * 0.15);
    cur = {x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k - lift, press: Math.abs(c - t1) < 0.1};
  }
  // 光圈：最近一次點擊後 0.55 秒內
  let j = -1;
  for (let n = 0; n < TOUR.length && TOUR[n][0] <= c; n++) j = n;
  const ring = j >= 0 ? Math.max(0, 1 - (c - TOUR[j][0]) / 0.55) : 0;
  const [rx, ry] = j >= 0 ? spotOf(TOUR[j][1]) : [-99, -99];
  return {...cur, ring, ringX: rx, ringY: ry};
}

/** 鏡頭跟隨：指數趨近目標。方位角差超過 40° 的大轉場（例如側視 → 惰輪特寫）時，
 *  一律繞經輸出端（方位角 0° 那側），不從引擎端繞，免得鏡頭穿過飛輪；途中略為抬高、拉遠。
 *  小幅切換與環繞（差距 ≤ 40°）完全不受影響。 */
export function followCam(cam, tgt, dt) {
  const k = 1 - Math.exp(-dt / 0.35);
  let gap = wrap(tgt.az - cam.az);
  const a0 = wrap(cam.az);
  if (Math.abs(gap) > 40 && Math.abs(a0 + gap) > 180) gap -= 360 * Math.sign(gap);
  const lift = sm((Math.abs(gap) - 40) / 60);
  cam.az += gap * k;
  const el = clamp(tgt.el + 25 * lift, -25, 85);
  const d = tgt.d * (1 + 0.25 * lift);
  cam.el += (el - cam.el) * k;
  cam.d += (d - cam.d) * k;
  for (const key of ['tx', 'ty', 'tz']) cam[key] += (tgt[key] - cam[key]) * k;
}
