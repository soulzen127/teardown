// 控制台，排在 1600 x 900 的畫布上：標題列、01 檔位（H 檔位圖、換檔六步）、02 轉速、03 同步器（套筒位置、Δrpm 曲線、
// 離合器）、04 排檔（R N 1–5、油門、煞車）、05 視角、06 顯示、07 齒比表、底部的動力路徑、零件標籤與引線。
// update(s) 每一格從同一份狀態重畫。
import {CAR, FWD, GEARS, HEAD, PH_LABEL, SYNC, kmh, ratio} from './trans.js';

export const C = {ink: '#1f2429', mute: '#7a848d', faint: '#cbd2d8', line: '#dde2e7', panel: 'rgba(250,251,252,.95)', or: '#e3562a', blue: '#3c79a8', green: '#2f9e6b', track: '#e8ecef'};
export const VIEWS = ['hero', 'side', 'top', 'end', 'sync', 'idler'];
export const VIEW_LABEL = {hero: '整體', side: '側面', top: '俯視', end: '端面', sync: '同步器', idler: '倒檔惰輪'};
export const DISPLAY = ['labels', 'housing', 'flow', 'explode', 'orbit'];
export const DISPLAY_LABEL = {labels: '標籤', housing: '外殼', flow: '動力流', explode: '爆炸圖', orbit: '自轉'};
const GEAR_NAME = {N: '空檔', R: '倒檔', 1: '1 檔', 2: '2 檔', 3: '3 檔', 4: '4 檔 · 直結', 5: '5 檔 · 超速'};
const SANS = "Inter,'PingFang TC','Microsoft JhengHei','Noto Sans TC','WenQuanYi Zen Hei',system-ui,sans-serif";
const MONO = "'JetBrains Mono',ui-monospace,'WenQuanYi Zen Hei Mono',monospace";

const CSS = `
#app{font-family:${SANS};color:${C.ink};-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
.ui{position:absolute;inset:0;pointer-events:none}
.grp{position:absolute;left:0;top:0;width:1600px;height:0;transform-origin:0 0;pointer-events:none}
.mo{font-family:${MONO}}
.cp{position:absolute;background:${C.panel};border:1px solid ${C.line};border-radius:8px;box-shadow:0 2px 12px rgba(40,60,80,.07)}
.ph{position:absolute;display:flex;align-items:center;gap:9px;font:700 13px ${SANS};letter-spacing:1.5px}
.ph i{display:block;width:3px;height:14px;background:${C.or}}
.pn{position:absolute;font:500 11px ${MONO};color:${C.mute};letter-spacing:1px}
.sm{font:500 12px ${SANS};letter-spacing:1px;color:${C.mute};white-space:nowrap}
.bt{position:absolute;display:flex;align-items:center;justify-content:center;border:1px solid ${C.faint};border-radius:6px;background:#fff;font:600 13px ${SANS};letter-spacing:1px;color:${C.ink};white-space:nowrap;transition:background .15s,color .15s,border-color .15s}
.bt.on{background:${C.ink};color:#fff;border-color:${C.ink}}
.bt.gr{font:700 17px ${MONO}}
.bt.gr.on{background:${C.or};border-color:${C.or}}
.bt.dis{opacity:.4}
.chip{position:absolute;height:22px;display:flex;align-items:center;justify-content:center;border-radius:4px;font:600 11.5px ${SANS};color:${C.mute};background:${C.track}}
.chip.on{background:${C.or};color:#fff}
.chip.done{background:#f6d8cc;color:${C.or}}
.tbl{position:absolute;font:500 12.5px ${MONO};display:flex;align-items:center;height:26px;border-radius:4px}
.tbl span{display:block;text-align:right}
.tbl.on{background:${C.or};color:#fff}
.path{position:absolute;display:flex;align-items:center;gap:6px;height:34px;white-space:nowrap}
.path b{display:block;padding:5px 10px;border-radius:5px;font:600 13px ${SANS};background:#fff;border:1px solid ${C.line}}
.path b.hl{background:${C.or};color:#fff;border-color:${C.or}}
.path i{font-style:normal;color:${C.mute};font:600 13px ${MONO}}
.lab{position:absolute;white-space:nowrap;transform:translate(-50%,-100%);padding:4px 9px 5px;border-radius:5px;background:rgba(255,255,255,.92);border:1px solid ${C.line}}
.lab b{display:flex;align-items:center;gap:6px;font:700 13.5px ${SANS};letter-spacing:.5px}
.lab b i{display:block;width:7px;height:7px;background:${C.or};border-radius:1px}
.lab span{display:block;font:500 11px ${MONO};color:${C.mute};margin-top:1px}
.toast{position:absolute;left:800px;top:128px;transform:translateX(-50%);padding:8px 16px;border-radius:6px;background:${C.ink};color:#fff;font:600 14px ${SANS};opacity:0;transition:opacity .25s}
.cur{position:absolute;left:0;top:0;z-index:50;filter:drop-shadow(0 1px 2px rgba(0,0,0,.3))}
.ring{position:absolute;width:38px;height:38px;margin:-19px 0 0 -19px;border-radius:50%;border:2px solid ${C.or};opacity:0;z-index:49}
`;
const el = (h) => {
  const d = document.createElement('div');
  d.innerHTML = h.trim();
  return d.firstElementChild;
};
const svgNS = 'http://www.w3.org/2000/svg';

export function createConsole(app) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const ui = el(`<div class="ui"></div>`);
  app.appendChild(ui);
  // 每一塊（標題列、各面板、動力路徑、標籤、提示）各自一個群組：群組內用 1600 x 900 的座標，
  // 桌機時群組不動；手機版只要給群組一個 translate + scale，就能把整塊面板搬到別的位置。
  const groups = {};
  let g = ui;
  const group = (name, rect) => {
    g = el(`<div class="grp"></div>`);
    ui.appendChild(g);
    groups[name] = {el: g, rect};
  };
  const add = (h) => {
    const n = el(h);
    g.appendChild(n);
    return n;
  };
  const panel = (x, y, w, h, title, n) => {
    group('p' + n, {x, y, w, h});
    add(`<div class="cp" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"></div>`);
    add(`<div class="ph" style="left:${x + 16}px;top:${y + 14}px"><i></i>${title}</div>`);
    add(`<div class="pn" style="right:${1600 - x - w + 16}px;top:${y + 16}px">${n}</div>`);
  };
  const btn = {};
  const spots = {};
  const button = (key, x, y, w, h, label, cls = '') => {
    const b = add(`<div class="bt ${cls}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${label}</div>`);
    b.style.pointerEvents = 'auto';
    b.style.cursor = 'pointer';
    btn[key] = b;
    spots[key] = [x + w / 2, y + h / 2];
    return b;
  };

  // ------------------------------------------------------------ header
  group('head', {x: 0, y: 0, w: 1600, h: 86});
  add(`<div style="position:absolute;left:0;top:0;width:1600px;height:86px;background:linear-gradient(rgba(233,236,239,.96) 70%,rgba(233,236,239,0))"></div>`);
  add(`<div style="position:absolute;left:0;top:0;width:150px;height:84px;background:${C.or}"></div>`);
  add(`<svg style="position:absolute;left:34px;top:20px" width="82" height="44"><g fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"><path d="M8 6v32M41 6v32M74 6v32M8 22h66"/></g><g fill="#fff"><circle cx="8" cy="6" r="4"/><circle cx="41" cy="38" r="4"/><circle cx="74" cy="6" r="4"/></g></svg>`);
  add(`<div class="sm" style="position:absolute;left:174px;top:17px;letter-spacing:3px">MANUAL TRANSMISSION · 動力傳動</div>`);
  add(`<div style="position:absolute;left:172px;top:35px;font-size:32px;font-weight:700;letter-spacing:1px;line-height:1">手排變速箱 <span style="color:${C.or};font-weight:400">/</span> <span style="font-size:22px;font-weight:600">5 速 + 倒檔</span></div>`);
  add(`<div class="mo" style="position:absolute;left:174px;top:72px;font-size:11.5px;letter-spacing:2px;color:#5d6771">常嚙合副軸式 · 鎖環同步器 · 斜齒輪</div>`);
  add(`<div class="sm" style="position:absolute;left:1050px;top:24px;line-height:19px;text-align:right;width:300px">模數 3 mm · 中心距 90 mm<br>205/55 R16 · 終傳比 3.909</div>`);
  add(`<div class="mo" style="position:absolute;left:1372px;top:22px;color:${C.or};font-size:38px;font-weight:700;letter-spacing:-1px;line-height:1">5MT</div>`);
  add(`<div style="position:absolute;left:1478px;top:22px;width:1px;height:40px;background:${C.faint}"></div>`);
  add(`<div class="sm" style="position:absolute;left:1492px;top:21px;line-height:14px;letter-spacing:2px;font-size:11px">踩<br>換<br>放</div>`);

  // ------------------------------------------------------------ 01 gear
  panel(28, 104, 292, 270, '檔位', '01');
  const gBig = add(`<div class="mo" style="position:absolute;left:42px;top:132px;width:96px;font-size:92px;font-weight:700;line-height:1;text-align:center"></div>`);
  const gName = add(`<div style="position:absolute;left:44px;top:232px;font-size:17px;font-weight:700"></div>`);
  const gRatio = add(`<div class="mo" style="position:absolute;left:44px;top:256px;font-size:14px;color:${C.mute}"></div>`);
  const gState = add(`<div style="position:absolute;left:44px;top:280px;font-size:13px;font-weight:600"></div>`);
  // H 檔位圖
  const hx = (r) => 196 + r * 44; // r = -1, 0, 1 → 1-2, 3-4, 5-R 軌
  const H = add(`<svg style="position:absolute;left:0;top:0;overflow:visible" width="1" height="1"></svg>`);
  {
    let s = `<path d="M${hx(-1)} 150V242M${hx(0)} 150V242M${hx(1)} 150V242M${hx(-1)} 196H${hx(1)}" stroke="${C.track}" stroke-width="12" stroke-linecap="round" fill="none"/>`;
    const lab = {'1': [-1, 1], '2': [-1, -1], '3': [0, 1], '4': [0, -1], '5': [1, 1], R: [1, -1]};
    for (const [g, [r, d]] of Object.entries(lab)) s += `<text data-g="${g}" x="${hx(r)}" y="${d > 0 ? 140 : 262}" text-anchor="middle" font-family="${MONO.replace(/"/g, '')}" font-size="15" font-weight="700" fill="${C.mute}">${g}</text>`;
    s += `<circle data-dot r="8" fill="${C.ink}" stroke="#fff" stroke-width="2.5"/>`;
    H.innerHTML = s;
  }
  const hDot = H.querySelector('[data-dot]');
  const hLabs = [...H.querySelectorAll('[data-g]')];
  // 換檔六步
  const chips = PH_LABEL.map(([k, name], i) => [k, add(`<div class="chip" style="left:${42 + i * 45}px;top:${334}px;width:42px">${name}</div>`)]);
  add(`<div class="sm" style="position:absolute;left:42px;top:312px;font-size:11px">換檔順序</div>`);

  // ------------------------------------------------------------ 02 speeds
  panel(28, 388, 292, 236, '轉速', '02');
  const vBig = add(`<div class="mo" style="position:absolute;left:42px;top:420px;font-size:40px;font-weight:700;line-height:1"></div>`);
  add(`<div class="sm" style="position:absolute;left:44px;top:466px">車速 km/h</div>`);
  const tach = add(`<svg style="position:absolute;left:172px;top:414px" width="134" height="70"></svg>`);
  const barRows = [
    ['nEng', '引擎', 7000],
    ['nin', '輸入軸', 7000],
    ['nc', '副軸', 4500],
    ['nout', '輸出軸', 7000],
  ].map(([k, name, max], i) => {
    const y = 498 + i * 30;
    add(`<div class="sm" style="position:absolute;left:42px;top:${y}px;font-size:12.5px;color:${C.ink}">${name}</div>`);
    add(`<div style="position:absolute;left:104px;top:${y + 7}px;width:116px;height:5px;background:${C.track};border-radius:3px"></div>`);
    const f = add(`<div style="position:absolute;left:104px;top:${y + 7}px;height:5px;background:${C.blue};border-radius:3px"></div>`);
    const v = add(`<div class="mo" style="position:absolute;right:${1600 - 306}px;top:${y - 1}px;font-size:13px;font-weight:600"></div>`);
    return {k, max, f, v};
  });

  // ------------------------------------------------------------ 03 synchro
  panel(28, 638, 292, 236, '同步器', '03');
  const syName = add(`<div style="position:absolute;left:42px;top:668px;font-size:15px;font-weight:700"></div>`);
  const sySub = add(`<div class="sm" style="position:absolute;left:42px;top:690px;font-size:11.5px"></div>`);
  const sleeveBar = add(`<svg style="position:absolute;left:42px;top:714px" width="264" height="34"></svg>`);
  add(`<div class="sm" style="position:absolute;left:42px;top:756px;font-size:11.5px">轉速差 Δrpm（套筒 vs 目標齒輪）</div>`);
  const dBig = add(`<div class="mo" style="position:absolute;left:220px;top:752px;width:86px;text-align:right;font-size:16px;font-weight:700"></div>`);
  const dChart = add(`<svg style="position:absolute;left:42px;top:778px" width="264" height="60"></svg>`);
  add(`<div class="sm" style="position:absolute;left:42px;top:846px;font-size:11.5px">離合器</div>`);
  add(`<div style="position:absolute;left:104px;top:853px;width:150px;height:5px;background:${C.track};border-radius:3px"></div>`);
  const clF = add(`<div style="position:absolute;left:104px;top:853px;height:5px;background:${C.ink};border-radius:3px"></div>`);
  const clV = add(`<div class="mo" style="position:absolute;right:${1600 - 306}px;top:845px;font-size:12px;font-weight:600"></div>`);

  // ------------------------------------------------------------ 04 shift
  panel(1280, 104, 292, 206, '排檔', '04');
  const gx = 1296;
  ['R', 'N', '1', '2', '3', '4', '5'].forEach((g, i) => button(g, gx + i * 38.5, 140, 34, 42, g, 'gr'));
  add(`<div class="sm" style="position:absolute;left:1296px;top:198px;color:${C.ink};font-size:12.5px">油門</div>`);
  const TH = {x: 1340, w: 170, y: 207};
  add(`<div style="position:absolute;left:${TH.x}px;top:${TH.y - 2}px;width:${TH.w}px;height:5px;background:${C.track};border-radius:3px"></div>`);
  const thF = add(`<div style="position:absolute;left:${TH.x}px;top:${TH.y - 2}px;height:5px;background:${C.or};border-radius:3px"></div>`);
  const thK = add(`<div style="position:absolute;top:${TH.y - 8}px;width:16px;height:16px;margin-left:-8px;border-radius:50%;background:#fff;border:2px solid ${C.or}"></div>`);
  const thV = add(`<div class="mo" style="position:absolute;left:1518px;top:199px;font-size:12.5px;font-weight:600">0%</div>`);
  button('brake', 1296, 228, 260, 32, '煞車（按住）');
  add(`<div class="sm kbd" style="position:absolute;left:1296px;top:272px;font-size:11px;line-height:15px">鍵盤：R N 1–5 換檔 · ↑↓ 油門<br>空白鍵 煞車 · 拖曳旋轉 · 滾輪縮放</div>`);

  // ------------------------------------------------------------ 05 views / 06 display
  panel(1280, 324, 292, 124, '視角', '05');
  VIEWS.forEach((v, i) => button(v, 1296 + (i % 3) * 87, 358 + Math.floor(i / 3) * 40, 81, 32, VIEW_LABEL[v]));
  panel(1280, 462, 292, 124, '顯示', '06');
  DISPLAY.forEach((k, i) => button(k, 1296 + (i % 3) * 87, 496 + Math.floor(i / 3) * 40, 81, 32, DISPLAY_LABEL[k]));

  // ------------------------------------------------------------ 07 ratio table
  panel(1280, 600, 292, 274, '齒比', '07');
  add(`<div class="tbl" style="left:1290px;top:630px;width:272px;color:${C.mute};font-size:11px"><span style="width:30px">檔</span><span style="width:62px">副軸</span><span style="width:56px">主軸</span><span style="width:58px">齒比</span><span style="width:58px">km/h*</span></div>`);
  const rows = {};
  ['1', '2', '3', '4', '5', 'R'].forEach((g, i) => {
    const G = GEARS[g];
    const teeth = g === '4' ? ['直結', '—'] : g === 'R' ? [`${G.zc}→${G.zi}`, G.zm] : [G.zc, G.zm];
    const r = Math.abs(ratio(g));
    const v = kmh(6000 / r);
    rows[g] = add(
      `<div class="tbl" style="left:1290px;top:${656 + i * 28}px;width:272px"><span style="width:30px;font-weight:700">${g}</span><span style="width:62px">${teeth[0]}</span><span style="width:56px">${teeth[1]}</span><span style="width:58px">${r.toFixed(3)}</span><span style="width:58px">${g === 'R' ? '−' : ''}${v.toFixed(0)}</span></div>`,
    );
  });
  add(`<div class="sm" style="position:absolute;left:1296px;top:830px;font-size:11px;line-height:15px">常嚙合 ${HEAD.zi}→${HEAD.zc}T · 前進檔齒數和皆為 60<br>* 引擎 6000 rpm 時的車速</div>`);

  // ------------------------------------------------------------ power path, labels, toast, tour cursor
  group('path', {x: 0, y: 842, w: 1600, h: 34});
  const path = add(`<div class="path" style="left:800px;top:842px;transform:translateX(-50%)"></div>`);
  group('labels', {x: 0, y: 0, w: 1600, h: 900});
  const labSvg = document.createElementNS(svgNS, 'svg');
  Object.assign(labSvg.style, {position: 'absolute', left: 0, top: 0, overflow: 'visible'});
  labSvg.setAttribute('width', 1600);
  labSvg.setAttribute('height', 900);
  g.appendChild(labSvg);
  const LABELS = {
    input: ['輸入軸', '接離合器 · 23T 主動齒輪', [-40, 150]],
    counter: ['副軸', '齒輪組一體 · 恆轉', [-60, 130]],
    output: ['輸出軸', '接傳動軸', [70, -70]],
    sync: ['同步器', '', [20, -150]],
    idler: ['倒檔惰輪', '18T · 讓輸出反轉', [110, 110]],
    lever: ['排檔桿', 'H 檔位', [-150, 60]],
    clutch: ['離合器', '飛輪 + 摩擦片', [-40, -90]],
  };
  const labs = {};
  for (const [k, [name]] of Object.entries(LABELS)) {
    const line = document.createElementNS(svgNS, 'polyline');
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', C.ink);
    line.setAttribute('stroke-width', '1.2');
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('r', '3.2');
    dot.setAttribute('fill', C.or);
    dot.setAttribute('stroke', '#fff');
    dot.setAttribute('stroke-width', '1.5');
    labSvg.append(line, dot);
    const box = add(`<div class="lab"><b><i></i>${name}</b><span></span></div>`);
    labs[k] = {line, dot, box, sub: box.querySelector('span')};
  }
  group('fx', {x: 0, y: 0, w: 1600, h: 900});
  const toast = add(`<div class="toast"></div>`);
  const cur = add(
    `<svg class="cur" width="26" height="30" viewBox="0 0 26 30"><path d="M3 2l18 13-8 1.5 4.5 9-3.4 1.6-4.5-9L3 24z" fill="#1f2429" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  );
  const ringEl = add(`<div class="ring"></div>`);

  // ------------------------------------------------------------ update
  const hist = [];
  let lastPath = '';
  let shown = {};
  const update = (s) => {
    const sn = s.snap;
    const g = sn.gear;
    // 01
    gBig.textContent = g;
    gBig.style.color = sn.shifting ? C.mute : g === 'N' ? C.ink : C.or;
    gName.textContent = sn.shifting ? `${GEAR_NAME[sn.from]} → ${GEAR_NAME[g]}` : GEAR_NAME[g];
    gRatio.textContent = g === 'N' ? '— : 1' : `${Math.abs(sn.ratio).toFixed(3)} : 1`;
    const state = sn.shifting
      ? ['換檔中 · ' + (PH_LABEL.find(([k]) => k === sn.phase)?.[1] ?? ''), C.or]
      : sn.limiter
      ? ['轉速限制 · 斷油', C.or]
      : sn.slip
      ? [sn.clutch > 0 ? '半離合 · 起步' : '離合器踩住', C.blue]
      : g === 'N'
      ? ['空檔 · 輸出軸自由', C.mute]
      : [g === 'R' ? '嚙合 · 輸出軸反轉' : '嚙合 · 傳遞動力', C.green];
    gState.textContent = state[0];
    gState.style.color = state[1];
    hDot.setAttribute('cx', hx(sn.lever.x));
    hDot.setAttribute('cy', 196 - sn.lever.z * 46);
    for (const t of hLabs) t.setAttribute('fill', t.dataset.g === g && !sn.shifting ? C.or : C.mute);
    const pi = sn.phase ? PH_LABEL.findIndex(([k]) => k === sn.phase) : -1;
    chips.forEach(([, c], i) => {
      c.classList.toggle('on', i === pi);
      c.classList.toggle('done', pi >= 0 && i < pi);
    });
    // 02
    vBig.textContent = Math.abs(sn.kmh) < 0.5 ? '0' : (sn.kmh < 0 ? '−' : '') + Math.abs(sn.kmh).toFixed(0);
    vBig.style.color = sn.kmh < -0.5 ? C.blue : C.ink;
    {
      // 小轉速表
      const k = Math.min(1, sn.nEng / 7000);
      const arc = (a0, a1, r) => {
        const p = (a) => [67 + r * Math.cos(Math.PI + a * Math.PI), 64 + r * Math.sin(Math.PI + a * Math.PI)];
        const [x0, y0] = p(a0);
        const [x1, y1] = p(a1);
        return `M${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}`;
      };
      const red = CAR.redline / 7000;
      tach.innerHTML =
        `<path d="${arc(0, 1, 52)}" stroke="${C.track}" stroke-width="7" fill="none"/>` +
        `<path d="${arc(red, 1, 52)}" stroke="#f3c4b3" stroke-width="7" fill="none"/>` +
        `<path d="${arc(0, Math.max(0.001, k), 52)}" stroke="${sn.nEng > CAR.redline - 150 ? C.or : C.ink}" stroke-width="7" fill="none"/>` +
        `<text x="67" y="58" text-anchor="middle" font-family="JetBrains Mono" font-size="17" font-weight="700" fill="${C.ink}">${Math.round(sn.nEng)}</text>` +
        `<text x="67" y="69" text-anchor="middle" font-size="9.5" fill="${C.mute}" letter-spacing="1">ENGINE RPM</text>`;
    }
    const vals = {nEng: sn.nEng, nin: sn.sp.nin, nc: sn.sp.nc, nout: sn.sp.nout};
    for (const b of barRows) {
      const v = vals[b.k];
      b.f.style.width = `${Math.min(1, Math.abs(v) / b.max) * 116}px`;
      b.f.style.background = b.k === 'nEng' ? C.ink : v < -1 ? C.blue : C.blue;
      b.v.textContent = `${v < -1 ? '−' : ''}${Math.round(Math.abs(v))}`;
    }
    // 03
    const ak = sn.activeSync ?? s.lastSync;
    const S = SYNC[ak];
    syName.textContent = S.name + (GEARS[g] && GEARS[g].sync === ak ? ` → ${g === 'R' ? '倒檔' : g + ' 檔'}` : ' · 中立');
    sySub.textContent = sn.phase === 'sync' ? '鎖環摩擦中：把齒輪帶到套筒的轉速' : sn.shifting ? '套筒移動中' : GEARS[g] ? '套筒咬住結合齒，齒輪鎖上輸出軸' : '套筒置中，齒輪在軸上空轉';
    {
      const pos = sn.sleeves[ak];
      const cx = 132 + pos * 92;
      sleeveBar.innerHTML =
        `<rect x="18" y="13" width="228" height="8" rx="4" fill="${C.track}"/>` +
        `<rect x="${132 - 1}" y="9" width="2" height="16" fill="${C.faint}"/>` +
        `<rect x="${cx - 20}" y="6" width="40" height="22" rx="4" fill="${sn.phase === 'sync' ? C.or : C.ink}"/>` +
        `<text x="6" y="22" font-family="JetBrains Mono" font-size="14" font-weight="700" fill="${C.mute}" text-anchor="middle">${S.lo}</text>` +
        `<text x="258" y="22" font-family="JetBrains Mono" font-size="14" font-weight="700" fill="${C.mute}" text-anchor="middle">${S.hi}</text>`;
    }
    const dr = sn.shifting && sn.gear !== 'N' ? sn.dRpm : 0;
    dBig.textContent = `${Math.round(Math.abs(dr))} rpm`;
    dBig.style.color = Math.abs(dr) > 20 ? C.or : C.green;
    // 影片給整段歷史（s.hist，純函數）；即時頁面自己累積
    const H4 = s.hist ?? hist;
    if (!s.hist) {
      hist.push([s.T, Math.abs(dr)]);
      while (hist.length && hist[0][0] < s.T - 4) hist.shift();
    }
    {
      const hist = H4;
      const mx = Math.max(500, ...hist.map((h) => h[1]));
      const pts = hist.map(([t, d]) => `${(264 * (t - (s.T - 4))) / 4},${56 - (d / mx) * 50}`).join(' ');
      dChart.innerHTML = `<rect width="264" height="60" fill="${C.track}" opacity=".5" rx="3"/><polyline points="${pts}" fill="none" stroke="${C.or}" stroke-width="2"/><text x="258" y="14" text-anchor="end" font-family="JetBrains Mono" font-size="10" fill="${C.mute}">${Math.round(mx)}</text>`;
    }
    clF.style.width = `${sn.clutch * 150}px`;
    clV.textContent = sn.clutch > 0.98 ? '結合' : sn.clutch < 0.02 ? '分離' : '半';
    // 04
    for (const k of ['R', 'N', ...FWD]) {
      btn[k].classList.toggle('on', k === g);
      btn[k].classList.toggle('dis', sn.shifting && k !== g);
    }
    btn.brake.classList.toggle('on', !!s.brake);
    thF.style.width = `${s.throttle * TH.w}px`;
    thK.style.left = `${TH.x + s.throttle * TH.w}px`;
    thV.textContent = `${Math.round(s.throttle * 100)}%`;
    for (const v of VIEWS) btn[v].classList.toggle('on', v === s.view);
    for (const k of DISPLAY) btn[k].classList.toggle('on', !!s.display[k]);
    for (const [k, r] of Object.entries(rows)) r.classList.toggle('on', k === g && !sn.shifting);
    // 動力路徑
    const p = pathOf(g, sn.shifting);
    if (p !== lastPath) {
      path.innerHTML = p;
      lastPath = p;
    }
    // 標籤：先算位置，再把互相重疊的往下推開
    const lk = s.labels;
    const B = s.labBox ?? LAB_BOX;
    const place = [];
    for (const [k, L] of Object.entries(labs)) {
      const anchorKey = k === 'sync' ? ak : k;
      const pt = lk > 0.01 ? s.project(anchorKey) : null;
      const vis = pt && pt[0] > B.l && pt[0] < B.r && pt[1] > B.t && pt[1] < B.b;
      const op = vis ? lk : 0;
      if (shown[k] !== (op > 0)) {
        L.box.style.display = op > 0 ? '' : 'none';
        shown[k] = op > 0;
      }
      L.line.setAttribute('opacity', op);
      L.dot.setAttribute('opacity', op);
      if (!vis) continue;
      const [dx, dy] = LABELS[k][2];
      const sub = k === 'sync' ? `${S.name.split(' ')[0]} · 套筒 + 鎖環` : LABELS[k][1];
      if (L.sub.textContent !== sub) L.sub.textContent = sub;
      const w = L.box.offsetWidth || 150;
      place.push({k, L, pt, op, dy, w, x: Math.min(B.r - 20 - w / 2, Math.max(B.l + 10 + w / 2, pt[0] + dx * B.f)), y: Math.min(B.yMax, Math.max(B.yMin, pt[1] + dy * B.f))});
    }
    place.sort((a, b) => a.y - b.y);
    for (let i = 0; i < place.length; i++)
      for (let j = 0; j < i; j++) {
        const A = place[j];
        const P = place[i];
        if (Math.abs(A.x - P.x) < (A.w + P.w) / 2 + 8 && P.y - A.y < B.sp) P.y = A.y + B.sp;
      }
    for (const {L, pt, op, dy, x, y} of place) {
      L.box.style.left = `${x}px`;
      L.box.style.top = `${y}px`;
      L.box.style.opacity = op;
      L.line.setAttribute('points', `${pt[0]},${pt[1]} ${x},${y + (pt[1] < y - 20 ? -B.lh : 0)}`);
      L.dot.setAttribute('cx', pt[0]);
      L.dot.setAttribute('cy', pt[1]);
    }
    // toast
    toast.style.opacity = s.toast && s.T - s.toast.t < 2.6 ? 1 : 0;
    if (s.toast && toast.textContent !== s.toast.msg) toast.textContent = s.toast.msg;
    // cursor
    const c = s.cursor;
    cur.style.transform = `translate(${c.x - 3}px, ${c.y - 2}px) scale(${c.press ? 0.86 : 1})`;
    ringEl.style.opacity = c.ring;
    ringEl.style.left = `${c.ringX}px`;
    ringEl.style.top = `${c.ringY}px`;
    ringEl.style.transform = `scale(${1 + (1 - c.ring) * 0.8})`;
  };
  return {root: ui, btn, spots, update, TH, LABELS, groups, toast};
}

// 標籤可出現的範圍（桌機：左右面板之間）；手機版由 live.js 依 3D 視窗大小給 s.labBox
const LAB_BOX = {l: 330, r: 1270, t: 100, b: 830, yMin: 178, yMax: 820, f: 1, sp: 48, lh: 42};

function pathOf(g, shifting) {
  const b = (t, hl = true) => `<b class="${hl ? 'hl' : ''}">${t}</b>`;
  const ar = '<i>→</i>';
  if (shifting) return b('離合器分離', false) + ar + b('同步器把轉速對齊', false) + ar + b('套筒嚙合', false);
  if (g === 'N') return b('引擎') + ar + b('離合器') + ar + b('輸入軸 → 副軸') + ar + b('各檔齒輪空轉', false) + ar + b('輸出軸 不受力', false);
  if (g === '4') return b('引擎') + ar + b('離合器') + ar + b(`輸入軸 ${HEAD.zi}T`) + ar + b('3-4 同步器鎖住') + ar + b('輸出軸 1 : 1 直結');
  const G = GEARS[g];
  const syn = SYNC[G.sync].name;
  const mid = g === 'R' ? b(`副軸 ${G.zc}T`) + ar + b(`惰輪 ${G.zi}T`) + ar + b(`倒檔 ${G.zm}T`) : b(`副軸 ${G.zc}T`) + ar + b(`${g} 檔 ${G.zm}T`);
  return b('引擎') + ar + b(`輸入軸 ${HEAD.zi}T`) + ar + b(`副軸 ${HEAD.zc}T`) + ar + mid + ar + b(syn) + ar + b('輸出軸');
}
