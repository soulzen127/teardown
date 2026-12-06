// 車子與換檔的即時模型。輸入：油門 0..1、煞車、換檔請求。狀態：車速、引擎轉速、輸入軸轉速、
// 換檔進度。每一格 step(dt) 後，snapshot() 給出畫面需要的一切（姿態、轉速、同步器 Δrpm）。
import {CAR, FWD, GEARS, PH, SHIFT, outRpmOf, ratio, seg, shiftPose, speeds, phaseOf} from './trans.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const approach = (x, target, dt, tau) => x + (target - x) * (1 - Math.exp(-dt / tau));

export function createDrive() {
  const S = {
    gear: 'N', // 已嚙合（或換檔中的目標）
    from: 'N',
    shiftT: Infinity,
    v: 0, // m/s，負 = 倒車
    nEng: CAR.idle,
    nIn: CAR.idle,
    th: {engine: 0, input: 0, output: 0},
    clutch: 1,
    slip: false,
    limiter: false,
    nSync0: 0,
    nEng0: 0,
    dHist: [], // 同步器 Δrpm 的歷史
  };
  const shifting = () => S.shiftT < SHIFT;

  /** 請求換到 g；回傳 {ok, msg} */
  const request = (g) => {
    if (shifting()) return {ok: false, msg: '換檔中…'};
    if (g === S.gear) return {ok: true};
    const kmh = Math.abs(S.v) * 3.6;
    if (g === 'R' && S.v > 0.4) return {ok: false, msg: `車速 ${kmh.toFixed(0)} km/h 仍在前進，請先停車再入倒檔`};
    if (FWD.includes(g) && S.v < -0.4) return {ok: false, msg: '車子還在倒退，請先停車再入前進檔'};
    if (g !== 'N') {
      const n = outRpmOf(S.v) * ratio(g);
      if (n > CAR.redline + 200) return {ok: false, msg: `降到 ${g} 檔引擎會到 ${Math.round(n)} rpm，超過紅線`};
    }
    S.from = S.gear;
    S.gear = g;
    S.shiftT = 0;
    S.nEng0 = S.nEng;
    return {ok: true};
  };

  const step = (dt, {throttle = 0, brake = 0} = {}) => {
    const nOut = outRpmOf(S.v);
    let drive = 0; // 推力造成的加速度 m/s²
    S.limiter = false;
    if (shifting()) {
      const t0 = S.shiftT;
      S.shiftT += dt;
      const t = S.shiftT;
      const to = S.gear;
      const nT = to === 'N' ? CAR.idle + throttle * 2500 : Math.max(0, nOut * ratio(to));
      // 腳：踩離合後補油門對轉速
      const want = to === 'N' ? CAR.idle : Math.max(CAR.idle, nT);
      S.nEng = lerp(S.nEng0, want, seg(t, [PH.clutchIn[1], PH.clutchOut[0]]));
      // 輸入軸：離合器分離後自由滑行，同步段由鎖環摩擦帶到目標轉速，嚙合後跟著輸出軸
      if (t < PH.clutchIn[1]) S.nIn = lerp(S.nIn, S.nEng, S.clutch);
      else if (t < PH.sync[0]) S.nIn *= Math.exp(-dt / 2.5);
      if (t0 < PH.sync[0] && t >= PH.sync[0]) S.nSync0 = S.nIn;
      if (t >= PH.sync[0] && t < PH.engage[0]) S.nIn = to === 'N' ? S.nIn * Math.exp(-dt / 2.5) : lerp(S.nSync0, nT, seg(t, PH.sync));
      if (t >= PH.engage[0]) S.nIn = to === 'N' ? lerp(S.nIn, S.nEng, seg(t, PH.clutchOut)) : nT;
      if (t >= SHIFT) {
        S.shiftT = Infinity;
        S.from = S.gear;
      }
    } else if (S.gear === 'N') {
      S.nEng = approach(S.nEng, CAR.idle + throttle * 4800, dt, 0.35);
      if (S.nEng > CAR.redline) S.nEng = CAR.redline;
      S.nIn = S.nEng;
    } else {
      const r = ratio(S.gear);
      const nWheel = nOut * r; // 輪子要求的輸入軸轉速
      const force = (CAR.torque * Math.abs(r) * CAR.final * CAR.eta) / CAR.tyreR / CAR.mass;
      S.slip = nWheel < CAR.idle + 50;
      let thr = throttle;
      if (!S.slip && nWheel >= CAR.redline) {
        thr = 0;
        S.limiter = true;
      }
      if (S.slip) {
        // 起步：半離合，引擎稍微拉高轉速，扭力照樣傳過去
        S.nEng = approach(S.nEng, CAR.idle + thr * 1400, dt, 0.25);
        drive = thr * force * 0.9;
      } else {
        S.nEng = nWheel;
        drive = thr * force - (1 - thr) * 0.35 * Math.abs(r) * 0.4; // 不踩油門時有引擎煞車
      }
      if (r < 0) drive = -drive;
      S.nIn = Math.max(0, nWheel);
    }
    // 車：阻力、煞車
    const resist = (0.13 + 0.00038 * S.v * S.v + brake * 7.5) * dt;
    let v = S.v + drive * dt;
    v = Math.abs(v) <= resist ? 0 : v - Math.sign(v) * resist;
    // 起步前不倒溜
    if (S.gear !== 'R' && v < 0 && S.v >= 0 && !shifting() && S.gear !== 'N') v = 0;
    if (S.gear === 'R' && !shifting() && v > 0 && S.v <= 0) v = 0;
    S.v = v;
    if (!shifting() && S.gear !== 'N') {
      // 在檔：輸入軸由輪子帶著走，和車速同一格更新
      const nWheel = outRpmOf(S.v) * ratio(S.gear);
      S.nIn = Math.max(0, nWheel);
      if (!S.slip) S.nEng = Math.max(CAR.idle, nWheel);
    }

    const pose = shifting() ? shiftPose(S.from, S.gear, S.shiftT) : shiftPose(S.gear, S.gear, Infinity);
    if (!shifting()) {
      // 停在檔位：只有自己的套筒在嚙合位置
      for (const k in pose.sleeves) pose.sleeves[k] = 0;
      if (GEARS[S.gear]) pose.sleeves[GEARS[S.gear].sync] = GEARS[S.gear].dir;
      pose.lever.z = GEARS[S.gear] ? GEARS[S.gear].dir : 0;
      pose.syncing = 0;
    }
    S.clutch = shifting() ? pose.clutch : S.gear !== 'N' && S.slip ? (throttle > 0.02 ? 0.55 : 0) : 1;
    S.th.engine = (S.th.engine + (S.nEng / 60) * TAU * dt) % (TAU * 1000);
    S.th.input = (S.th.input + (S.nIn / 60) * TAU * dt) % (TAU * 37 * 100);
    S.th.output = (S.th.output + (outRpmOf(S.v) / 60) * TAU * dt) % (TAU * 1000);
    S.pose = pose;
  };

  /** 給畫面用：所有數字都從這裡讀 */
  const snapshot = () => {
    const nOut = outRpmOf(S.v);
    const sp = speeds(S.nIn, nOut);
    const sh = shifting();
    const to = S.gear;
    const target = sh ? to : S.gear;
    const Gt = GEARS[target];
    const dRpm = Gt ? sp.main[target] - nOut : 0;
    const syncing = {s12: 0, s34: 0, s5r: 0};
    if (sh && Gt && S.pose.syncing) syncing[Gt.sync] = 1;
    return {
      gear: S.gear,
      from: S.from,
      shifting: sh,
      shiftT: sh ? S.shiftT : null,
      phase: sh ? phaseOf(S.shiftT) : null,
      kmh: S.v * 3.6,
      nEng: S.nEng,
      sp,
      dRpm,
      activeSync: Gt ? Gt.sync : null,
      syncing,
      clutch: S.clutch,
      slip: !sh && S.gear !== 'N' && S.slip,
      limiter: S.limiter,
      th: S.th,
      sleeves: S.pose.sleeves,
      lever: S.pose.lever,
      ratio: ratio(S.gear),
    };
  };
  return {S, request, step, snapshot, shifting};
}

export {clamp};
