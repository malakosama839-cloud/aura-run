/* ═══════════════════════════════════════════════════════════════
   AURA RUN — Procedural biomedical models & geometry
   Every anatomical asset is generated in code (no external 3D files).
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const AURA = (window.AURA = window.AURA || {});
  const T = window.THREE;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const damp = (cur, tgt, lambda, dt) => lerp(cur, tgt, 1 - Math.exp(-lambda * dt));
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  AURA.math = { clamp, lerp, damp, smoothstep };

  // ─────────────────────────────────────────────────────────────
  //  Colour themes for the four bloodstream sectors
  // ─────────────────────────────────────────────────────────────
  const THEMES = [
    { id: 'aorta', name: 'AORTA PRIME', desc: 'Oxygen-rich highway of the systemic circuit', tag: 'SECTOR 01',
      wall: ['#26040d', '#6e0d22', '#ff3d5e', '#ffd3dc'], grid: '#ff9ab0',
      floor: ['#190208', '#460715', '#ff506c', '#ffe2e8'], fog: '#28050f', bg: '#170208',
      ambient: '#ffa6b8', key: '#ffe0d2', rim: '#8ff4ff', accent: '#ff7994', accent2: '#ffd3dc' },
    { id: 'capillary', name: 'CAPILLARY NEXUS', desc: 'Bioluminescent exchange across the microcirculation', tag: 'SECTOR 02',
      wall: ['#130617', '#3f0e3d', '#ff3b9f', '#9af3ff'], grid: '#86eaff',
      floor: ['#0c0310', '#2a0a2e', '#ff4fb0', '#c7f8ff'], fog: '#16051c', bg: '#0a020e',
      ambient: '#c59aff', key: '#f2dcff', rim: '#7df5ff', accent: '#ff6fc0', accent2: '#9af3ff' },
    { id: 'pulmonary', name: 'PULMONARY TIDE', desc: 'Deep venous currents returning to the heart', tag: 'SECTOR 03',
      wall: ['#06101c', '#19365b', '#ff567d', '#d3e0ff'], grid: '#96d6ff',
      floor: ['#040a14', '#102744', '#ff5f86', '#dbe8ff'], fog: '#071321', bg: '#040a13',
      ambient: '#9fc3ff', key: '#e7f1ff', rim: '#ff91ba', accent: '#ff6c92', accent2: '#c8ddff' },
    { id: 'ventricular', name: 'VENTRICULAR CORE', desc: 'Electrified myocardium at the centre of the beat', tag: 'SECTOR 04',
      wall: ['#210604', '#641307', '#ff572a', '#ffd98f'], grid: '#ffc56b',
      floor: ['#160302', '#3c0c05', '#ff6a35', '#ffe3ad'], fog: '#240705', bg: '#130302',
      ambient: '#ffb17a', key: '#fff0cf', rim: '#8ff4ff', accent: '#ff9b57', accent2: '#ffe1a8' },
  ];
  AURA.THEMES = THEMES;

  // ─────────────────────────────────────────────────────────────
  //  Geometry helpers
  // ─────────────────────────────────────────────────────────────
  const _v = new T.Vector3(), _n = new T.Vector3(), _c = new T.Color();
  const IDENT = new T.Matrix4();
  function makeMatrix(pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0]) {
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
    const m = new T.Matrix4();
    m.compose(new T.Vector3(pos[0], pos[1], pos[2]), new T.Quaternion().setFromEuler(new T.Euler(rot[0], rot[1], rot[2])), new T.Vector3(s[0], s[1], s[2]));
    return m;
  }

  /** Merge parts (geometry + transform + colour) into one vertex-coloured BufferGeometry. */
  function mergeParts(parts) {
    const pos = [], nor = [], uv = [], col = [];
    const nm = new T.Matrix3();
    for (const part of parts) {
      const src = part.geometry;
      const mat = part.matrix || IDENT;
      nm.getNormalMatrix(mat);
      const sp = src.attributes.position, sn = src.attributes.normal, su = src.attributes.uv, idx = src.index;
      const count = idx ? idx.count : sp.count;
      if (part.color !== undefined) _c.set(part.color);
      for (let k = 0; k < count; k++) {
        const i = idx ? idx.getX(k) : k;
        _v.fromBufferAttribute(sp, i).applyMatrix4(mat);
        pos.push(_v.x, _v.y, _v.z);
        if (sn) { _n.fromBufferAttribute(sn, i).applyMatrix3(nm).normalize(); } else { _n.set(0, 1, 0); }
        nor.push(_n.x, _n.y, _n.z);
        if (su) uv.push(su.getX(i), su.getY(i)); else uv.push(0, 0);
        if (part.colorFn) { const cc = part.colorFn(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z); col.push(cc.r, cc.g, cc.b); }
        else if (part.colors && part.colors[i]) { const cc = part.colors[i]; col.push(cc.r, cc.g, cc.b); }
        else col.push(_c.r, _c.g, _c.b);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.computeBoundingSphere();
    return g;
  }

  function tubeGeo(points, radius, seg = 22, radial = 9) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(p[0], p[1], p[2])), false, 'catmullrom', 0.4);
    return new T.TubeGeometry(curve, seg, radius, radial, false);
  }
  function addTube(parts, points, radius, color, opts = {}) {
    parts.push({ geometry: tubeGeo(points, radius, opts.seg || 22, opts.radial || 9), color });
    const cap = opts.capGeometry || (opts.capGeometry = new T.SphereGeometry(1, 10, 8));
    if (!opts.noStartCap) parts.push({ geometry: cap, matrix: makeMatrix(points[0], radius * 0.96), color: opts.capColor || color });
    if (!opts.noEndCap) parts.push({ geometry: cap, matrix: makeMatrix(points[points.length - 1], radius * 0.92), color: opts.capColor || color });
  }

  // ─────────────────────────────────────────────────────────────
  //  ANATOMICAL HUMAN HEART (collectible, power-up core)
  // ─────────────────────────────────────────────────────────────
  const HEART_PALETTES = {
    red: {
      top: '#b31832', mid: '#c51f3b', low: '#7b0d24', dark: '#490515', bulge: '#d93a56',
      atrium: '#e36b7f', atrium2: '#d24a63', auricle: '#ec8b9b',
      vesselA: '#6e0c1e', vesselB: '#8a142b', vesselC: '#560817', vesselD: '#7e1a33',
      coronary: '#ff4b5d', cap: '#7c1125', special: false,
    },
    gold: {
      top: '#ffe291', mid: '#f2b437', low: '#b97514', dark: '#744008', bulge: '#fff0b8',
      atrium: '#ffeab0', atrium2: '#f7c55a', auricle: '#ffdd8d',
      vesselA: '#c6871c', vesselB: '#e4a93a', vesselC: '#9b6010', vesselD: '#d99e2e',
      coronary: '#fff6d8', cap: '#c18720', special: false,
    },
    special: {
      top: '#ff6b9d', mid: '#dc226c', low: '#831253', dark: '#48082e', bulge: '#ffa8c8',
      atrium: '#ffaad4', atrium2: '#ff70b6', auricle: '#f252a5',
      vesselA: '#7f125d', vesselB: '#a51f77', vesselC: '#5a0b4b', vesselD: '#bd3b98',
      coronary: '#a8f8ff', cap: '#86236b', special: true,
    },
  };

  function buildHeartGeometry(variant) {
    const pal = HEART_PALETTES[variant] || HEART_PALETTES.red;
    const C = (h) => new T.Color(h);
    const cTop = C(pal.top), cMid = C(pal.mid), cLow = C(pal.low), cDark = C(pal.dark), cBulge = C(pal.bulge);
    const parts = [];

    // 1 ── Ventricular muscle mass: asymmetric cone with an apex pointing down and slightly right
    const sg = new T.SphereGeometry(1, 44, 30);
    const p = sg.attributes.position;
    const cols = new Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const nx = p.getX(i), ny = p.getY(i), nz = p.getZ(i);
      const yn = clamp(ny * 0.5 + 0.5, 0, 1);
      const lump = 1 + 0.034 * Math.sin(nx * 5.3 + ny * 2.1) * Math.cos(nz * 4.2 + 0.5) + 0.02 * Math.sin(ny * 7.2 + nx * 2.6);
      const taper = 0.7 + 0.3 * Math.pow(yn, 0.62);
      let x = nx * 0.475 * taper * lump;
      let z = nz * 0.39 * taper * lump;
      let y = ny * 0.55;
      const apex = Math.pow(Math.max(0, -ny), 3.0);
      x += apex * 0.14 + 0.042 * Math.sin(ny * 3.2 + 0.4);
      z += apex * 0.075;
      y -= apex * 0.17;
      y -= 0.265;
      // ventral bulge on the anatomical right ventricle (viewer's left)
      const bulge = Math.exp(-(((nx + 0.42) * (nx + 0.42)) / 0.22 + ((ny + 0.18) * (ny + 0.18)) / 0.3 + ((nz - 0.55) * (nz - 0.55)) / 0.28));
      x -= bulge * 0.052; z += bulge * 0.048;
      // fuller left ventricular wall
      const side = Math.exp(-(((nx - 0.55) * (nx - 0.55)) / 0.24 + ((ny + 0.05) * (ny + 0.05)) / 0.42 + ((nz - 0.25) * (nz - 0.25)) / 0.4));
      x += side * 0.038; z += side * 0.03;
      p.setXYZ(i, x, y, z);

      const col = cLow.clone().lerp(cMid, smoothstep(0.16, 0.56, yn));
      col.lerp(cTop, smoothstep(0.5, 0.95, yn) * 0.8);
      col.lerp(cDark, smoothstep(0.36, 0.0, yn) * 0.72);
      if (nz > 0.05) col.lerp(cBulge, clamp(nz * 0.4 + bulge * 0.28, 0, 0.62));
      col.multiplyScalar(0.95 + 0.08 * Math.sin(nx * 15 + ny * 8.0) * Math.sin(nz * 12 + 0.7));
      cols[i] = col;
    }
    sg.computeVertexNormals();
    parts.push({ geometry: sg, colors: cols });

    // 2 ── Atria & auricles (bumpy ear-like lobes crowning the ventricles)
    const lobeGeo = new T.SphereGeometry(1, 14, 10);
    const lp = lobeGeo.attributes.position;
    for (let i = 0; i < lp.count; i++) {
      const nx = lp.getX(i), ny = lp.getY(i), nz = lp.getZ(i);
      const k = 1 + 0.07 * Math.sin(nx * 6.2 + 0.8) * Math.sin(ny * 5.4 + 0.3) + 0.035 * Math.sin(nz * 8.0);
      lp.setXYZ(i, nx * k, ny * k, nz * k);
    }
    lobeGeo.computeVertexNormals();
    const addLobe = (pos, scale, color, rot = [0, 0, 0]) => {
      parts.push({ geometry: lobeGeo, matrix: makeMatrix(pos, scale, rot), colorFn: (x, y, z) => {
        const base = C(color); const hi = base.clone().lerp(C('#fff1f3'), 0.28);
        return base.lerp(hi, smoothstep(pos[1] - scope(scale, 1), pos[1] + scope(scale, 1), y) * 0.7);
      }});
    };
    const scope = (scale, idx) => (typeof scale === 'number' ? scale : scale[idx]);
    // right atrium (viewer's left) — blush pink
    addLobe([-0.26, 0.18, 0.055], [0.235, 0.19, 0.22], pal.atrium, [0.1, 0.2, 0.25]);
    addLobe([-0.40, 0.125, 0.035], [0.145, 0.13, 0.155], pal.atrium2, [0.2, -0.2, 0.4]);
    addLobe([-0.19, 0.245, 0.12], [0.13, 0.115, 0.14], pal.atrium2, [-0.2, 0.2, -0.2]);
    // left auricle (viewer's right / front)
    addLobe([0.265, 0.185, 0.145], [0.19, 0.155, 0.18], pal.atrium2, [0.2, -0.2, -0.25]);
    addLobe([0.375, 0.145, 0.06], [0.13, 0.115, 0.145], pal.auricle, [-0.1, 0.2, -0.35]);
    addLobe([0.17, 0.25, 0.2], [0.12, 0.105, 0.125], pal.auricle, [0.1, 0.1, 0.1]);

    // 3 ── Great vessels (deep burgundy / cherry tones, glossy)
    const capGeo = new T.SphereGeometry(1, 10, 7);
    const V = (pts, r, col, extra = {}) => addTube(parts, pts, r, col, Object.assign({ seg: 20, radial: 8, capGeometry: capGeo }, extra));
    // superior vena cava (viewer left, tall dark vessel)
    V([[-0.315, 0.15, -0.015], [-0.31, 0.37, -0.03], [-0.335, 0.61, -0.045], [-0.355, 0.83, -0.055]], 0.098, pal.vesselA, { capColor: pal.cap });
    V([[-0.355, 0.76, -0.052], [-0.33, 0.8, -0.05], [-0.305, 0.76, -0.045]], 0.036, pal.vesselD, { seg: 10, radial: 6 });
    // aortic arch (big maroon arch sweeping to viewer right, then down behind)
    V([[0.0, 0.17, -0.035], [0.0, 0.43, -0.035], [0.035, 0.64, -0.028], [0.17, 0.775, -0.03], [0.33, 0.72, -0.055], [0.42, 0.54, -0.1], [0.42, 0.33, -0.135]], 0.136, pal.vesselB, { capColor: pal.cap, seg: 26, radial: 10 });
    // three supra-aortic branches (brachiocephalic, left carotid, left subclavian)
    V([[0.015, 0.6, -0.03], [-0.005, 0.8, -0.015], [0.0, 0.975, -0.008]], 0.056, pal.vesselD, { capColor: pal.vesselA, seg: 12, radial: 7 });
    V([[0.105, 0.69, -0.028], [0.13, 0.87, -0.015], [0.165, 1.035, -0.006]], 0.06, pal.vesselB, { capColor: pal.vesselA, seg: 12, radial: 7 });
    V([[0.205, 0.725, -0.035], [0.265, 0.875, -0.02], [0.325, 0.965, -0.01]], 0.05, pal.vesselD, { capColor: pal.vesselA, seg: 12, radial: 7 });
    // pulmonary trunk & left/right pulmonary arteries (cherry)
    V([[-0.11, 0.19, 0.1], [-0.08, 0.41, 0.1], [-0.02, 0.55, 0.065], [0.1, 0.59, 0.045], [0.22, 0.54, 0.02], [0.33, 0.44, 0.0]], 0.094, pal.vesselA, { capColor: pal.cap, seg: 20, radial: 8 });
    V([[-0.055, 0.45, 0.09], [-0.23, 0.49, 0.075], [-0.41, 0.44, 0.035], [-0.545, 0.385, 0.015]], 0.064, pal.vesselC, { capColor: pal.vesselA, seg: 16, radial: 7 });
    // right pulmonary vein stub & small side branch
    V([[0.35, 0.24, 0.02], [0.46, 0.295, 0.0], [0.55, 0.325, -0.02]], 0.052, pal.vesselD, { capColor: pal.vesselC, seg: 12, radial: 7 });
    V([[-0.39, 0.31, -0.01], [-0.49, 0.35, -0.025], [-0.56, 0.375, -0.04]], 0.042, pal.vesselC, { capColor: pal.vesselA, seg: 12, radial: 7 });

    // 4 ── Coronary artery tree (bright, slightly raised vessels crawling across the surface)
    const A = (pts, r) => addTube(parts, pts, r, pal.coronary, { seg: 20, radial: 5, noStartCap: true, noEndCap: true, capGeometry: capGeo });
    // left anterior descending (main trunk down the front)
    A([[0.03, 0.2, 0.215], [0.012, 0.07, 0.315], [0.025, -0.11, 0.348], [0.085, -0.31, 0.338], [0.165, -0.51, 0.285], [0.245, -0.71, 0.19], [0.285, -0.83, 0.145]], 0.021);
    A([[0.012, 0.07, 0.315], [-0.09, 0.0, 0.33], [-0.215, -0.1, 0.3], [-0.295, -0.26, 0.23], [-0.325, -0.42, 0.185]], 0.015);
    A([[0.025, -0.11, 0.348], [0.15, -0.16, 0.322], [0.25, -0.24, 0.275], [0.315, -0.34, 0.215]], 0.014);
    A([[0.085, -0.31, 0.338], [-0.015, -0.41, 0.31], [-0.095, -0.56, 0.245], [-0.135, -0.69, 0.18]], 0.013);
    A([[0.165, -0.51, 0.285], [0.075, -0.63, 0.235], [0.025, -0.75, 0.165]], 0.011);
    A([[0.25, -0.24, 0.275], [0.205, -0.35, 0.265], [0.175, -0.43, 0.255]], 0.01);
    // right coronary artery (curving down the viewer's left)
    A([[-0.205, 0.1, 0.235], [-0.27, -0.02, 0.245], [-0.32, -0.2, 0.21], [-0.33, -0.4, 0.18], [-0.27, -0.58, 0.15], [-0.18, -0.72, 0.11]], 0.019);
    A([[-0.32, -0.2, 0.21], [-0.22, -0.24, 0.275], [-0.11, -0.33, 0.305], [-0.04, -0.4, 0.31]], 0.013);
    A([[-0.33, -0.4, 0.18], [-0.22, -0.46, 0.225], [-0.12, -0.51, 0.245]], 0.011);
    // small diagonal branch over the conus
    A([[0.155, 0.225, 0.175], [0.2, 0.11, 0.285], [0.265, -0.03, 0.3], [0.31, -0.18, 0.25]], 0.013);

    const geo = mergeParts(parts);
    geo.computeBoundingSphere();
    return geo;
  }

  // ─────────────────────────────────────────────────────────────
  //  RED BLOOD CELL — biconcave disc (erythrocyte)
  // ─────────────────────────────────────────────────────────────
  function buildRBCGeometry(ringsN, segsN) {
    const RINGS = ringsN || 22, SEGS = segsN || 64, T_HALF = 0.23;
    const halfThickness = (rho) => {
      const s = Math.max(0, 1 - rho * rho);
      return T_HALF * Math.sqrt(s) * (0.17 + 3.25 * rho * rho - 2.9 * rho * rho * rho * rho);
    };
    const pos = [], col = [], uv = [], idx = [];
    const cCenter = new T.Color('#ee6475'), cMid = new T.Color('#cf2340'), cRim = new T.Color('#8e0b24');
    const pushVert = (rho, phi, y, isTop) => {
      const wob = 1 + 0.03 * Math.sin(3 * phi + rho * 4.6) + 0.018 * Math.cos(4 * phi - rho * 3.2);
      const rr = rho * wob;
      pos.push(rr * Math.cos(phi), y, rr * Math.sin(phi));
      uv.push(phi / (Math.PI * 2), clamp(y / T_HALF * 0.5 + 0.5, 0, 1));
      let c;
      if (rho < 0.52) c = cCenter.clone().lerp(cMid, smoothstep(0.0, 0.52, rho));
      else c = cMid.clone().lerp(cRim, smoothstep(0.52, 1.0, rho));
      const n = 0.9 + 0.16 * Math.sin(phi * 5 + rho * 14) * Math.sin(rho * 9.0 + 1.3);
      c.multiplyScalar(n * (isTop ? 1.02 : 0.9));
      col.push(c.r, c.g, c.b);
      return pos.length / 3 - 1;
    };
    const topStart = 0, botStart = 0;
    // top pole
    const topPole = pushVert(0, 0, halfThickness(0), true);
    // rings for both halves built separately
    const topRings = []; // ring index arrays; last ring = rim
    for (let r = 1; r <= RINGS; r++) {
      const rho = r / RINGS; const y = r === RINGS ? 0 : halfThickness(rho);
      const ring = [];
      for (let s = 0; s <= SEGS; s++) ring.push(pushVert(rho, (s / SEGS) * Math.PI * 2, y, true));
      topRings.push(ring);
    }
    // bottom: rings from RINGS-1 down to 1 then pole
    const botRings = []; // bottom ring at rho=r/RINGS, stored in ascending rho order 1..RINGS-1
    for (let r = 1; r < RINGS; r++) {
      const rho = r / RINGS; const ring = [];
      for (let s = 0; s <= SEGS; s++) ring.push(pushVert(rho, (s / SEGS) * Math.PI * 2, -halfThickness(rho), false));
      botRings.push(ring);
    }
    const botPole = pushVert(0, 0, -halfThickness(0), false);
    const rim = topRings[RINGS - 1];

    // top fan
    for (let s = 0; s < SEGS; s++) idx.push(topPole, topRings[0][s + 1], topRings[0][s]);
    // top rings (outward/up normal): (a_s, a_s+1, b_s) + (a_s+1, b_s+1, b_s)
    for (let r = 0; r < RINGS - 1; r++) {
      const a = topRings[r], b = topRings[r + 1];
      for (let s = 0; s < SEGS; s++) {
        idx.push(a[s], a[s + 1], b[s]);
        idx.push(a[s + 1], b[s + 1], b[s]);
      }
    }
    // bottom rim → down to inner rings (reverse winding)
    for (let s = 0; s < SEGS; s++) {
      const i0 = s, i1 = s + 1;
      idx.push(rim[i0], botRings[botRings.length - 1][i1], botRings[botRings.length - 1][i0]);
      idx.push(rim[i0], rim[i1], botRings[botRings.length - 1][i1]);
    }
    for (let r = botRings.length - 1; r > 0; r--) {
      const a = botRings[r], b = botRings[r - 1];
      for (let s = 0; s < SEGS; s++) {
        idx.push(a[s], a[s + 1], b[s]);
        idx.push(a[s + 1], b[s + 1], b[s]);
      }
    }
    // bottom fan
    const inner = botRings[0];
    for (let s = 0; s < SEGS; s++) idx.push(botPole, inner[s], inner[s + 1]);

    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }

  // ─────────────────────────────────────────────────────────────
  //  BLOOD VESSEL TUNNEL / ENVIRONMENT GEOMETRY
  // ─────────────────────────────────────────────────────────────
  const TUNNEL = { L: 90, rx: 9.2, ry: 8.0, cy: 1.2, thetaStart: Math.PI + 0.24, thetaEnd: -0.24 };
  AURA.TUNNEL = TUNNEL;

  function buildTunnelGeometry() {
    const { L, rx, ry, cy, thetaStart, thetaEnd } = TUNNEL;
    const segZ = 40, segT = 52;
    const pos = [], uv = [], idx = [];
    for (let iz = 0; iz <= segZ; iz++) {
      const z = -L / 2 + (L * iz) / segZ;
      for (let it = 0; it <= segT; it++) {
        const u = it / segT;
        const th = thetaStart + (thetaEnd - thetaStart) * u;
        pos.push(rx * Math.cos(th), cy + ry * Math.sin(th), z);
        uv.push(u, iz / segZ);
      }
    }
    for (let iz = 0; iz < segZ; iz++) {
      for (let it = 0; it < segT; it++) {
        const a = iz * (segT + 1) + it, b = a + 1, c = a + segT + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }

  function buildRibGeometry() {
    const { rx, ry, cy, thetaStart, thetaEnd } = TUNNEL;
    const pts = [];
    for (let i = 0; i <= 26; i++) {
      const th = lerp(thetaStart, thetaEnd, i / 26);
      pts.push([rx * Math.cos(th) * 0.985, cy + ry * Math.sin(th) * 0.985, 0]);
    }
    return tubeGeo(pts, 0.13, 56, 7);
  }

  function buildBranchClusterGeometry(side) {
    const s = side; // -1 left wall, +1 right wall
    const parts = [];
    const white = '#ffffff';
    addTube(parts, [[0, 0, 0], [-s * 0.35, 0.15, 0.42], [-s * 0.7, 0.36, 0.9], [-s * 0.95, 0.74, 1.2]], 0.3, white, { seg: 18, radial: 9 });
    addTube(parts, [[-s * 0.52, 0.26, 0.7], [-s * 0.86, 0.74, 1.02], [-s * 0.8, 1.34, 1.25], [-s * 0.96, 1.74, 1.55]], 0.17, white, { seg: 16, radial: 8 });
    addTube(parts, [[-s * 0.78, 0.6, 1.0], [-s * 1.3, 0.9, 1.34], [-s * 1.64, 1.26, 1.7]], 0.13, white, { seg: 14, radial: 7 });
    addTube(parts, [[-s * 0.9, 0.84, 0.98], [-s * 1.06, 0.45, 1.6], [-s * 1.36, 0.2, 2.05]], 0.12, white, { seg: 14, radial: 7 });
    addTube(parts, [[-s * 0.84, 1.05, 1.14], [-s * 1.2, 1.36, 1.36], [-s * 1.46, 1.74, 1.42]], 0.085, white, { seg: 12, radial: 6 });
    return mergeParts(parts);
  }

  AURA.build = { mergeParts, makeMatrix, tubeGeo, addTube, buildHeartGeometry, buildRBCGeometry, buildTunnelGeometry, buildRibGeometry, buildBranchClusterGeometry, HEART_PALETTES };
})();
