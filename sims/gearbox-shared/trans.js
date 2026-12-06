// 手排變速箱的數學：5 速 + 倒檔，常嚙合副軸式（輸入軸、副軸、輸出軸三軸），鎖環同步器。
// 單位：公尺、rpm。沒有 three.js。所有面板數字與零件姿態都從這裡算出，畫面上不會有互相矛盾的數字。
//
// 檢查一次：模數 3 mm，每一對前進檔的齒數和都是 60 → 中心距 = 3 × 60 / 2 = 90 mm，和副軸到主軸的距離一致。
// 1 檔齒比 = (37/23) × (40/20) = 3.217。

export const MOD = 0.003; // 模數 (m)
export const CD = 0.09; // 主軸到副軸中心距 (m) = MOD * 60 / 2
export const HEAD = {zi: 23, zc: 37}; // 輸入軸主動齒輪 / 副軸常嚙合齒輪
export const HELIX = (25 * Math.PI) / 180; // 前進檔為斜齒輪；倒檔為直齒（倒車時那個嗚嗚聲）

// 軸向位置：同步器中心，齒輪與它相距 31 mm（齒寬 18 + 結合齒圈 8 + 間隙 3 + 套筒半寬 11 的一半之和）
export const FACE = 0.018;
export const SYNC_W = 0.022;
export const TRAVEL = 0.010; // 套筒行程
const S34 = -0.12;
const S12 = S34 + 0.086;
const S5R = S12 + 0.086;
export const SYNC = {
  s34: {z: S34, lo: '4', hi: '3', name: '3-4 同步器'},
  s12: {z: S12, lo: '2', hi: '1', name: '1-2 同步器'},
  s5r: {z: S5R, lo: 'R', hi: '5', name: '5-R 同步器'},
};
// 每一檔：副軸齒數 zc、主軸齒數 zm、軸向位置 z、所屬同步器、套筒方向 (+1 = 往 +z)
export const GEARS = {
  1: {zc: 20, zm: 40, z: S12 + 0.031, sync: 's12', dir: 1},
  2: {zc: 28, zm: 32, z: S12 - 0.031, sync: 's12', dir: -1},
  3: {zc: 33, zm: 27, z: S34 + 0.031, sync: 's34', dir: 1},
  4: {zc: null, zm: null, z: S34 - 0.031, sync: 's34', dir: -1}, // 直接檔：套筒把輸入軸齒輪鎖上輸出軸
  5: {zc: 40, zm: 20, z: S5R + 0.031, sync: 's5r', dir: 1},
  R: {zc: 15, zm: 34, zi: 18, z: S5R - 0.031, sync: 's5r', dir: -1},
};
export const ORDER = ['R', 'N', '1', '2', '3', '4', '5'];
export const FWD = ['1', '2', '3', '4', '5'];

const K = HEAD.zc / HEAD.zi; // 1.6087：輸入軸 → 副軸
/** 齒比（輸入 rpm / 輸出 rpm）；倒檔為負，N 為 0 */
export const ratio = (g) => {
  if (g === 'N') return 0;
  if (g === '4') return 1;
  const G = GEARS[g];
  const r = K * (G.zm / G.zc);
  return g === 'R' ? -r : r;
};

// 倒檔惰輪的位置：同時與副軸 15T、主軸 34T 嚙合，兩圓交點
const rp = (z) => (MOD * z) / 2;
export const IDLER = (() => {
  const G = GEARS.R;
  const a = rp(G.zm) + rp(G.zi); // 到主軸
  const b = rp(G.zc) + rp(G.zi); // 到副軸 (0, -CD)
  const y = (b * b - a * a - CD * CD) / (2 * CD);
  const x = Math.sqrt(a * a - y * y);
  return {x, y, z: G.z};
})();

// 車輛：205/55 R16，終傳比 3.909，最大扭力 200 N·m，1300 kg
export const CAR = {tyreR: 0.316, final: 3.909, torque: 200, mass: 1300, idle: 850, redline: 6800, eta: 0.9};
/** 輸出軸 rpm → 車速 km/h */
export const kmh = (outRpm) => ((outRpm / CAR.final) * 2 * Math.PI * CAR.tyreR * 60) / 1000;
/** 車速 m/s → 輸出軸 rpm */
export const outRpmOf = (v) => (v / (2 * Math.PI * CAR.tyreR)) * 60 * CAR.final;

/** 各軸／各齒輪的轉速 (rpm)，由輸入軸與輸出軸轉速推出 */
export function speeds(nin, nout) {
  const nc = -nin / K; // 副軸反向
  const main = {};
  for (const g of ['1', '2', '3', '5']) main[g] = -nc * (GEARS[g].zc / GEARS[g].zm);
  main['4'] = nin;
  const nid = -nc * (GEARS.R.zc / GEARS.R.zi);
  main.R = -nid * (GEARS.R.zi / GEARS.R.zm);
  return {nin, nc, nout, nid, main};
}

// ------------------------------------------------------------ 換檔時序（相位 0..1 的總長 SHIFT 秒）
export const SHIFT = 1.4;
// 每段的起訖（以秒）
export const PH = {clutchIn: [0, 0.22], out: [0.22, 0.46], select: [0.46, 0.62], sync: [0.62, 0.94], engage: [0.94, 1.12], clutchOut: [1.12, 1.4]};
export const PH_LABEL = [
  ['clutchIn', '踩離合'],
  ['out', '退檔'],
  ['select', '選檔'],
  ['sync', '同步'],
  ['engage', '嚙合'],
  ['clutchOut', '放離合'],
];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (x) => {
  const u = clamp(x, 0, 1);
  return u * u * (3 - 2 * u);
};
export const seg = (t, [a, b]) => sm((t - a) / (b - a));
export const phaseOf = (t) => {
  for (const [k] of PH_LABEL) if (t < PH[k][1]) return k;
  return 'done';
};

/**
 * 某一刻的套筒位置（-1..1，正 = 往 +z）、選檔軌、離合器結合度、同步器是否在摩擦。
 * from / to 是檔位；t 是換檔開始後的秒數（不在換檔中時 t = Infinity）。
 */
export function shiftPose(from, to, t) {
  const sleeves = {s34: 0, s12: 0, s5r: 0};
  const fromG = GEARS[from];
  const toG = GEARS[to];
  const out = seg(t, PH.out);
  if (fromG) sleeves[fromG.sync] = fromG.dir * (1 - out);
  let syncing = 0;
  if (toG) {
    // 同步段：套筒推到鎖環（行程的 55%）並停在那裡摩擦；嚙合段：滑過鎖環咬上結合齒
    const k = 0.55 * seg(t, PH.sync) + 0.45 * seg(t, PH.engage);
    sleeves[toG.sync] += toG.dir * k;
    syncing = t >= PH.sync[0] && t < PH.engage[0] ? 1 : 0;
  }
  const clutch = t < PH.clutchOut[0] ? 1 - seg(t, PH.clutchIn) : seg(t, PH.clutchOut);
  // 排檔桿：x 選軌，z 進退
  const rail = (g) => (g === 'N' ? 's34' : GEARS[g].sync);
  const railX = {s12: -1, s34: 0, s5r: 1};
  const gx0 = from === 'N' ? railX[rail(to)] ?? 0 : railX[rail(from)];
  const gx1 = to === 'N' ? 0 : railX[rail(to)];
  const lx = gx0 + (gx1 - gx0) * seg(t, PH.select);
  const lz = fromG && out < 1 ? fromG.dir * (1 - out) : toG ? toG.dir * (0.55 * seg(t, PH.sync) + 0.45 * seg(t, PH.engage)) : 0;
  return {sleeves, syncing, clutch, lever: {x: lx, z: lz}};
}
