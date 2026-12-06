// 即時頁面：R N 1–5 換檔、油門滑桿、按住煞車、六個視角、五個顯示切換、拖曳旋轉、滾輪（或雙指）縮放。
// 版面隨螢幕自適應：大螢幕是 1600 x 900 的整版控制台等比縮放；手機直式是上方 3D、下方可捲動的面板；
// 手機橫式是左方 3D、右側可捲動的面板。面板本身沿用同一套（console.js 的群組），只是換位置與縮放。
// 沒人操作時，照 TOUR 腳本自動導覽（有游標點按鈕），任何點擊、拖曳、滾輪或按鍵就把控制權交給訪客；
// 安靜 25 秒後導覽重新開始。
import {warmComposer} from '../kit/warm.js';
import {createConsole, DISPLAY, VIEWS} from './console.js';
import {createDrive} from './drive.js';
import {createStage} from './stage.js';
import {flowSet} from './box.js';
import {DISPLAY0, DURATION, TOUR, VIEW_FN, clamp, followCam, sm, spotOfFor, tourCursor} from './script.js';

export {DURATION, TOUR};

const W = 1600;
const H = 900;
const IDLE = 25;
const D2R = Math.PI / 180;
const CSS = (top) => `
html,body{background:#e9ecef;overflow:hidden}
#app{position:fixed!important;inset:auto!important;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0}
#gl{touch-action:none;cursor:grab}
#gl.drag{cursor:grabbing}
.bt:hover{filter:brightness(.95)}
.hit{position:absolute;pointer-events:auto;cursor:ew-resize}
.tourchip{position:absolute;left:800px;top:96px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;height:26px;padding:0 13px;border:1px solid #dde2e7;border-radius:5px;background:rgba(250,251,252,.95);color:#1f2429;font:600 12px Inter,'PingFang TC','Microsoft JhengHei','Noto Sans TC','WenQuanYi Zen Hei',sans-serif;letter-spacing:1px;white-space:nowrap;cursor:pointer;pointer-events:auto}
.tourchip i{display:block;width:7px;height:7px;border-radius:50%;background:#e3562a}
.tourchip.on i{animation:blink 1.2s steps(2) infinite}
@keyframes blink{50%{opacity:.15}}
.sheet{position:absolute;display:none;overflow-x:hidden;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;background:#e9ecef;pointer-events:auto;touch-action:pan-y;padding:10px}
.mob .sheet{display:block}
.mob.port .sheet{border-top:1px solid #dde2e7;box-shadow:0 -6px 16px rgba(40,60,80,.06)}
.mob.land .sheet{border-left:1px solid #dde2e7;box-shadow:-6px 0 16px rgba(40,60,80,.06)}
.panels{position:relative}
.mob .grp.flow{position:relative;width:auto;height:auto;transform:none!important;margin-bottom:10px}
.mob .path{position:relative;left:auto!important;top:auto!important;transform:none!important;flex-wrap:wrap;height:auto;white-space:normal;gap:5px 4px}
.mob .path b{padding:4px 8px;font-size:12px}
.mob .lab{padding:3px 7px 4px}
.mob .lab b{font-size:12px}
.mob .lab span,.mob .cur,.mob .ring{display:none}
.mhead{display:none;align-items:center;gap:10px;height:46px;background:rgba(233,236,239,.97);white-space:nowrap;overflow:hidden}
.mob .mhead{display:flex}
.mob.port .mhead{position:absolute;left:0;right:0;top:0;border-bottom:1px solid #dde2e7;padding:0 12px 0 0}
.mob.land .mhead{position:relative;margin:-10px -10px 10px;padding:0 10px 0 0;border-bottom:1px solid #dde2e7}
.mhead .lg{flex:none;width:52px;height:100%;background:#e3562a;display:flex;align-items:center;justify-content:center}
.mhead .tt{font:700 18px Inter,'PingFang TC','Microsoft JhengHei','Noto Sans TC','WenQuanYi Zen Hei',sans-serif;letter-spacing:.5px;color:#1f2429}
.mhead .tt span{color:#e3562a;font-weight:400}
.mhead .tt small{font-size:13px;font-weight:600}
.mhead .mt{margin-left:auto;font:700 20px 'JetBrains Mono',monospace;color:#e3562a}
.mhud{position:absolute;display:none;pointer-events:none;padding:6px 10px 7px;border:1px solid #dde2e7;border-radius:7px;background:rgba(250,251,252,.92);font-family:'JetBrains Mono',monospace;color:#1f2429;line-height:1}
.mob .mhud{display:flex;align-items:center;gap:10px}
.mhud b{font-size:30px;font-weight:700;min-width:22px;text-align:center}
.mhud div{display:flex;flex-direction:column;gap:3px;font-size:13px;font-weight:600}
.mhud small{font-size:9.5px;color:#7a848d;letter-spacing:1px;font-weight:500}
.mob .tourchip{font-size:11.5px;height:28px}
`;

export function runLive() {
  const top = Number(document.body.dataset.top || 0);
  // 手機瀏覽器不要自己縮放頁面：版面已經會跟著螢幕走，雙指捏合留給 3D 視窗縮放
  document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover');
  const style = document.createElement('style');
  style.textContent = CSS(top);
  document.head.appendChild(style);
  document.title = '手排變速箱 · 互動 3D 模擬器';
  document.documentElement.lang = 'zh-Hant';
  const app = document.getElementById('app');
  const canvas = document.createElement('canvas');
  canvas.id = 'gl';
  app.appendChild(canvas);
  const st = createStage({canvas});
  const ui = createConsole(app);
  const params = new URLSearchParams(location.search);

  // ------------------------------------------------------------ quality tiers
  const TIERS = [
    {samples: 8, ao: true, shadow: 4096, pr: 2},
    {samples: 4, ao: false, shadow: 2048, pr: 1.5},
    {samples: 2, ao: false, shadow: 1024, pr: 1},
  ];
  const light = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700;
  let tier = params.has('q') ? clamp(Number(params.get('q')), 0, 2) : light ? 2 : 0;
  const tourChip = document.createElement('div');
  tourChip.className = 'tourchip';
  ui.root.appendChild(tourChip);

  // ------------------------------------------------------------ responsive layout
  // 手機版的額外元件：精簡標題列、可捲動的面板區、3D 視窗左上角的小儀表
  const LOGO = `<svg width="34" height="20" viewBox="0 0 82 44"><g fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="M8 6v32M41 6v32M74 6v32M8 22h66"/></g></svg>`;
  const mhead = document.createElement('div');
  mhead.className = 'mhead';
  mhead.innerHTML = `<div class="lg">${LOGO}</div><div class="tt">手排變速箱 <span>/</span> <small>5 速 + 倒檔</small></div><div class="mt">5MT</div>`;
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  const panels = document.createElement('div');
  panels.className = 'panels';
  const mhud = document.createElement('div');
  mhud.className = 'mhud';
  mhud.innerHTML = '<b></b><div><span></span><small>KM/H</small></div><div><span></span><small>RPM</small></div>';
  const [hudG, hudV, hudR] = mhud.querySelectorAll('b, span');
  ui.root.appendChild(mhud);
  app.appendChild(sheet);
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:env(safe-area-inset-left);right:env(safe-area-inset-right);top:env(safe-area-inset-top);bottom:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  const G = ui.groups;
  // 觸控裝置：操作說明換成手勢
  if (matchMedia('(pointer: coarse)').matches) {
    const kbd = G.p04.el.querySelector('.kbd');
    if (kbd) kbd.innerHTML = '單指拖曳 3D 畫面旋轉 · 雙指捏合縮放<br>點按鈕換檔 · 煞車要按住';
  }
  const GROUP_ORDER = Object.keys(G);
  // 手機版面板順序：先放最常用的操作，再放讀數與表格
  const MOB_ORDER = ['p04', 'p05', 'p06', 'p03', 'p01', 'p02', 'p07'];
  const DESK_BOX = {l: 330, r: 1270, t: 100, b: 830, yMin: 178, yMax: 820, f: 1, sp: 48, lh: 42};
  const L = {mode: '', vr: {x: 0, y: 0, w: W, h: H}, labBox: DESK_BOX, camK: 1, sy: -10};
  let scale = 1;
  const fit = () => {
    const iw = innerWidth;
    const ih = innerHeight - top;
    const desk = iw >= 960 && Math.min(iw / W, ih / H) >= 0.6;
    const mode = desk ? 'desk' : ih > iw ? 'port' : 'land';
    const root = ui.root;
    app.classList.toggle('mob', !desk);
    app.classList.toggle('port', mode === 'port');
    app.classList.toggle('land', mode === 'land');
    if (desk) {
      scale = Math.min(iw / W, ih / H);
      app.style.width = app.style.height = '';
      app.style.transform = `translate(${(iw - W * scale) / 2}px, ${top + (ih - H * scale) / 2}px) scale(${scale})`;
      canvas.style.cssText = '';
      G.head.el.style.display = '';
      if (L.mode !== 'desk') {
        for (const k of GROUP_ORDER) {
          G[k].el.style.transform = '';
          G[k].el.classList.remove('flow');
          root.appendChild(G[k].el);
        }
        root.appendChild(tourChip);
        root.appendChild(mhud);
        ui.toast.style.left = ui.toast.style.top = '';
        tourChip.style.left = tourChip.style.top = '';
      }
      Object.assign(L, {mode, vr: {x: 0, y: 0, w: W, h: H}, labBox: DESK_BOX, camK: 1, sy: -10});
      st.resize(W, H, clamp((devicePixelRatio || 1) * scale, 0.75, TIERS[tier].pr));
      return;
    }
    scale = 1;
    const pr = probe.getBoundingClientRect();
    const inset = {l: pr.left, r: iw - pr.right, t: pr.top, b: innerHeight - pr.bottom};
    app.style.width = `${iw}px`;
    app.style.height = `${ih}px`;
    app.style.transform = `translate(0px, ${top}px)`;
    G.head.el.style.display = 'none';
    let vr;
    let sw;
    if (mode === 'port') {
      const hh = 46 + inset.t;
      mhead.style.height = `${hh}px`;
      mhead.style.paddingTop = `${inset.t}px`;
      app.insertBefore(mhead, sheet);
      const vh = Math.round(clamp((ih - hh) * 0.5, 220, iw * 1.15));
      vr = {x: 0, y: hh, w: iw, h: vh};
      sw = iw;
      Object.assign(sheet.style, {left: '0px', top: `${hh + vh}px`, width: `${iw}px`, height: `${ih - hh - vh}px`, paddingLeft: `${10 + inset.l}px`, paddingRight: `${10 + inset.r}px`, paddingBottom: `${10 + inset.b}px`});
    } else {
      sw = Math.round(clamp(iw * 0.36, 250, 340)) + inset.r;
      mhead.style.height = mhead.style.paddingTop = '';
      sheet.prepend(mhead);
      vr = {x: inset.l, y: 0, w: iw - sw - inset.l, h: ih};
      Object.assign(sheet.style, {left: `${iw - sw}px`, top: '0px', width: `${sw}px`, height: `${ih}px`, paddingLeft: '10px', paddingRight: `${10 + inset.r}px`, paddingBottom: `${10 + inset.b}px`});
    }
    // 面板：一欄或兩欄，依寬度等比縮放，每塊放進目前最短的那一欄
    const cw = sw - 20 - (mode === 'port' ? inset.l + inset.r : inset.r);
    const cols = cw >= 600 ? 2 : 1;
    const gap = 10;
    const k = Math.min(1.3, (cw - (cols - 1) * gap) / (292 * cols));
    const colY = new Array(cols).fill(0);
    G.path.el.classList.add('flow');
    if (G.path.el.parentNode !== sheet) sheet.insertBefore(G.path.el, sheet.firstChild === mhead ? mhead.nextSibling : sheet.firstChild);
    if (panels.parentNode !== sheet) sheet.appendChild(panels);
    for (const key of MOB_ORDER) {
      const {el: ge, rect: r} = G[key];
      let c = 0;
      for (let i = 1; i < cols; i++) if (colY[i] < colY[c]) c = i;
      const X = c * (292 * k + gap);
      const Y = colY[c];
      ge.style.transform = `translate(${X - r.x * k}px, ${Y - r.y * k}px) scale(${k})`;
      panels.appendChild(ge);
      colY[c] += r.h * k + gap;
    }
    panels.style.height = `${Math.max(...colY) - gap}px`;
    // 3D 視窗
    Object.assign(canvas.style, {inset: 'auto', left: `${vr.x}px`, top: `${vr.y}px`, width: `${vr.w}px`, height: `${vr.h}px`});
    G.labels.el.style.transform = `translate(${vr.x}px, ${vr.y}px)`;
    Object.assign(mhud.style, {left: `${vr.x + 10}px`, top: `${vr.y + 10}px`});
    Object.assign(ui.toast.style, {left: `${vr.x + vr.w / 2}px`, top: `${vr.y + 64}px`});
    Object.assign(tourChip.style, {left: `${vr.x + vr.w / 2}px`, top: `${vr.y + vr.h - 40}px`});
    // 視窗窄時把鏡頭拉遠，讓整個變速箱留在畫面內
    const a = vr.w / vr.h;
    const f = clamp(vr.h / 720, 0.5, 1);
    Object.assign(L, {
      mode,
      vr,
      labBox: {l: 0, r: vr.w, t: 0, b: vr.h, yMin: 100, yMax: vr.h - 50, f, sp: 30, lh: 24},
      camK: Math.max(0.9, 1.05 / a),
      sy: -10 * (vr.h / H),
    });
    // 手機的 3D 視窗本來就小，畫素比至少給到 1.5，免得高解析螢幕上糊掉
    st.resize(vr.w, vr.h, clamp(devicePixelRatio || 1, 0.75, Math.max(1.5, TIERS[tier].pr)));
  };
  const applyTier = () => {
    const {pr, ...q} = TIERS[tier];
    st.setQuality(q);
    fit();
  };
  applyTier();
  addEventListener('resize', fit);
  addEventListener('orientationchange', () => setTimeout(fit, 120));

  // ------------------------------------------------------------ state
  let T = 0;
  let drive = createDrive();
  let throttle = 0;
  let brake = 0;
  let view = 'hero';
  let viewAt0 = 0;
  let lastSync = 's12';
  let toast = null;
  const disp = Object.fromEntries(DISPLAY.map((k) => [k, {on: DISPLAY0[k], t: -9}]));
  const off = {az: 0, el: 0, k: 1};
  let snap = (drive.step(0), drive.snapshot());
  const cam = {...VIEW_FN.hero(0, snap)};
  let ring = {t: -9, x: 0, y: 0};
  const eased = (k, dur = 0.6) => {
    const d = disp[k];
    const x = sm((T - d.t) / dur);
    return d.on ? x : 1 - x;
  };
  const pulse = (k) => (ring = {t: T, x: ui.spots[k][0], y: ui.spots[k][1]});

  // ------------------------------------------------------------ actions（訪客與導覽共用）
  const act = (k) => {
    if (['R', 'N', '1', '2', '3', '4', '5'].includes(k)) {
      const r = drive.request(k);
      if (!r.ok) toast = {t: T, msg: r.msg};
    } else if (VIEWS.includes(k)) {
      view = k;
      viewAt0 = T;
      Object.assign(off, {az: 0, el: 0, k: 1});
    } else if (DISPLAY.includes(k)) {
      disp[k].on = disp[k].on ? 0 : 1;
      disp[k].t = T;
    }
  };

  // ------------------------------------------------------------ the tour
  const AP = {on: true, t0: 0, idx: 0, loop: -1};
  let lastInput = 0;
  const reset = () => {
    drive = createDrive();
    throttle = 0;
    brake = 0;
    view = 'hero';
    viewAt0 = T;
    for (const k of DISPLAY) disp[k] = {on: DISPLAY0[k], t: T - 9};
    Object.assign(off, {az: 0, el: 0, k: 1});
  };
  const startTour = () => {
    AP.on = true;
    AP.t0 = T;
    AP.idx = 0;
    AP.loop = -1;
  };
  const takeOver = () => {
    lastInput = T;
    AP.on = false;
  };
  tourChip.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    lastInput = T;
    if (AP.on) takeOver();
    else startTour();
  });
  addEventListener('pointerdown', (e) => {
    if (e.target === tourChip) return;
    // 在面板區捲動不算接手；按到按鈕或油門才算
    if (e.target.closest?.('.sheet') && !e.target.closest('.bt, .hit')) return;
    takeOver();
  });
  const spotOf = spotOfFor(ui);

  // ------------------------------------------------------------ controls
  for (const k of ['R', 'N', '1', '2', '3', '4', '5', ...VIEWS, ...DISPLAY])
    ui.btn[k].addEventListener('click', () => {
      takeOver();
      pulse(k);
      act(k);
    });
  ui.btn.brake.addEventListener('pointerdown', (e) => {
    takeOver();
    pulse('brake');
    brake = 1;
    ui.btn.brake.setPointerCapture(e.pointerId);
  });
  const brakeOff = () => (brake = 0);
  ui.btn.brake.addEventListener('pointerup', brakeOff);
  ui.btn.brake.addEventListener('pointercancel', brakeOff);
  {
    const {x: x0, w, y} = ui.TH;
    const d = document.createElement('div');
    d.className = 'hit';
    Object.assign(d.style, {left: `${x0 - 10}px`, top: `${y - 13}px`, width: `${w + 20}px`, height: '26px'});
    // 由這個觸控區自己的螢幕矩形換算，不管面板被搬到哪、縮放多少都對
    const move = (e) => {
      const r = d.getBoundingClientRect();
      const x = x0 - 10 + ((e.clientX - r.left) / r.width) * (w + 20);
      throttle = clamp((x - x0) / w, 0, 1);
      lastInput = T;
    };
    d.addEventListener('pointerdown', (e) => {
      takeOver();
      d.setPointerCapture(e.pointerId);
      const up = () => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      move(e);
    });
    G.p04.el.appendChild(d);
  }
  addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    const map = {r: 'R', n: 'N', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', l: 'labels', h: 'housing', f: 'flow', e: 'explode', o: 'orbit'};
    if (map[key]) ui.btn[map[key]].click();
    else if (key === ' ') {
      takeOver();
      brake = 1;
    } else if (key === 'arrowup') {
      takeOver();
      throttle = clamp(throttle + 0.1, 0, 1);
    } else if (key === 'arrowdown') {
      takeOver();
      throttle = clamp(throttle - 0.1, 0, 1);
    } else return;
    e.preventDefault();
  });
  addEventListener('keyup', (e) => {
    if (e.key === ' ') brake = 0;
  });
  // 拖曳旋轉；觸控時兩指捏合縮放
  let drag = null;
  const touches = new Map();
  let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => {
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    canvas.setPointerCapture(e.pointerId);
    if (touches.size === 2) {
      const [p, q] = [...touches.values()];
      pinch = Math.hypot(p[0] - q[0], p[1] - q[1]);
      drag = null;
      return;
    }
    drag = {x: e.clientX, y: e.clientY};
    canvas.classList.add('drag');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size === 2 && pinch) {
      const [p, q] = [...touches.values()];
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      off.k = clamp((off.k * pinch) / Math.max(1, d), 0.35, 2.4);
      pinch = d;
      lastInput = T;
      return;
    }
    if (!drag) return;
    off.az -= ((e.clientX - drag.x) / scale) * 0.3;
    off.el = clamp(off.el + ((e.clientY - drag.y) / scale) * 0.2, -30, 60);
    drag = {x: e.clientX, y: e.clientY};
    lastInput = T;
  });
  const endDrag = (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = 0;
    drag = null;
    canvas.classList.remove('drag');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      takeOver();
      off.k = clamp(off.k * Math.exp(e.deltaY * 0.0012), 0.35, 2.4);
    },
    {passive: false},
  );

  // ------------------------------------------------------------ the frame
  startTour();
  let last = performance.now();
  const perf = {n: 0, sum: 0, slow: 0, age: 0};
  const step = (dt, draw = true) => {
    T += dt;
    let cursor;
    if (AP.on) {
      const c = T - AP.t0;
      const loop = Math.floor(c / DURATION);
      const cyc = c - loop * DURATION;
      if (loop !== AP.loop) {
        // 每一圈從乾淨的狀態開始
        AP.loop = loop;
        AP.idx = 0;
        reset();
      }
      while (AP.idx < TOUR.length && TOUR[AP.idx][0] <= cyc) {
        const a = TOUR[AP.idx][1];
        if (typeof a === 'string') act(a);
        else if ('thr' in a) throttle = a.thr;
        else brake = a.brake;
        AP.idx++;
      }
      cursor = tourCursor(cyc, spotOf);
    } else {
      if (T - lastInput > IDLE) startTour();
      const rk = Math.max(0, 1 - (T - ring.t) / 0.55);
      cursor = {x: -99, y: -99, press: false, ring: rk, ringX: ring.x, ringY: ring.y};
    }

    // 物理：小步長積分
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < n; i++) drive.step(dt / n, {throttle, brake});
    snap = drive.snapshot();
    if (snap.activeSync) lastSync = snap.activeSync;
    snap.activeSync = snap.activeSync ?? lastSync;

    const since = T - viewAt0;
    const tgt = VIEW_FN[view](since, snap);
    tgt.az += off.az + (disp.orbit.on ? 10 * (T - disp.orbit.t) : 0);
    tgt.el = clamp(tgt.el + off.el, -25, 85);
    tgt.d *= off.k * L.camK * (1 + 0.18 * eased('explode', 0.9));
    followCam(cam, tgt, dt);
    if (!draw) return;
    const flowK = eased('flow');
    const flow = flowK > 0.01 && !snap.shifting ? flowSet(snap.gear) : null;
    st.frame(
      {
        th: snap.th,
        sleeves: snap.sleeves,
        lever: snap.lever,
        clutch: snap.clutch,
        syncing: snap.syncing,
        explode: eased('explode', 0.9),
        housing: eased('housing') * 0.9,
        flow,
        flowK,
        pulse: Math.sin(T * 5),
      },
      {...cam, az: cam.az * D2R, el: cam.el * D2R, sx: 0, sy: L.sy},
    );
    ui.update({
      T,
      snap,
      lastSync,
      view,
      display: Object.fromEntries(DISPLAY.map((x) => [x, disp[x].on])),
      labels: eased('labels', 0.5) * sm((since - 0.6) / 0.6) * (1 - eased('explode', 0.4)) * (view === 'end' ? 0 : 1),
      project: (key) => st.project(st.box.anchor(key)),
      throttle,
      brake,
      toast,
      cursor,
      labBox: L.labBox,
    });
    if (L.mode !== 'desk') {
      hudG.textContent = snap.gear;
      hudG.style.color = snap.shifting ? '#7a848d' : snap.gear === 'N' ? '#1f2429' : '#e3562a';
      hudV.textContent = Math.abs(snap.kmh) < 0.5 ? '0' : (snap.kmh < 0 ? '−' : '') + Math.abs(snap.kmh).toFixed(0);
      hudR.textContent = Math.round(snap.nEng);
    }
    if (tourChip.classList.contains('on') !== AP.on || !tourChip.firstChild) {
      tourChip.classList.toggle('on', AP.on);
      tourChip.innerHTML = AP.on ? '<i></i>自動導覽中 · 點一下接手操作' : '▶ 繼續自動導覽';
    }
  };
  const frame = (now) => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (tier < TIERS.length - 1) {
      perf.age += dt;
      if (perf.age > 0.6) {
        perf.sum += dt;
        perf.n++;
        if (perf.sum >= 0.5 && perf.n >= 6) {
          perf.slow = perf.sum / perf.n > 0.022 ? perf.slow + 1 : 0;
          perf.sum = 0;
          perf.n = 0;
          if (perf.slow >= (perf.age < 6 ? 1 : 2)) {
            tier++;
            applyTier();
            Object.assign(perf, {age: 0, slow: 0});
          }
        }
      }
    }
    step(dt);
    if (!window.SIM_SHOWN) {
      window.SIM_SHOWN = true;
      dispatchEvent(new Event('simframe'));
    }
    if (!window.LIVE.held) requestAnimationFrame(frame);
  };
  // 檢查用：?hold 時不自己跑，由 LIVE.advance(秒) 推進
  window.LIVE = {
    st,
    held: params.has('hold'),
    advance(sec, fps = 30) {
      const n = Math.round(sec * fps);
      for (let i = 0; i < n; i++) step(1 / fps, i === n - 1);
    },
    act,
    takeOver,
    startTour,
    get snap() {
      return snap;
    },
    get T() {
      return T;
    },
    get tier() {
      return tier;
    },
  };
  warmComposer(st.renderer, st.composer, st.scene, st.camera).then(() => {
    last = performance.now();
    requestAnimationFrame(frame);
  });
}
