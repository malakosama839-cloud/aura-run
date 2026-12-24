/* ═══════════════════════════════════════════════════════════════
   AURA RUN — Entity factories + particle / shockwave FX
   Attached to AURA.World.prototype (loads after world.js)
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const AURA = window.AURA;
  const T = window.THREE;
  const { clamp, lerp, damp } = AURA.math;
  const TAU = Math.PI * 2;
  const P = AURA.World.prototype;
  const OWN = { userData: { owned: true } };

  function own(mat) { mat.userData = mat.userData || {}; mat.userData.owned = true; return mat; }
  function additiveMat(color, opacity, extra) {
    return own(new T.MeshBasicMaterial(Object.assign({ color, transparent: true, opacity: opacity == null ? 0.8 : opacity, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }, extra || {})));
  }

  // ─────────────────────────────────────────────────────────────
  //  Shared geometries & materials
  // ─────────────────────────────────────────────────────────────
  P._buildFactories = function () {
    const B = AURA.build;
    const glow = AURA.glowTexture('rgba(255,255,255,0.98)', 'rgba(255,255,255,0.4)', 128);
    this.tex = { glow };
    this.geos = {
      heart: { red: B.buildHeartGeometry('red'), gold: B.buildHeartGeometry('gold'), special: B.buildHeartGeometry('special') },
      rbc: B.buildRBCGeometry(),
    };
    this.geos.rbcEdges = new T.EdgesGeometry(this.geos.rbc, 24);

    this.mats = Object.assign(this.mats || {}, {
      heart: {
        red: new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.06, clearcoat: 0.95, clearcoatRoughness: 0.2, emissive: 0x6e0b1e, emissiveIntensity: 0.42, envMapIntensity: 1.3 }),
        gold: new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.62, clearcoat: 1, clearcoatRoughness: 0.16, emissive: 0xffa425, emissiveIntensity: 0.55, envMapIntensity: 1.75 }),
        special: new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.18, emissive: 0xff2f8f, emissiveIntensity: 0.68, envMapIntensity: 1.5 }),
      },
      rbc: new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.26, emissive: 0x590814, emissiveIntensity: 0.42, envMapIntensity: 1.2, side: T.DoubleSide }),
    });

    // Zone gate arch geometry (seen ~every sector boundary)
    const pts = [];
    const th0 = Math.PI + 0.152, th1 = -0.152;
    for (let i = 0; i <= 36; i++) {
      const th = lerp(th0, th1, i / 36);
      pts.push(new T.Vector3(8.9 * Math.cos(th), 1.2 + 7.72 * Math.sin(th), 0));
    }
    const curve = new T.CatmullRomCurve3(pts, false, 'catmullrom', 0.25);
    this.geos.gate = new T.TubeGeometry(curve, 88, 0.18, 10, false);
    this.geos.gateGlow = new T.TubeGeometry(curve, 72, 0.52, 8, false);
    this.geos.gateBead = new T.TorusGeometry(0.34, 0.1, 8, 20);

    this._buildPowerupTemplates();
    this._buildFX();
  };

  // ─────────────────────────────────────────────────────────────
  //  POWER-UP 3D ICONS (templates cloned per spawn)
  // ─────────────────────────────────────────────────────────────
  P._buildPowerupTemplates = function () {
    const glow = this.tex.glow;
    const ring = (r, tube, color, opacity, opacity2) => [new T.Mesh(new T.TorusGeometry(r, tube, 8, 56), additiveMat(color, opacity, opacity2 || null))];
    const sprite = (color, scale, opacity) => {
      const s = new T.Sprite(new T.SpriteMaterial({ map: glow, color, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false }));
      s.scale.setScalar(scale);
      return s;
    };
    const named = (o, n) => { o.name = n; return o; };
    this.templates = {};

    // ── GOLDEN HEART ────────────────────────────────────────────
    {
      const g = new T.Group();
      const icon = named(new T.Group(), 'icon');
      const mesh = new T.Mesh(this.geos.heart.gold, this.mats.heart.gold);
      mesh.scale.setScalar(1.08);
      icon.add(mesh);
      g.add(icon);
      const r1 = new T.Mesh(new T.TorusGeometry(1.12, 0.022, 8, 64), additiveMat(0xffd36a, 0.8));
      r1.name = 'ringA'; r1.rotation.x = 1.2; g.add(r1);
      const r2 = new T.Mesh(new T.TorusGeometry(1.35, 0.015, 8, 64), additiveMat(0xfff1c2, 0.55));
      r2.name = 'ringB'; r2.rotation.x = 1.35; r2.rotation.z = 0.5; g.add(r2);
      const sp = sprite(0xffc44d, 4.6, 0.7); sp.name = 'glow'; g.add(sp);
      this.templates.golden = g;
    }
    // ── ELECTRICAL PULSE ────────────────────────────────────────
    {
      const g = new T.Group();
      const icon = named(new T.Group(), 'icon');
      const shape = new T.Shape();
      shape.moveTo(0.14, 0.88); shape.lineTo(-0.46, 0.04); shape.lineTo(-0.08, 0.04);
      shape.lineTo(-0.2, -0.9); shape.lineTo(0.48, 0.0); shape.lineTo(0.1, 0.0);
      shape.lineTo(0.32, 0.88); shape.closePath();
      const boltGeo = new T.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.035, bevelThickness: 0.035, curveSegments: 4 });
      boltGeo.center();
      const boltMat = new T.MeshStandardMaterial({ color: 0xd9fbff, roughness: 0.18, metalness: 0.35, emissive: 0x38cfff, emissiveIntensity: 1.9, envMapIntensity: 1.5 });
      const bolt = new T.Mesh(boltGeo, boltMat);
      bolt.scale.setScalar(0.95);
      icon.add(bolt);
      const wire = new T.Mesh(boltGeo, new T.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.28, blending: T.AdditiveBlending, depthWrite: false }));
      wire.scale.setScalar(1.03);
      icon.add(wire);
      g.add(icon);
      const r1 = new T.Mesh(new T.TorusGeometry(1.08, 0.024, 8, 64), additiveMat(0x7df9ff, 0.85));
      r1.name = 'ringA'; r1.rotation.x = 1.25; g.add(r1);
      const r2 = new T.Mesh(new T.TorusGeometry(1.3, 0.016, 8, 64), additiveMat(0xffffff, 0.55));
      r2.name = 'ringB'; r2.rotation.x = 1.4; r2.rotation.z = -0.55; g.add(r2);
      // orbiting spark dots
      const sparks = new T.Group(); sparks.name = 'sparks';
      for (let i = 0; i < 3; i++) {
        const s = new T.Mesh(new T.OctahedronGeometry(0.1, 0), additiveMat(0xd9fbff, 0.95, { blending: T.AdditiveBlending }));
        s.position.set(Math.cos(i * 2.1) * 1.2, Math.sin(i * 2.1) * 0.8, Math.sin(i * 3.0) * 0.4);
        sparks.add(s);
      }
      g.add(sparks);
      const sp = sprite(0x62e8ff, 4.8, 0.72); sp.name = 'glow'; g.add(sp);
      this.templates.pulse = g;
    }
    // ── REGENERATION ────────────────────────────────────────────
    {
      const g = new T.Group();
      const icon = named(new T.Group(), 'icon');
      const capMat = new T.MeshPhysicalMaterial({ color: 0xffe6ee, roughness: 0.16, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.15, emissive: 0xff5c8a, emissiveIntensity: 0.28, envMapIntensity: 1.5 });
      const cap = new T.Mesh(new T.CapsuleGeometry(0.36, 0.74, 8, 20), capMat);
      cap.rotation.z = -0.62;
      icon.add(cap);
      // glossy seam rings around capsule
      for (const y of [-0.2, 0.2]) {
        const seam = new T.Mesh(new T.TorusGeometry(0.365, 0.022, 8, 28), new T.MeshStandardMaterial({ color: 0xff7ba3, roughness: 0.3, metalness: 0.45, emissive: 0xff3d7a, emissiveIntensity: 0.7 }));
        seam.position.y = y; seam.rotation.x = Math.PI / 2; cap.add(seam);
      }
      // glowing medical cross on the front face
      const crossMat = new T.MeshStandardMaterial({ color: 0xfff3f6, roughness: 0.2, metalness: 0.2, emissive: 0xff3d7a, emissiveIntensity: 1.7 });
      const cross = new T.Group();
      const c1 = new T.Mesh(new T.BoxGeometry(0.16, 0.52, 0.08), crossMat);
      const c2 = new T.Mesh(new T.BoxGeometry(0.52, 0.16, 0.08), crossMat);
      cross.add(c1, c2);
      cross.position.set(0.02, 0.0, 0.34);
      icon.add(cross);
      g.add(icon);
      const r1 = new T.Mesh(new T.TorusGeometry(1.1, 0.022, 8, 64), additiveMat(0xff9fc4, 0.82));
      r1.name = 'ringA'; r1.rotation.x = 1.25; g.add(r1);
      const r2 = new T.Mesh(new T.TorusGeometry(1.32, 0.015, 8, 64), additiveMat(0xa8ffe2, 0.5));
      r2.name = 'ringB'; r2.rotation.x = 1.42; r2.rotation.z = 0.4; g.add(r2);
      const sp = sprite(0xff77a8, 4.7, 0.68); sp.name = 'glow'; g.add(sp);
      this.templates.regen = g;
    }
    // ── DEEPMYO SCANNER ─────────────────────────────────────────
    {
      const g = new T.Group();
      const icon = named(new T.Group(), 'icon');
      const coreGeo = new T.IcosahedronGeometry(0.56, 0);
      const core = new T.Mesh(coreGeo, new T.MeshPhysicalMaterial({ color: 0x1c0a26, roughness: 0.16, metalness: 0.7, clearcoat: 1, emissive: 0x5a1f7a, emissiveIntensity: 0.5, envMapIntensity: 1.6 }));
      icon.add(core);
      const edges = new T.LineSegments(new T.EdgesGeometry(coreGeo), new T.LineBasicMaterial({ color: 0xff9fd0, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }));
      edges.scale.setScalar(1.015);
      icon.add(edges);
      const inner = new T.Mesh(new T.OctahedronGeometry(0.25, 0), additiveMat(0xff9fd0, 0.9));
      icon.add(inner);
      // stacked scan slices
      for (let i = 0; i < 3; i++) {
        const rr = new T.Mesh(new T.RingGeometry(0.62 + i * 0.06, 0.7 + i * 0.06, 48), additiveMat(i === 1 ? 0x9af3ff : 0xff6fb5, 0.72));
        rr.rotation.x = Math.PI / 2;
        rr.position.y = (i - 1) * 0.47;
        rr.name = 'scanSlice' + i;
        icon.add(rr);
      }
      g.add(icon);
      const r1 = new T.Mesh(new T.TorusGeometry(1.1, 0.022, 8, 64), additiveMat(0xff7fc2, 0.82));
      r1.name = 'ringA'; r1.rotation.x = 1.2; g.add(r1);
      const r2 = new T.Mesh(new T.TorusGeometry(1.32, 0.015, 8, 64), additiveMat(0x9af3ff, 0.52));
      r2.name = 'ringB'; r2.rotation.x = 1.38; r2.rotation.z = -0.4; g.add(r2);
      const sp = sprite(0xff6fb5, 4.8, 0.68); sp.name = 'glow'; g.add(sp);
      this.templates.scanner = g;
    }
  };

  // ─────────────────────────────────────────────────────────────
  //  SPAWN API
  // ─────────────────────────────────────────────────────────────
  P.spawnHeart = function (x, y, z, kind) {
    kind = kind === 'gold' ? 'gold' : kind === 'special' || kind === 'core' ? 'special' : 'red';
    const group = new T.Group();
    const mesh = new T.Mesh(this.geos.heart[kind], this.mats.heart[kind]);
    const sc = kind === 'gold' ? 0.84 : kind === 'special' ? 0.82 : 0.74;
    mesh.scale.setScalar(sc);
    group.add(mesh);
    const glowMat = new T.SpriteMaterial({ map: this.tex.glow, color: kind === 'gold' ? 0xffc44d : kind === 'special' ? 0xff5fb8 : 0xff4f70, transparent: true, opacity: 0.62, blending: T.AdditiveBlending, depthWrite: false });
    const glow = new T.Sprite(glowMat);
    glow.scale.setScalar(kind === 'red' ? 2.15 : 2.95);
    group.add(glow);
    const rings = [];
    const mkRing = (r, col, op, rx, rz) => {
      const m = new T.Mesh(new T.TorusGeometry(r, 0.018, 6, 44), additiveMat(col, op));
      m.rotation.set(rx, 0, rz);
      group.add(m);
      rings.push(m);
    };
    if (kind === 'gold') { mkRing(0.98, 0xffd36a, 0.75, 1.25, 0.2); mkRing(1.18, 0xfff2c4, 0.45, 1.42, -0.5); }
    else if (kind === 'special') { mkRing(0.92, 0x9af3ff, 0.7, 1.2, 0.5); mkRing(1.12, 0xff7fc8, 0.6, 1.45, -0.4); }
    group.position.set(x, y, z);
    this.scene.add(group);
    const e = {
      type: 'heart', kind, x, y, z, prevZ: z, baseY: y, group, mesh, glow, glowMat, rings,
      phase: Math.random() * TAU, seed: Math.random(), alive: true, dead: false, radius: 0.86,
      spin: 1.9 + Math.random() * 0.5,
    };
    this.entities.push(e);
    return e;
  };

  const OBS_SPECS = {
    full: { r: 1.38, cy: 1.72, ry: 1.72, ringColor: 0xff3d5e, ringR: 1.22, ringOp: 0.78, tilt: Math.PI / 2, label: 'BLOCK' },
    low: { r: 1.32, cy: 0.73, ry: 0.55, ringColor: 0xffc15e, ringR: 1.36, ringOp: 0.82, tilt: 0.105, label: 'JUMP' },
    high: { r: 1.3, cy: 2.88, ry: 2.62, ringColor: 0x7df9ff, ringR: 1.2, ringOp: 0.78, tilt: Math.PI / 2, label: 'SLIDE' },
  };

  P.spawnObstacle = function (x, z, kind) {
    kind = OBS_SPECS[kind] ? kind : 'full';
    const S = OBS_SPECS[kind];
    const group = new T.Group();
    group.position.set(x, 0, z);
    const orient = new T.Group();
    orient.position.y = S.cy;
    const jitter = (this._seed = (this._seed || 17) * 16807 % 2147483647) / 2147483647 - 0.5;
    if (kind === 'low') orient.rotation.set(S.tilt + jitter * 0.06, 0, jitter * 0.14);
    else orient.rotation.set(S.tilt + jitter * 0.09, jitter * 0.18, jitter * 0.12);
    group.add(orient);
    const disc = new T.Mesh(this.geos.rbc, this.mats.rbc);
    disc.scale.setScalar(S.r);
    orient.add(disc);
    // additive scanning mesh (toggled by the DeepMyo Scanner)
    const scanMat = own(new T.LineBasicMaterial({ color: 0xa8f6ff, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false }));
    const scanLines = new T.LineSegments(this.geos.rbcEdges, scanMat);
    scanLines.scale.setScalar(S.r * 1.012);
    scanLines.visible = false;
    scanLines.renderOrder = 9;
    orient.add(scanLines);
    // floor footprint rings — colour coded hazard language
    const ringMat = additiveMat(S.ringColor, S.ringOp);
    const ring = new T.Mesh(new T.RingGeometry(S.ringR * 0.9, S.ringR, 56), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.045;
    group.add(ring);
    const ringMat2 = additiveMat(S.ringColor, 0.26);
    const ring2 = new T.Mesh(new T.RingGeometry(S.ringR * 1.24, S.ringR * 1.29, 56), ringMat2);
    ring2.rotation.x = -Math.PI / 2;
    ring2.position.y = 0.04;
    group.add(ring2);
    const scanRingMat = additiveMat(0x9af3ff, 0.9);
    const scanRing = new T.Mesh(new T.RingGeometry(1.42, 1.52, 48), scanRingMat);
    scanRing.rotation.x = -Math.PI / 2;
    scanRing.position.y = 0.06;
    scanRing.visible = false;
    group.add(scanRing);
    // low/high directional beacon glow bar
    if (kind === 'low') {
      const glowBar = new T.Mesh(new T.CylinderGeometry(0.09, 0.42, 0.3, 20, 1, true), additiveMat(0xffb347, 0.34));
      glowBar.position.y = 0.22;
      group.add(glowBar);
    } else if (kind === 'high') {
      const glowBar = new T.Mesh(new T.CylinderGeometry(0.42, 0.09, 0.45, 20, 1, true), additiveMat(0x7df9ff, 0.3));
      glowBar.position.y = 1.32;
      group.add(glowBar);
    }
    this.scene.add(group);
    const e = {
      type: 'obstacle', kind, x, z, y: S.cy, prevZ: z, group, orient, disc, scanLines, scanRing,
      phase: Math.random() * TAU, seed: jitter, alive: true, dead: false,
      radiusX: 1.06, bottom: S.cy - S.ry, top: S.cy + S.ry, ring, ring2, ringMat, ringMat2, scanMat, scanRingMat,
      spin: (kind === 'low' ? 0.75 : 1.15) + Math.abs(jitter) * 0.8,
    };
    this.entities.push(e);
    return e;
  };

  P.spawnPowerup = function (x, z, type) {
    type = this.templates[type] ? type : 'golden';
    const group = new T.Group();
    group.position.set(x, 0, z);
    const float = new T.Group();
    float.position.y = 1.46;
    const model = this.templates[type].clone(true);
    // cloned additive materials must be per-instance for fade animation
    const owned = [];
    model.traverse((o) => {
      if (o.isMesh || o.isSprite) {
        if (o.material && o.material.userData && o.material.userData.owned) { o.material = o.material.clone(); own(o.material); owned.push(o.material); }
      }
    });
    float.add(model);
    group.add(float);
    const colMap = { golden: 0xffc44d, pulse: 0x6ee9ff, regen: 0xff86b2, scanner: 0xff7fc2 };
    const ringMat = additiveMat(colMap[type], 0.6);
    const pRing = new T.Mesh(new T.RingGeometry(0.9, 1.02, 48), ringMat);
    pRing.rotation.x = -Math.PI / 2;
    pRing.position.y = 0.045;
    group.add(pRing);
    const ringMat2 = additiveMat(colMap[type], 0.24);
    const pRing2 = new T.Mesh(new T.RingGeometry(1.24, 1.3, 48), ringMat2);
    pRing2.rotation.x = -Math.PI / 2;
    pRing2.position.y = 0.04;
    group.add(pRing2);
    // vertical light column
    const beamMat = additiveMat(colMap[type], 0.1, { side: T.DoubleSide });
    const beam = new T.Mesh(new T.CylinderGeometry(0.75, 1.0, 1.5, 28, 1, true), beamMat);
    beam.position.y = 0.78;
    group.add(beam);
    this.scene.add(group);
    const e = {
      type: 'power', kind: type, x, z, y: 1.46, baseY: 1.46, prevZ: z, group, float, model,
      icon: model.getObjectByName('icon'), ringA: model.getObjectByName('ringA'), ringB: model.getObjectByName('ringB'),
      glow: model.getObjectByName('glow'), sparks: model.getObjectByName('sparks'),
      slices: [model.getObjectByName('scanSlice0'), model.getObjectByName('scanSlice1'), model.getObjectByName('scanSlice2')].filter(Boolean),
      phase: Math.random() * TAU, alive: true, dead: false, radius: 1.2, owned, ringMat, ringMat2, beamMat,
      baseEmissive: { glow: model.getObjectByName('glow') ? model.getObjectByName('glow').material.opacity : 0.6 },
    };
    this.entities.push(e);
    return e;
  };

  P.spawnGate = function (z, zoneIdx) {
    const group = new T.Group();
    const c = this.cur;
    const col = c.accent2.clone().lerp(c.key, 0.35);
    const m1 = own(new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92, blending: T.AdditiveBlending, depthWrite: false }));
    const m2 = own(new T.MeshBasicMaterial({ color: c.accent.clone(), transparent: true, opacity: 0.2, blending: T.AdditiveBlending, depthWrite: false }));
    const arc = new T.Mesh(this.geos.gate, m1);
    const halo = new T.Mesh(this.geos.gateGlow, m2);
    group.add(arc, halo);
    // floating gate beads along the arch
    for (let i = 0; i < 5; i++) {
      const a = Math.PI + 0.3 - (i / 4) * (Math.PI + 0.6);
      const bead = new T.Mesh(this.geos.gateBead, m1);
      bead.position.set(8.35 * Math.cos(a), 1.2 + 7.25 * Math.sin(a), 0.25);
      bead.scale.setScalar(0.6 + (i % 2) * 0.35);
      group.add(bead);
    }
    group.position.z = z;
    this.scene.add(group);
    const e = { type: 'gate', kind: 'gate', x: 0, y: 3, z, prevZ: z, group, arc, halo, alive: true, dead: false, radius: 0, phase: zoneIdx || 0 };
    this.entities.push(e);
    return e;
  };

  P.removeEntity = function (e) {
    if (!e || e.dead) return;
    e.dead = true; e.alive = false;
  };

  P._disposeEntity = function (e) {
    if (e.group && e.group.parent) e.group.parent.remove(e.group);
    if (e.group) {
      e.group.traverse((o) => {
        if (o.material && o.material.userData && o.material.userData.owned) {
          if (o.isSprite && o.material.map && o.material.map !== this.tex.glow) o.material.map.dispose();
          o.material.dispose();
        }
      });
    }
  };

  // ─────────────────────────────────────────────────────────────
  //  ENTITY ANIMATION & RECYCLING
  // ─────────────────────────────────────────────────────────────
  P._updateEntities = function (dt, delta, time, view) {
    const arr = this.entities;
    const scanOn = this.scanActive;
    for (let i = arr.length - 1; i >= 0; i--) {
      const e = arr[i];
      e.prevZ = e.z;
      e.z += delta;
      if (e.dead || e.z > 15) {
        this._disposeEntity(e);
        arr.splice(i, 1);
        continue;
      }
      if (e.type === 'heart') {
        e.group.position.set(e.x, e.baseY + Math.sin(time * 2.7 + e.phase) * 0.13, e.z);
        e.mesh.rotation.y = time * e.spin + e.phase;
        e.mesh.rotation.z = Math.sin(time * 1.35 + e.phase) * 0.1;
        e.glowMat.opacity = 0.5 + 0.18 * Math.sin(time * 4.2 + e.phase) + (e.kind === 'red' ? 0 : 0.1);
        if (e.kind === 'gold') { e.glow.scale.setScalar(2.85 + Math.sin(time * 3.6 + e.phase) * 0.25); }
        for (let k = 0; k < e.rings.length; k++) {
          const r = e.rings[k];
          r.rotation.z += dt * (0.8 + k * 0.45) * (k % 2 ? -1 : 1);
          r.rotation.x += dt * 0.35 * (k % 2 ? 1 : -1);
        }
      } else if (e.type === 'obstacle') {
        e.group.position.z = e.z;
        e.disc.rotation.y = time * e.spin + e.phase;
        // subtle hover sway on low / high floaters
        if (e.kind === 'low') e.orient.position.y = 0.73 + Math.sin(time * 2.1 + e.phase) * 0.035;
        else if (e.kind === 'high') e.orient.position.y = 2.88 + Math.sin(time * 1.8 + e.phase) * 0.06;
        else e.orient.position.y = 1.72 + Math.sin(time * 1.5 + e.phase) * 0.04;
        const pulse = 0.65 + 0.35 * Math.sin(time * 4.0 + e.phase);
        e.ringMat.opacity = (e.kind === 'full' ? 0.56 : 0.62) + 0.22 * pulse;
        e.ring2.rotation.z = time * 0.4 + e.phase;
        const showScan = scanOn && e.z < 3.4 && e.z > -78;
        e.scanLines.visible = showScan;
        e.scanRing.visible = showScan;
        if (showScan) {
          const a = time * 5.0 + e.phase;
          e.scanMat.opacity = 0.62 + 0.34 * Math.sin(a);
          e.scanRingMat.opacity = 0.55 + 0.4 * Math.sin(a * 0.8);
          e.scanRing.scale.setScalar(1 + 0.1 * Math.sin(a * 0.7));
          e.scanLines.rotation.y = time * 0.8;
          // beacon pillars rising from the scanned obstacle's lane edges
        }
      } else if (e.type === 'power') {
        e.group.position.z = e.z;
        e.float.position.y = 1.46 + Math.sin(time * 2.2 + e.phase) * 0.14;
        if (e.icon) {
          if (e.kind === 'regen') e.icon.rotation.y = Math.sin(time * 1.3 + e.phase) * 0.55;
          else e.icon.rotation.y = time * (e.kind === 'scanner' ? 0.9 : 1.5) + e.phase;
          if (e.kind === 'scanner') e.icon.rotation.x = Math.sin(time * 0.7) * 0.15;
        }
        if (e.ringA) { e.ringA.rotation.z = time * 0.9; e.ringA.rotation.x = 1.22 + Math.sin(time * 0.8) * 0.18; }
        if (e.ringB) { e.ringB.rotation.z = -time * 0.7; e.ringB.rotation.x = 1.36 + Math.cos(time * 0.65) * 0.16; }
        if (e.sparks) { e.sparks.rotation.y = time * 1.8; e.sparks.rotation.z = Math.sin(time * 1.2) * 0.4; }
        for (let k = 0; k < e.slices.length; k++) {
          e.slices[k].rotation.z = time * (1.2 + k * 0.4) * (k % 2 ? -1 : 1);
          const s = 1 + 0.12 * Math.sin(time * 3.4 + k * 1.1);
          e.slices[k].scale.setScalar(s);
        }
        const twinkle = 0.58 + 0.2 * Math.sin(time * 4.2 + e.phase);
        for (const m of e.owned) if (m.isSpriteMaterial) m.opacity = twinkle;
        e.ringMat.opacity = 0.45 + 0.25 * Math.sin(time * 3.6 + e.phase);
        e.ringMat2.opacity = 0.2 + 0.12 * Math.sin(time * 2.8 + 1 + e.phase);
        e.beamMat.opacity = 0.08 + 0.05 * Math.sin(time * 3.0 + e.phase);
      } else if (e.type === 'gate') {
        e.group.position.z = e.z;
        const p = 0.75 + 0.25 * Math.sin(time * 3.2 + e.phase);
        e.arc.material.opacity = 0.75 + 0.2 * p;
        e.halo.material.opacity = 0.14 + 0.1 * p;
        e.halo.scale.setScalar(1 + 0.025 * Math.sin(time * 2.2));
      }
    }
  };

  // ─────────────────────────────────────────────────────────────
  //  PARTICLE + RING FX
  // ─────────────────────────────────────────────────────────────
  const BURSTS = {
    heart: { n: 14, colors: ['#ff6b85', '#ffb1c0', '#ffe7eb', '#d02a46'], speed: [2.2, 5.2], up: 2.0, gravity: 3.0, drag: 0.965, size: [0.12, 0.26], life: [0.38, 0.72],
      rings: [{ color: '#ff5674', start: 0.3, end: 1.75, duration: 0.4, opacity: 0.8 }] },
    gold: { n: 28, colors: ['#ffe08a', '#ffc247', '#fff6d8', '#ffae2e'], speed: [2.8, 7.2], up: 2.8, gravity: 2.2, drag: 0.968, size: [0.16, 0.36], life: [0.55, 1.0],
      rings: [{ color: '#ffd36a', start: 0.35, end: 2.9, duration: 0.55, opacity: 0.92 }, { color: '#fff3cf', start: 0.2, end: 1.7, duration: 0.38, opacity: 0.7, delay: 0.05 }] },
    core: { n: 32, colors: ['#9af3ff', '#ff7fc8', '#ffffff', '#ffb3e0'], speed: [3.0, 7.8], up: 2.6, gravity: 1.6, drag: 0.97, size: [0.16, 0.36], life: [0.55, 1.05],
      rings: [{ color: '#ff6fc0', start: 0.35, end: 3.0, duration: 0.55, opacity: 0.9 }, { color: '#9af3ff', start: 0.25, end: 2.3, duration: 0.48, opacity: 0.8, delay: 0.06 }] },
    power: { n: 40, colors: ['#ffffff', '#ffe7ef', '#ff9fc8', '#7df9ff'], speed: [3.2, 8.6], up: 3.4, gravity: 1.2, drag: 0.965, size: [0.16, 0.38], life: [0.55, 1.05],
      rings: [{ color: '#ffffff', start: 0.3, end: 3.4, duration: 0.6, opacity: 0.85 }, { color: '#ff7fc2', start: 0.2, end: 2.2, duration: 0.46, opacity: 0.72, delay: 0.07 }] },
    hit: { n: 28, colors: ['#ff4d67', '#ff9aa8', '#ffffff', '#7a0c22', '#ffc36b'], speed: [3.5, 9.5], up: 3.2, gravity: 9.0, drag: 0.955, size: [0.13, 0.3], life: [0.35, 0.72],
      rings: [{ color: '#ff3d5e', start: 0.3, end: 2.6, duration: 0.45, opacity: 0.9, follow: true, fy: 1.15 }] },
    shatter: { n: 32, colors: ['#ff5b76', '#c51f3b', '#ffd0d8', '#8e0b24'], speed: [4.5, 11.5], up: 3.6, gravity: 8.5, drag: 0.96, size: [0.15, 0.34], life: [0.4, 0.8],
      rings: [{ color: '#ffd36a', start: 0.4, end: 3.2, duration: 0.45, opacity: 0.9 }] },
    shield: { n: 22, colors: ['#ffd0e4', '#ff9fc8', '#ffffff', '#9af3ff'], speed: [2.4, 5.6], up: 2.4, gravity: 1.0, drag: 0.96, size: [0.13, 0.28], life: [0.45, 0.85],
      rings: [{ color: '#ff9fc8', start: 0.4, end: 2.6, duration: 0.5, opacity: 0.85, follow: true, fy: 1.1 }] },
    heal: { n: 24, colors: ['#a8ffe2', '#ffb3d1', '#ffffff', '#ff7fb0'], speed: [1.8, 4.6], up: 3.6, gravity: -2.0, drag: 0.965, size: [0.13, 0.28], life: [0.55, 0.95],
      rings: [{ color: '#a8ffe2', start: 0.35, end: 2.6, duration: 0.55, opacity: 0.85, follow: true, fy: 1.05 }, { color: '#ff9fc8', start: 0.25, end: 2.0, duration: 0.5, opacity: 0.7, follow: true, fy: 1.05, delay: 0.08 }] },
    boost: { n: 26, colors: ['#7df9ff', '#ffffff', '#8fb4ff', '#d7fcff'], speed: [4.0, 9.0], up: 1.8, gravity: 0.4, drag: 0.94, size: [0.14, 0.32], life: [0.4, 0.8],
      rings: [{ color: '#7df9ff', start: 0.45, end: 3.4, duration: 0.5, opacity: 0.85, follow: true, fy: 1.15 }] },
    zone: { n: 52, colors: ['#ffffff', '#ffe3ba', '#ffd36a', '#9af3ff'], speed: [4.5, 11.0], up: 2.4, gravity: 1.0, drag: 0.96, size: [0.18, 0.42], life: [0.6, 1.15],
      rings: [{ color: '#ffe3ba', start: 2.2, end: 9.0, duration: 0.9, opacity: 0.75, carry: 0.45 }] },
  };
  const _burstCache = {};
  function getBurst(kind) {
    if (_burstCache[kind]) return _burstCache[kind];
    const base = BURSTS[kind] || BURSTS.heart;
    const out = Object.assign({}, base, { colors: base.colors.map((h) => new T.Color(h)) });
    _burstCache[kind] = out;
    return out;
  }

  P._buildFX = function () {
    // ── GPU-ish particles (single dynamic Points buffer) ────────
    const CAP = 520;
    const pos = new Float32Array(CAP * 3), col = new Float32Array(CAP * 3), size = new Float32Array(CAP), alpha = new Float32Array(CAP);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new T.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new T.BufferAttribute(size, 1));
    geo.setAttribute('aAlpha', new T.BufferAttribute(alpha, 1));
    geo.boundingSphere = new T.Sphere(new T.Vector3(0, 0, -50), 400);
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uPixelFactor: { value: 700 } },
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
        uniform float uPixelFactor;
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vColor = aColor; vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * uPixelFactor / max(0.25, -mv.z), 1.0, 120.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vec2 c = gl_PointCoord - 0.5; float d = length(c);
          float a = smoothstep(0.5, 0.04, d);
          if (a < 0.01) discard;
          gl_FragColor = vec4(vColor * (0.8 + 0.55 * a), a * vAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const points = new T.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 20;
    this.scene.add(points);
    const data = [];
    for (let i = 0; i < CAP; i++) data.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, s0: 0.2, s1: 0.05, r: 1, g: 1, b: 1, a0: 1, gravity: 0, drag: 1, carry: 1 });
    this.fxParticles = {
      geo, mat, points, data, cursor: 0, cap: CAP,
      updatePixelFactor: (cam, renderer) => { mat.uniforms.uPixelFactor.value = (renderer.domElement.height || window.innerHeight) / (2 * Math.tan(cam.fov * Math.PI / 360)); },
    };
    this.fxParticles.updatePixelFactor(this.camera, this.renderer);

    // ── Additive shockwave rings ────────────────────────────────
    const ringGeo = new T.RingGeometry(0.8, 1.0, 56);
    this.fxRings = [];
    for (let i = 0; i < 28; i++) {
      const m = additiveMat(0xffffff, 0.8);
      const mesh = new T.Mesh(ringGeo, m);
      mesh.visible = false;
      mesh.renderOrder = 18;
      this.scene.add(mesh);
      this.fxRings.push({ mesh, mat: m, active: false, life: 0, maxLife: 1, start: 0.4, end: 2.4, opacity: 1, follow: false, fy: 1.1, carry: 1, delay: 0, spin: 1.2, x: 0, y: 1, z: 0, sx: 1, sy: 1 });
    }
    this.fxRingCursor = 0;
  };

  P._spawnParticle = function (px, py, pz, vx, vy, vz, life, s0, s1, color, alpha, gravity, drag, carry) {
    const ps = this.fxParticles, d = ps.data;
    let tries = 0, p = null;
    while (tries < ps.cap) {
      const cand = d[ps.cursor];
      ps.cursor = (ps.cursor + 1) % ps.cap;
      if (!cand.active) { p = cand; break; }
      tries++;
    }
    if (!p) { p = d[ps.cursor]; ps.cursor = (ps.cursor + 1) % ps.cap; }
    p.active = true; p.x = px; p.y = py; p.z = pz; p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = p.maxLife = life; p.s0 = s0; p.s1 = s1; p.r = color.r; p.g = color.g; p.b = color.b; p.a0 = alpha;
    p.gravity = gravity; p.drag = drag; p.carry = carry;
  };

  P.ring = function (x, y, z, color, opts) {
    opts = opts || {};
    let r = null;
    for (let i = 0; i < this.fxRings.length; i++) {
      const c = this.fxRings[(this.fxRingCursor + i) % this.fxRings.length];
      if (!c.active) { r = c; this.fxRingCursor = (this.fxRingCursor + i + 1) % this.fxRings.length; break; }
    }
    if (!r) { r = this.fxRings[this.fxRingCursor]; this.fxRingCursor = (this.fxRingCursor + 1) % this.fxRings.length; }
    r.active = true; r.life = r.maxLife = opts.duration || 0.5; r.start = opts.start != null ? opts.start : 0.4; r.end = opts.end != null ? opts.end : 2.6;
    r.opacity = opts.opacity != null ? opts.opacity : 0.85; r.follow = !!opts.follow; r.fy = opts.fy != null ? opts.fy : 1.1;
    r.carry = opts.carry != null ? opts.carry : 1; r.delay = opts.delay || 0; r.spin = opts.spin != null ? opts.spin : 1.2;
    r.x = x; r.y = y; r.z = z; r.sx = opts.sx || 1; r.sy = opts.sy || 1;
    r.mesh.position.set(x, y, z);
    r.mesh.rotation.set(0, 0, Math.random() * TAU);
    r.mesh.scale.set(r.start * r.sx, r.start * r.sy, 1);
    r.mat.color.copy(color);
    r.mat.opacity = 0;
    r.mesh.visible = r.delay <= 0;
    return r;
  };

  P.fxBurst = function (kind, x, y, z, opts) {
    opts = opts || {};
    const B = getBurst(kind);
    const n = Math.round((opts.count || B.n) * (opts.scale || 1));
    const carry = opts.carry != null ? opts.carry : 1;
    for (let i = 0; i < n; i++) {
      const th = Math.random() * TAU, u = Math.random() * 2 - 1, sr = Math.sqrt(Math.max(0, 1 - u * u));
      const sp = lerp(B.speed[0], B.speed[1], Math.random()) * (opts.power || 1);
      const col = B.colors[(Math.random() * B.colors.length) | 0];
      const life = lerp(B.life[0], B.life[1], Math.random());
      const s0 = lerp(B.size[0], B.size[1], Math.random()) * (opts.sizeMul || 1);
      this._spawnParticle(
        x + sr * Math.cos(th) * 0.22, y + u * 0.22, z + (Math.random() - 0.5) * 0.3,
        sr * Math.cos(th) * sp, u * sp * 0.55 + B.up * (0.45 + Math.random() * 0.55), sr * Math.sin(th) * sp * 0.6 + (opts.vz || 0),
        life, s0, s0 * 0.25, col, 1, B.gravity, B.drag, carry
      );
    }
    if (B.rings && !opts.noRings) {
      for (const rd of B.rings) {
        const color = opts.ringColor || rd.color;
        this.ring(opts.ringX != null ? opts.ringX : x, opts.ringY != null ? opts.ringY : y, z, new T.Color(color), {
          start: rd.start * (opts.ringScale || 1), end: rd.end * (opts.ringScale || 1), duration: rd.duration, opacity: rd.opacity,
          follow: rd.follow && opts.followRings !== false, fy: rd.fy, delay: rd.delay || 0, carry: rd.carry != null ? rd.carry : carry, spin: 1.4,
        });
      }
    }
  };

  P._updateFX = function (dt, delta) {
    // particles
    const ps = this.fxParticles;
    if (!ps) return;
    const pos = ps.geo.attributes.position.array, col = ps.geo.attributes.aColor.array, size = ps.geo.attributes.aSize.array, alpha = ps.geo.attributes.aAlpha.array;
    if (dt > 0 || delta !== 0) {
      for (let i = 0; i < ps.cap; i++) {
        const p = ps.data[i];
        const o = i * 3;
        if (!p.active) { alpha[i] = 0; continue; }
        p.life -= dt;
        if (p.life <= 0) { p.active = false; alpha[i] = 0; continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt + delta * p.carry;
        p.vy -= p.gravity * dt;
        const dk = Math.pow(p.drag, dt * 60);
        p.vx *= dk; p.vy *= dk; p.vz *= dk;
        p.vx += Math.sin(p.y * 2.0 + this.time * 3.0) * dt * 0.9;
        const k = 1 - p.life / p.maxLife;
        pos[o] = p.x; pos[o + 1] = p.y; pos[o + 2] = p.z;
        col[o] = p.r; col[o + 1] = p.g; col[o + 2] = p.b;
        size[i] = lerp(p.s0, p.s1, k * k);
        alpha[i] = p.a0 * Math.sin(Math.min(1, k * 1.15 + 0.08) * Math.PI) * (1 - k * 0.25);
      }
      ps.geo.attributes.position.needsUpdate = true;
      ps.geo.attributes.aColor.needsUpdate = true;
      ps.geo.attributes.aSize.needsUpdate = true;
      ps.geo.attributes.aAlpha.needsUpdate = true;
    }
    // shockwave rings
    const plx = 0;
    for (const r of this.fxRings) {
      if (!r.active) continue;
      if (r.delay > 0) { r.delay -= dt; if (r.delay > 0) { r.mesh.visible = false; continue; } r.mesh.visible = true; }
      r.life -= dt;
      if (r.life <= 0) { r.active = false; r.mesh.visible = false; continue; }
      const k = 1 - r.life / r.maxLife;
      const ease = 1 - Math.pow(1 - k, 3);
      const s = lerp(r.start, r.end, ease);
      r.mesh.scale.set(s * r.sx, s * r.sy, 1);
      r.mesh.position.z += delta * r.carry;
      if (r.follow) { r.mesh.position.x = this._followX || 0; r.mesh.position.y = r.fy; r.mesh.position.z = 0.1; }
      r.mesh.rotation.z += dt * r.spin;
      r.mat.opacity = r.opacity * Math.pow(1 - k, 1.5);
    }
  };
})();
