// 變速箱的幾何，全部用程式在公尺單位建出：輸入軸＋離合器、副軸齒輪組、輸出軸上空轉的檔位齒輪、三組同步器
// （花鍵轂、套筒、鎖環、結合齒圈）、撥叉與換檔軌、排檔桿、倒檔惰輪，外加一層菲涅耳玻璃外殼。
// 軸線都沿 z；輸出軸在 y = 0，副軸在 y = -CD。update(state) 擺出一個姿態。
import * as THREE from 'three';
import {CD, FACE, GEARS, HEAD, HELIX, IDLER, MOD, SYNC, SYNC_W, TRAVEL} from './trans.js';

const V3 = THREE.Vector3;
export const COL = {accent: '#e3562a', steel: '#b9bfc6', dark: '#6c737b', brass: '#c49a4a', sleeve: '#8ea3b5', fork: '#4d545c', friction: '#7a5a44'};

// ------------------------------------------------------------ geometry helpers
/** 齒數 z、模數 m 的齒輪，xy 平面、沿 z 擠出 width；hand = +1/-1 斜齒方向，0 = 直齒 */
function gearGeo(z, m, width, hand = 0, holeR = 0.012) {
  const rp = (m * z) / 2;
  const ra = rp + m;
  const rr = rp - 1.25 * m;
  const da = (Math.PI * 2) / z;
  const sh = new THREE.Shape();
  const P = (r, a, first) => (first ? sh.moveTo(r * Math.cos(a), r * Math.sin(a)) : sh.lineTo(r * Math.cos(a), r * Math.sin(a)));
  for (let i = 0; i < z; i++) {
    const c = i * da;
    P(rr, c - 0.5 * da, i === 0);
    P(rr, c - 0.3 * da);
    P(rp, c - 0.22 * da);
    P(ra, c - 0.11 * da);
    P(ra, c + 0.11 * da);
    P(rp, c + 0.22 * da);
    P(rr, c + 0.3 * da);
  }
  sh.closePath();
  if (holeR) {
    const h = new THREE.Path();
    h.absarc(0, 0, holeR, 0, Math.PI * 2, true);
    sh.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(sh, {depth: width, steps: hand ? 4 : 1, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0007, bevelSegments: 1, curveSegments: 16});
  g.translate(0, 0, -width / 2);
  if (hand) {
    // 斜齒：每個頂點依 z 繞軸扭轉，節圓上的螺旋角為 HELIX
    const p = g.attributes.position;
    const k = (hand * Math.tan(HELIX)) / rp;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const a = p.getZ(i) * k;
      const c = Math.cos(a);
      const s = Math.sin(a);
      p.setXY(i, x * c - y * s, x * s + y * c);
    }
  }
  g.computeVertexNormals();
  return g;
}
/** 繞 z 的車削件：profile = [[r, z], ...] */
function latheZ(profile, seg = 64) {
  const g = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), seg);
  g.rotateX(Math.PI / 2);
  return g;
}
const tube = (r, z0, z1, seg = 32) => {
  const g = new THREE.CylinderGeometry(r, r, z1 - z0, seg);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, (z0 + z1) / 2);
  return g;
};
const ring = (r0, r1, z0, z1, seg = 64) => latheZ([[r0, z0], [r1, z0], [r1, z1], [r0, z1], [r0, z0]], seg);

// 兩個嚙合齒輪的相位：A 的偏角已知，求 B 的偏角，讓 A 的齒正好落在 B 的齒槽裡
const pitchOf = (z) => (Math.PI * 2) / z;
const mod1 = (x) => x - Math.floor(x);
function meshPhase(oA, zA, zB, phi) {
  const p = mod1((phi - oA) / pitchOf(zA));
  return phi + Math.PI - (0.5 - p) * pitchOf(zB);
}

// ------------------------------------------------------------ ghost housing shader
const GHOST_VERT = /* glsl */ `varying vec3 vN; varying vec3 vV;
  #include <clipping_planes_pars_vertex>
  void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;
  #include <clipping_planes_vertex>
  }`;
const GHOST_FRAG = /* glsl */ `uniform vec3 uCol; uniform float uA; varying vec3 vN; varying vec3 vV;
  #include <clipping_planes_pars_fragment>
  void main(){
  #include <clipping_planes_fragment>
  float f = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.2); gl_FragColor = vec4(uCol, uA * (0.04 + 0.55 * f)); }`;

export function buildBox() {
  const root = new THREE.Group();
  const mats = [];
  const metal = (color, rough = 0.45, metalness = 0.75) => {
    const m = new THREE.MeshStandardMaterial({color, roughness: rough, metalness, envMapIntensity: 0.55});
    m.userData.base = m.color.clone();
    mats.push(m);
    return m;
  };
  const mesh = (geo, mat, parent) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  // 能被「動力流」點亮的零件，每個有自己的材質
  const glow = {};
  const glowMat = (key, color, rough, metalness) => (glow[key] = metal(color, rough, metalness));

  // 爆炸圖的分組
  const G = {
    main: new THREE.Group(), // 輸入軸、輸出軸、主軸齒輪、同步器
    counter: new THREE.Group(),
    idler: new THREE.Group(),
    rails: new THREE.Group(), // 換檔軌與撥叉
    lever: new THREE.Group(),
    clutch: new THREE.Group(),
  };
  for (const g of Object.values(G)) root.add(g);

  // ------------------------------------------------------------ input shaft + clutch
  const spin = {}; // 每個旋轉件：{obj, off}
  const rot = (key, parent, off = 0) => {
    const o = new THREE.Group();
    parent.add(o);
    spin[key] = {obj: o, off};
    return o;
  };
  const zHead = GEARS['4'].z;
  const inp = rot('input', G.main);
  const mInput = glowMat('input', COL.steel);
  mesh(tube(0.0125, -0.3, SYNC.s34.z - 0.004), mInput, inp);
  // 輸入軸前端花鍵
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const b = new THREE.BoxGeometry(0.004, 0.004, 0.05);
    b.translate(0.0128 * Math.cos(a), 0.0128 * Math.sin(a), -0.27);
    const m = mesh(b, mInput, inp);
    m.rotation.z = 0;
  }
  // 常嚙合主動齒輪 23T（左旋）與它的結合齒圈
  const phiHead = Math.PI / 2; // 副軸 → 主軸方向
  const oHeadIn = meshPhase(0, HEAD.zc, HEAD.zi, phiHead);
  spin.input.off = 0;
  const headGear = new THREE.Group();
  headGear.rotation.z = oHeadIn;
  inp.add(headGear);
  mesh(gearGeo(HEAD.zi, MOD, FACE, 1, 0.012), mInput, headGear).position.z = zHead;
  mesh(gearGeo(26, 0.0024, 0.008, 0, 0.02), mInput, headGear).position.z = zHead + FACE / 2 + 0.004;
  mesh(latheZ([[0.012, zHead - FACE / 2 - 0.006], [0.02, zHead - FACE / 2 - 0.006], [0.022, zHead - FACE / 2], [0.012, zHead - FACE / 2]], 48), mInput, inp);

  // 離合器：飛輪與壓板隨引擎轉；摩擦片隨輸入軸轉
  const eng = rot('engine', G.clutch);
  const mFly = metal(COL.dark, 0.5, 0.7);
  mesh(latheZ([[0.02, -0.33], [0.13, -0.33], [0.135, -0.322], [0.135, -0.305], [0.02, -0.305]], 72), mFly, eng);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const b = new THREE.CylinderGeometry(0.008, 0.008, 0.006, 16);
    b.rotateX(Math.PI / 2);
    b.translate(0.1 * Math.cos(a), 0.1 * Math.sin(a), -0.302);
    mesh(b, mFly, eng);
  }
  const plate = new THREE.Group();
  eng.add(plate);
  const mPlate = metal('#9aa1a8', 0.5, 0.7);
  mesh(latheZ([[0.06, -0.278], [0.115, -0.278], [0.118, -0.27], [0.118, -0.262], [0.06, -0.262]], 72), mPlate, plate);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const b = new THREE.BoxGeometry(0.008, 0.04, 0.003);
    b.translate(0, 0.045, -0.259);
    const m = mesh(b, mPlate, plate);
    m.rotation.z = a;
  }
  const disc = rot('disc', G.clutch);
  const mDisc = glowMat('disc', COL.friction, 0.85, 0.1);
  mesh(latheZ([[0.03, -0.2875], [0.105, -0.2875], [0.105, -0.2805], [0.03, -0.2805]], 72), mDisc, disc);
  mesh(latheZ([[0.013, -0.292], [0.03, -0.292], [0.03, -0.276], [0.013, -0.276]], 32), mInput, disc);

  // ------------------------------------------------------------ countershaft
  const cnt = rot('counter', G.counter);
  G.counter.position.y = -CD;
  const mCounter = glowMat('counter', COL.steel);
  mesh(tube(0.012, zHead - 0.02, GEARS['5'].z + 0.02), mCounter, cnt);
  mesh(gearGeo(HEAD.zc, MOD, FACE, -1, 0.012), mCounter, cnt).position.z = zHead;
  const cgMat = {};
  for (const g of ['1', '2', '3', '5', 'R']) {
    const Gd = GEARS[g];
    cgMat[g] = glowMat('c' + g, COL.steel);
    mesh(gearGeo(Gd.zc, MOD, FACE, g === 'R' ? 0 : -1, 0.012), cgMat[g], cnt).position.z = Gd.z;
  }

  // ------------------------------------------------------------ mainshaft gears (free on needle bearings)
  const mOut = glowMat('output', '#a7aeb5');
  const out = rot('output', G.main);
  mesh(tube(0.0145, SYNC.s34.z - 0.012, 0.2), mOut, out);
  // 輸出法蘭
  mesh(latheZ([[0.0145, 0.175], [0.024, 0.175], [0.026, 0.19], [0.045, 0.19], [0.045, 0.2], [0.0145, 0.2]], 64), mOut, out);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const b = new THREE.CylinderGeometry(0.004, 0.004, 0.016, 12);
    b.rotateX(Math.PI / 2);
    b.translate(0.034 * Math.cos(a), 0.034 * Math.sin(a), 0.198);
    mesh(b, metal(COL.dark), out);
  }
  const mainGear = {};
  for (const g of ['1', '2', '3', '5', 'R']) {
    const Gd = GEARS[g];
    let off;
    if (g === 'R') {
      // 惰輪：與副軸 15T、主軸 34T 都嚙合
      const phiCI = Math.atan2(IDLER.y + CD, IDLER.x);
      const oI = meshPhase(0, Gd.zc, Gd.zi, phiCI);
      spin.idler = {obj: null, off: oI};
      const phiIM = Math.atan2(-IDLER.y, -IDLER.x);
      off = meshPhase(oI, Gd.zi, Gd.zm, phiIM);
    } else off = meshPhase(0, Gd.zc, Gd.zm, Math.PI / 2);
    const o = rot('m' + g, G.main, off);
    const mat = glowMat('m' + g, COL.steel);
    mesh(gearGeo(Gd.zm, MOD, FACE, g === 'R' ? 0 : 1, 0.0155), mat, o).position.z = Gd.z;
    // 朝同步器那一側的結合齒圈
    const s = Math.sign(SYNC[Gd.sync].z - Gd.z);
    mesh(gearGeo(26, 0.0024, 0.008, 0, 0.0155), mat, o).position.z = Gd.z + s * (FACE / 2 + 0.004);
    mainGear[g] = o;
  }
  // 惰輪本體
  {
    G.idler.position.set(IDLER.x, IDLER.y, 0);
    const o = new THREE.Group();
    G.idler.add(o);
    spin.idler.obj = o;
    const mat = glowMat('idler', COL.steel);
    mesh(gearGeo(GEARS.R.zi, MOD, FACE, 0, 0.008), mat, o).position.z = GEARS.R.z;
    mesh(tube(0.008, GEARS.R.z - 0.03, GEARS.R.z + 0.03), metal(COL.dark), G.idler);
  }

  // ------------------------------------------------------------ synchronisers
  const mBrass = {};
  const sleeves = {};
  const RAIL_Y = 0.078;
  const RAIL_X = {s12: -0.024, s34: 0, s5r: 0.024};
  const railObj = {};
  for (const [k, S] of Object.entries(SYNC)) {
    // 花鍵轂：固定在輸出軸上
    const hub = new THREE.Group();
    out.add(hub);
    mesh(ring(0.0145, 0.03, S.z - 0.008, S.z + 0.008, 48), metal('#9fa6ad'), hub);
    // 套筒：外圈有撥叉槽，跟輸出軸一起轉，沿 z 滑動
    const sl = new THREE.Group();
    out.add(sl);
    const mSl = glowMat('sl' + k, COL.sleeve, 0.4, 0.7);
    const w = SYNC_W / 2;
    mesh(
      latheZ([[0.03, -w], [0.043, -w], [0.044, -w + 0.002], [0.044, -0.004], [0.038, -0.003], [0.038, 0.003], [0.044, 0.004], [0.044, w - 0.002], [0.043, w], [0.03, w], [0.03, -w]], 72),
      mSl,
      sl,
    );
    // 內花鍵的暗示：外緣一圈刻線
    for (let i = 0; i < 24; i++) {
      const b = new THREE.BoxGeometry(0.0016, 0.0012, SYNC_W * 0.35);
      b.translate(0, 0.0438, -w + SYNC_W * 0.18);
      const m = mesh(b, mSl, sl);
      m.rotation.z = (i / 24) * Math.PI * 2;
      const b2 = b.clone();
      b2.translate(0, 0, SYNC_W * 0.64);
      const m2 = mesh(b2, mSl, sl);
      m2.rotation.z = (i / 24) * Math.PI * 2;
    }
    sleeves[k] = sl;
    // 兩側黃銅鎖環
    mBrass[k] = metal(COL.brass, 0.42, 0.85);
    mBrass[k].emissive = new THREE.Color(COL.accent);
    for (const s of [-1, 1]) {
      const zc = S.z + s * (w + 0.0035);
      mesh(latheZ([[0.03, zc - 0.002], [0.036, zc - 0.002], [0.034, zc + 0.002], [0.03, zc + 0.002]], 48), mBrass[k], hub);
    }
    // 撥叉：半圈卡在套筒槽裡，臂往上接到換檔軌
    const rail = new THREE.Group();
    G.rails.add(rail);
    railObj[k] = rail;
    const mFork = metal(COL.fork, 0.55, 0.6);
    const fork = new THREE.TorusGeometry(0.041, 0.0032, 10, 40, Math.PI * 1.1);
    fork.rotateZ(-0.05 * Math.PI);
    fork.translate(0, 0, S.z);
    mesh(fork, mFork, rail);
    const pad = new THREE.BoxGeometry(0.03, 0.008, 0.012);
    pad.translate(0, 0.045, S.z);
    mesh(pad, mFork, rail);
    const top = new V3(RAIL_X[k], RAIL_Y, S.z);
    const bot = new V3(0, 0.048, S.z);
    const arm = new THREE.BoxGeometry(0.008, top.distanceTo(bot), 0.01);
    const armM = mesh(arm, mFork, rail);
    armM.position.copy(top).add(bot).multiplyScalar(0.5);
    armM.rotation.z = -Math.atan2(top.x - bot.x, top.y - bot.y);
    const boss = new THREE.CylinderGeometry(0.009, 0.009, 0.018, 20);
    boss.rotateX(Math.PI / 2);
    boss.translate(RAIL_X[k], RAIL_Y, S.z);
    mesh(boss, mFork, rail);
    mesh(tube(0.0055, -0.2, 0.12), metal('#c3c8cd', 0.35, 0.8), rail).position.set(RAIL_X[k], RAIL_Y, 0);
    // 選檔指撥的缺口
    const notch = new THREE.BoxGeometry(0.012, 0.01, 0.014);
    notch.translate(RAIL_X[k], RAIL_Y + 0.008, -0.03);
    mesh(notch, mFork, rail);
  }

  // ------------------------------------------------------------ shift lever
  const lever = new THREE.Group();
  G.lever.add(lever);
  lever.position.set(0, 0.13, -0.03);
  lever.rotation.order = 'ZXY';
  const mLever = metal('#3d434a', 0.5, 0.6);
  {
    const s = new THREE.CylinderGeometry(0.0055, 0.0065, 0.13, 20);
    s.translate(0, 0.065, 0);
    mesh(s, mLever, lever);
    const f = new THREE.CylinderGeometry(0.005, 0.006, 0.045, 16);
    f.translate(0, -0.03, 0);
    mesh(f, mLever, lever);
    mesh(new THREE.SphereGeometry(0.013, 24, 16), mLever, lever);
    const knob = new THREE.SphereGeometry(0.02, 32, 20);
    knob.scale(1, 0.85, 1);
    knob.translate(0, 0.135, 0);
    mesh(knob, metal('#2a2e33', 0.6, 0.2), lever);
  }
  // 排檔座（固定）
  {
    const base = new THREE.CylinderGeometry(0.03, 0.036, 0.012, 32);
    base.translate(0, 0.13, -0.03);
    mesh(base, metal('#7d858d', 0.5, 0.6), G.lever);
  }

  // ------------------------------------------------------------ housing (ghost)
  const ghostMat = new THREE.ShaderMaterial({
    vertexShader: GHOST_VERT,
    fragmentShader: GHOST_FRAG,
    uniforms: {uCol: {value: new THREE.Color('#5d6b78')}, uA: {value: 1}},
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    clipping: true,
  });
  const housing = new THREE.Group();
  root.add(housing);
  {
    const add = (geo) => {
      const m = new THREE.Mesh(geo, ghostMat);
      m.renderOrder = 6;
      housing.add(m);
      return m;
    };
    const caseG = new THREE.CylinderGeometry(1, 1, 0.33, 64, 1, false);
    caseG.rotateX(Math.PI / 2);
    caseG.scale(0.108, 0.132, 1);
    caseG.translate(0, -0.045, -0.035);
    add(caseG);
    add(latheZ([[0.12, -0.2], [0.17, -0.3], [0.175, -0.345], [0.16, -0.345]], 64));
    add(latheZ([[0.05, 0.13], [0.042, 0.15], [0.036, 0.175]], 48));
    const cover = new THREE.BoxGeometry(0.1, 0.05, 0.12);
    cover.translate(0, 0.1, -0.03);
    add(cover);
  }

  // ------------------------------------------------------------ anchors for labels (in G.* local space)
  const anchors = {
    input: [G.main, new V3(0, 0.013, -0.235)],
    counter: [G.counter, new V3(0, -0.02, -0.05)],
    output: [G.main, new V3(0, 0.015, 0.16)],
    s12: [G.main, new V3(0, 0.044, SYNC.s12.z)],
    s34: [G.main, new V3(0, 0.044, SYNC.s34.z)],
    s5r: [G.main, new V3(0, 0.044, SYNC.s5r.z)],
    idler: [G.idler, new V3(0.02, -0.01, GEARS.R.z)],
    fork: [G.rails, new V3(0.024, 0.078, 0.02)],
    lever: [G.lever, new V3(0, 0.28, -0.03)],
    clutch: [G.clutch, new V3(0, 0.12, -0.285)],
  };
  const anchor = (k, out = new V3()) => {
    const [obj, p] = anchors[k];
    return out.copy(p).applyMatrix4(obj.matrixWorld);
  };

  const accent = new THREE.Color(COL.accent);
  /**
   * s: {th: {engine, input, output}（弧度）, sleeves, lever, clutch (0..1), flow: Set 或 null, flowK (0..1),
   *     syncing: {s12: 0..1, ...}, explode 0..1, housing 0..1, pulse}
   */
  const update = (s) => {
    const th = s.th;
    spin.engine.obj.rotation.z = th.engine;
    spin.disc.obj.rotation.z = th.input;
    spin.input.obj.rotation.z = th.input;
    const tc = -th.input * (HEAD.zi / HEAD.zc);
    spin.counter.obj.rotation.z = tc;
    for (const g of ['1', '2', '3', '5']) spin['m' + g].obj.rotation.z = spin['m' + g].off - tc * (GEARS[g].zc / GEARS[g].zm);
    const ti = -tc * (GEARS.R.zc / GEARS.R.zi);
    spin.idler.obj.rotation.z = spin.idler.off + ti;
    spin.mR.obj.rotation.z = spin.mR.off - ti * (GEARS.R.zi / GEARS.R.zm);
    spin.output.obj.rotation.z = th.output;
    for (const k of Object.keys(SYNC)) {
      const dz = s.sleeves[k] * TRAVEL;
      sleeves[k].position.z = SYNC[k].z + dz;
      railObj[k].position.z = dz;
      mBrass[k].emissiveIntensity = 0.55 * (s.syncing?.[k] ?? 0);
    }
    // 離合器分離：壓板後退、摩擦片離開飛輪
    const open = 1 - s.clutch;
    plate.position.z = 0.004 * open;
    spin.disc.obj.position.z = 0.002 * open;
    lever.rotation.x = -s.lever.z * 0.22;
    lever.rotation.z = s.lever.x * 0.2;
    // 爆炸圖
    const e = s.explode;
    G.counter.position.y = -CD - 0.075 * e;
    G.idler.position.set(IDLER.x + 0.09 * e, IDLER.y - 0.06 * e, 0);
    G.rails.position.y = 0.07 * e;
    G.lever.position.y = 0.1 * e;
    G.clutch.position.z = -0.09 * e;
    // 外殼
    ghostMat.uniforms.uA.value = s.housing;
    housing.visible = s.housing > 0.01;
    // 動力流：承受扭力的零件染上強調色
    for (const [k, m] of Object.entries(glow)) {
      const on = s.flow && s.flow.has(k) ? s.flowK : 0;
      m.color.copy(m.userData.base).lerp(accent, on * (0.55 + 0.12 * s.pulse));
    }
  };
  return {root, G, update, anchor, ghostMat, housing};
}

/** 某檔位的動力路徑上有哪些零件 */
export function flowSet(gear) {
  if (gear === 'N') return new Set(['disc', 'input']);
  const sl = 'sl' + GEARS[gear].sync;
  if (gear === '4') return new Set(['disc', 'input', sl, 'output']);
  const s = new Set(['disc', 'input', 'counter', 'c' + gear, 'm' + gear, sl, 'output']);
  if (gear === 'R') s.add('idler');
  return s;
}
