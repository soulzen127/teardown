// 即時頁面：R N 1–5 換檔、油門滑桿、按住煞車、六個視角、五個顯示切換、拖曳旋轉、滾輪縮放。
// 沒人操作時，照 TOUR 腳本自動導覽（有游標點按鈕），任何點擊、拖曳、滾輪或按鍵就把控制權交給訪客；
// 安靜 25 秒後導覽重新開始。
import {warmComposer} from '../kit/warm.js';
import {createConsole, DISPLAY, VIEWS} from './console.js';
import {createDrive} from './drive.js';
import {createStage} from './stage.js';
import {flowSet} from './box.js';
import {DISPLAY0, DURATION, TOUR, VIEW_FN, clamp, sm, spotOfFor, tourCursor, wrap} from './script.js';

export {DURATION, TOUR};

const W = 1600;
const H = 900;
const IDLE = 25;
const D2R = Math.PI / 180;
const CSS = (top) => `
html,body{background:#e9ecef;overflow:hidden}
#app{position:absolute!important;inset:auto!important;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0}
#gl{touch-action:none;cursor:grab}
#gl.drag{cursor:grabbing}
.bt:hover{filter:brightness(.95)}
.hit{position:absolute;pointer-events:auto;cursor:ew-resize}
.tourchip{position:absolute;left:800px;top:96px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;height:26px;padding:0 13px;border:1px solid #dde2e7;border-radius:5px;background:rgba(250,251,252,.95);color:#1f2429;font:600 12px Inter,'PingFang TC','Microsoft JhengHei','Noto Sans TC','WenQuanYi Zen Hei',sans-serif;letter-spacing:1px;white-space:nowrap;cursor:pointer;pointer-events:auto}
.tourchip i{display:block;width:7px;height:7px;border-radius:50%;background:#e3562a}
.tourchip.on i{animation:blink 1.2s steps(2) infinite}
@keyframes blink{50%{opacity:.15}}
.turn{position:fixed;left:0;right:0;bottom:18px;text-align:center;font:600 13px/1.4 sans-serif;color:#7a848d;display:none}
@media (orientation:portrait) and (max-width:820px){.turn{display:block}}
`;

export function runLive() {
  const top = Number(document.body.dataset.top || 0);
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
  let scale = 1;
  const fit = () => {
    const h = innerHeight - top;
    scale = Math.min(innerWidth / W, h / H);
    app.style.transform = `translate(${(innerWidth - W * scale) / 2}px, ${top + (h - H * scale) / 2}px) scale(${scale})`;
    st.resize(W, H, clamp((devicePixelRatio || 1) * scale, 0.75, TIERS[tier].pr));
  };
  const applyTier = () => {
    const {pr, ...q} = TIERS[tier];
    st.setQuality(q);
    fit();
  };
  applyTier();
  addEventListener('resize', fit);
  const toStage = (cx, cy) => {
    const r = app.getBoundingClientRect();
    return [(cx - r.left) / scale, (cy - r.top) / scale];
  };
  const tourChip = document.createElement('div');
  tourChip.className = 'tourchip';
  ui.root.appendChild(tourChip);
  const note = document.createElement('div');
  note.className = 'turn';
  note.textContent = '把手機轉成橫向，可看到完整的控制台';
  document.body.appendChild(note);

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
    if (e.target !== tourChip) takeOver();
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
    const move = (e) => {
      const [x] = toStage(e.clientX, e.clientY);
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
    ui.root.appendChild(d);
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
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = {x: e.clientX, y: e.clientY};
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('drag');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    off.az -= ((e.clientX - drag.x) / scale) * 0.3;
    off.el = clamp(off.el + ((e.clientY - drag.y) / scale) * 0.2, -30, 60);
    drag = {x: e.clientX, y: e.clientY};
    lastInput = T;
  });
  const endDrag = () => {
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
    tgt.d *= off.k * (1 + 0.18 * eased('explode', 0.9));
    const k = 1 - Math.exp(-dt / 0.35);
    cam.az += wrap(tgt.az - cam.az) * k;
    for (const key of ['tx', 'ty', 'tz', 'el', 'd']) cam[key] += (tgt[key] - cam[key]) * k;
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
      {...cam, az: cam.az * D2R, el: cam.el * D2R, sx: 0, sy: -10},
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
    });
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
