/* ═══════════════════════════════════════════════════════════════
   AURA RUN — Animated actors
   • PlayerRig : articulated procedural "Myo-Runner" with suits & FX
   • WBCModel  : translucent multilobed leukocyte pursuer
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const AURA = (window.AURA = window.AURA || {});
  const T = window.THREE;
  const { clamp, lerp, damp } = AURA.math;
  const TAU = Math.PI * 2;

  function std(color, rough, metal, extra) {
    return new T.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal, envMapIntensity: 1.05 }, extra || {}));
  }

  // ─────────────────────────────────────────────────────────────
  //  PLAYER SUITS
  // ─────────────────────────────────────────────────────────────
  const SKINS = [
    { name: 'VOYAGER', primary: '#f2e9ef', secondary: '#6d132a', accent: '#e6b566', glow: '#7df9ff', sole: '#7df9ff', dark: '#281722', eye: '#7df9ff', core: '#ff5f8d' },
    { name: 'HEMO', primary: '#2f0a16', secondary: '#d8a13a', accent: '#ffcf6b', glow: '#ffcf6b', sole: '#ffb347', dark: '#16050b', eye: '#ffd27a', core: '#ff7a3d' },
    { name: 'PLATINUM', primary: '#eeeaf4', secondary: '#e895b6', accent: '#ffffff', glow: '#ff7fae', sole: '#ff8fb8', dark: '#33273d', eye: '#ff9fc4', core: '#ff4f9a' },
  ];

  class PlayerRig {
    constructor() {
      this.root = new T.Group();
      this.root.name = 'MyoRunner';
      this.body = new T.Group();
      this.root.add(this.body);
      this.runPhase = Math.random() * 6;
      this.time = 0;
      this.airBlend = 0;
      this.slideBlend = 0;
      this.skinIndex = 0;
      this.powers = {};
      this._tmpColor = new T.Color();
      this._build();
      this.setSkin(0);
    }

    _mesh(parent, geo, mat, pos, scale, rot) {
      const m = new T.Mesh(geo, mat);
      if (pos) m.position.set(pos[0], pos[1], pos[2]);
      if (scale !== undefined) {
        if (typeof scale === 'number') m.scale.setScalar(scale);
        else m.scale.set(scale[0], scale[1], scale[2]);
      }
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      parent.add(m);
      return m;
    }

    _build() {
      const S = (r, w = 16, h = 12) => new T.SphereGeometry(r, w, h);
      const Cap = (r, l, cs = 5, rs = 14) => new T.CapsuleGeometry(r, l, cs, rs);
      const Box = (x, y, z) => new T.BoxGeometry(x, y, z);
      const Cyl = (rt, rb, h, s = 20) => new T.CylinderGeometry(rt, rb, h, s);
      const Tor = (r, t, rs = 10, ts = 30) => new T.TorusGeometry(r, t, rs, ts);
      const G = (this.geos = { sph: S(1, 20, 16), box: Box(1, 1, 1), cyl: Cyl(1, 1, 1, 20), tor: Tor(1, 0.08, 10, 30) });

      const M = (this.mats = {
        primary: std('#f2e9ef', 0.42, 0.22),
        secondary: std('#6d132a', 0.46, 0.38),
        accent: std('#e6b566', 0.28, 0.82, { envMapIntensity: 1.3 }),
        dark: std('#281722', 0.62, 0.35),
        glow: std('#e8ffff', 0.22, 0.1, { emissive: '#7df9ff', emissiveIntensity: 2.6 }),
        sole: std('#dffcff', 0.35, 0.2, { emissive: '#7df9ff', emissiveIntensity: 2.1 }),
        eye: std('#100e19', 0.14, 0.65, { emissive: '#7df9ff', emissiveIntensity: 1.1 }),
        core: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.3, emissive: '#ff4d86', emissiveIntensity: 1.3, envMapIntensity: 1.25 }),
      });
      const body = this.body;
      const add = (parent, geo, mat, pos, scale, rot) => this._mesh(parent, geo, mat, pos, scale, rot);

      // ── Pelvis, belt, torso ─────────────────────────────────
      add(body, G.sph, M.dark, [0, 0.96, 0], [0.235, 0.15, 0.165]);
      add(body, G.cyl, M.accent, [0, 1.015, 0], [0.235, 0.055, 0.235]).scale.z = 0.74;
      const buckle = add(body, G.box, M.glow, [0, 1.015, 0.165], [0.085, 0.06, 0.035]);
      add(body, G.sph, M.dark, [0, 1.12, 0], [0.225, 0.17, 0.165]);
      // chest shell
      add(body, G.sph, M.primary, [0, 1.31, 0], [0.335, 0.285, 0.225]);
      // front chest plate (seen briefly in menu / reflections)
      add(body, G.sph, M.secondary, [0, 1.3, -0.155], [0.24, 0.2, 0.11]);
      add(body, G.tor, M.glow, [0, 1.34, -0.255], 0.085, [0, 0, 0]);
      // back armour plate
      add(body, G.sph, M.secondary, [0, 1.35, 0.155], [0.265, 0.235, 0.11]);
      // shoulder straps crossing the back
      add(body, G.box, M.accent, [-0.075, 1.45, 0.225], [0.035, 0.36, 0.035], [0.08, 0.25, 0.55]);
      add(body, G.box, M.accent, [0.075, 1.45, 0.225], [0.035, 0.36, 0.035], [0.08, -0.25, -0.55]);
      // side rib plates
      add(body, G.sph, M.dark, [-0.285, 1.22, 0.02], [0.085, 0.13, 0.13]);
      add(body, G.sph, M.dark, [0.285, 1.22, 0.02], [0.085, 0.13, 0.13]);
      // waist power packs
      add(body, Cap(0.05, 0.12), M.accent, [-0.215, 1.08, 0.09], 1, [0.25, 0, 0.2]);
      add(body, Cap(0.05, 0.12), M.accent, [0.215, 1.08, 0.09], 1, [0.25, 0, -0.2]);
      // collar
      add(body, G.tor, M.secondary, [0, 1.555, 0], [0.155, 0.19, 0.155], [Math.PI / 2, 0, 0]);

      // ── Back-mounted AURA core reactor ───────────────────────
      this.coreMount = new T.Group();
      this.coreMount.position.set(0, 1.345, 0.255);
      body.add(this.coreMount);
      add(this.coreMount, new T.TorusGeometry(0.16, 0.036, 10, 30), M.accent, [0, 0, 0.025], 1);
      add(this.coreMount, new T.TorusGeometry(0.2, 0.012, 8, 30), M.glow, [0, 0, 0.02], 1);
      add(this.coreMount, new T.CylinderGeometry(0.13, 0.13, 0.035, 24), M.dark, [0, 0, -0.01], 1, [Math.PI / 2, 0, 0]);
      // tiny reactor fins
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + Math.PI / 4;
        add(this.coreMount, G.box, M.accent, [Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0.0], [0.055, 0.03, 0.03], [0, 0, a]);
      }
      const heartGeo = AURA.build.buildHeartGeometry('special');
      this.coreHeart = new T.Mesh(heartGeo, M.core);
      this.coreHeart.scale.setScalar(0.165);
      this.coreHeart.position.set(0, -0.01, 0.045);
      this.coreMount.add(this.coreHeart);
      this.coreLight = new T.PointLight(0xff6f9a, 1.5, 3.2, 2);
      this.coreLight.position.set(0, 0, 0.35);
      this.coreMount.add(this.coreLight);

      // ── Neck & helmet ────────────────────────────────────────
      add(body, G.cyl, M.dark, [0, 1.58, 0], [0.075, 0.11, 0.075]);
      this.head = new T.Group();
      this.head.position.set(0, 1.64, 0);
      body.add(this.head);
      add(this.head, G.sph, M.primary, [0, 0.17, 0], [0.212, 0.225, 0.22]);
      // crest / mohawk ridge
      add(this.head, G.box, M.secondary, [0, 0.34, 0.03], [0.075, 0.18, 0.3], [-0.18, 0, 0]);
      add(this.head, G.box, M.accent, [0, 0.395, -0.02], [0.032, 0.05, 0.22], [-0.18, 0, 0]);
      // rear aero fin
      add(this.head, G.box, M.accent, [0, 0.24, 0.2], [0.05, 0.18, 0.07], [0.45, 0, 0]);
      // brow + visor + jaw guard
      add(this.head, G.sph, M.secondary, [0, 0.265, -0.125], [0.195, 0.06, 0.115]);
      add(this.head, G.sph, M.eye, [0, 0.17, -0.12], [0.19, 0.105, 0.125]);
      add(this.head, G.box, M.secondary, [0, 0.04, -0.115], [0.205, 0.075, 0.13]);
      // ear pods with glowing rings
      for (const sx of [-1, 1]) {
        add(this.head, G.cyl, M.accent, [sx * 0.218, 0.17, 0], [0.085, 0.06, 0.085], [0, 0, Math.PI / 2]);
        add(this.head, G.cyl, M.glow, [sx * 0.252, 0.17, 0], [0.043, 0.018, 0.043], [0, 0, Math.PI / 2]);
      }
      // comm antenna
      add(this.head, G.box, M.dark, [-0.19, 0.38, 0.03], [0.022, 0.2, 0.022], [-0.2, 0, -0.14]);
      add(this.head, G.sph, M.glow, [-0.215, 0.485, 0.045], 0.028);

      // ── Arms ─────────────────────────────────────────────────
      this.arms = [];
      for (const side of [-1, 1]) {
        const arm = new T.Group();
        arm.position.set(side * 0.4, 1.45, 0);
        body.add(arm);
        // shoulder pad
        add(body, G.sph, M.primary, [side * 0.39, 1.49, 0], [0.155, 0.12, 0.16], [0, 0, side * -0.25]);
        add(body, G.sph, M.accent, [side * 0.435, 1.49, 0], [0.085, 0.09, 0.14], [0, 0, side * -0.3]);
        add(arm, Cap(0.075, 0.25), M.primary, [0, -0.17, 0], 1);
        add(arm, G.tor, M.secondary, [0, -0.09, 0], [0.086, 0.086, 0.13], [Math.PI / 2, 0, 0]);
        const elbow = new T.Group();
        elbow.position.set(0, -0.345, 0);
        arm.add(elbow);
        add(elbow, G.sph, M.accent, [0, 0, -0.035], [0.082, 0.082, 0.092]);
        add(elbow, Cap(0.064, 0.21), M.secondary, [0, -0.145, 0], 1);
        // glowing wrist band
        add(elbow, G.tor, M.glow, [0, -0.268, 0], [0.07, 0.07, 0.12], [Math.PI / 2, 0, 0]);
        add(elbow, G.sph, M.dark, [0, -0.345, -0.01], [0.07, 0.085, 0.075]);
        this.arms.push({ arm, elbow, side });
      }

      // ── Legs ─────────────────────────────────────────────────
      this.legs = [];
      for (const side of [-1, 1]) {
        const leg = new T.Group();
        leg.position.set(side * 0.165, 0.95, 0);
        body.add(leg);
        add(leg, Cap(0.112, 0.29), M.primary, [0, -0.205, 0], 1);
        // thigh armour strip
        add(leg, G.box, M.secondary, [side * 0.08, -0.19, 0.015], [0.045, 0.24, 0.17]);
        add(leg, G.box, M.accent, [side * 0.108, -0.2, 0.0], [0.022, 0.19, 0.075]);
        const knee = new T.Group();
        knee.position.set(0, -0.43, 0);
        leg.add(knee);
        add(knee, G.sph, M.accent, [0, -0.005, -0.05], [0.098, 0.1, 0.125]);
        add(knee, Cap(0.088, 0.3), M.secondary, [0, -0.19, 0], 1);
        // shin guard
        add(knee, G.box, M.primary, [0, -0.19, -0.072], [0.115, 0.25, 0.05]);
        // boot
        add(knee, G.sph, M.primary, [0, -0.405, -0.035], [0.112, 0.095, 0.195]);
        add(knee, G.box, M.dark, [0, -0.35, -0.13], [0.16, 0.075, 0.11]);
        // light-up sole
        add(knee, G.box, M.sole, [0, -0.472, -0.04], [0.175, 0.034, 0.335]);
        add(knee, G.box, M.accent, [0, -0.445, 0.105], [0.14, 0.04, 0.05]);
        this.legs.push({ leg, knee, side });
      }

      // ── Energy scarf trailing toward the camera ──────────────
      this.scarf = [];
      const scarfGeo = new T.CapsuleGeometry(0.055, 0.2, 4, 10);
      scarfGeo.rotateX(Math.PI / 2);
      for (let i = 0; i < 7; i++) {
        const seg = add(body, scarfGeo, i % 3 === 2 ? M.accent : (i % 3 === 1 ? M.glow : M.secondary), [0, 1.52, 0.16 + i * 0.16], [1 - i * 0.065, 1 - i * 0.055, 1]);
        seg.renderOrder = 2;
        this.scarf.push(seg);
      }
      // scarf knot
      add(body, G.sph, M.accent, [0, 1.535, 0.13], [0.075, 0.07, 0.075]);

      // ── FX shells & rings ────────────────────────────────────
      this.fx = new T.Group();
      this.root.add(this.fx);
      const goldMat = new T.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.15, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
      this.goldenShell = new T.Mesh(new T.CapsuleGeometry(0.6, 1.0, 6, 18), goldMat);
      this.goldenShell.position.y = 1.08;
      this.goldenShell.visible = false;
      this.fx.add(this.goldenShell);
      this.goldRings = [];
      for (let i = 0; i < 2; i++) {
        const mat = new T.MeshBasicMaterial({ color: i ? 0xfff0b8 : 0xffc04d, transparent: true, opacity: 0.65, depthWrite: false, blending: T.AdditiveBlending });
        const ring = new T.Mesh(new T.TorusGeometry(0.82 + i * 0.12, 0.028 - i * 0.006, 8, 46), mat);
        ring.position.y = 1.0 + i * 0.18;
        ring.visible = false;
        this.fx.add(ring);
        this.goldRings.push(ring);
      }
      const shieldMat = new T.MeshBasicMaterial({ color: 0xff9fc8, transparent: true, opacity: 0.16, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
      this.shieldBubble = new T.Mesh(new T.SphereGeometry(1, 32, 22), shieldMat);
      this.shieldBubble.position.y = 1.02;
      this.shieldBubble.scale.set(0.86, 1.16, 0.84);
      this.shieldBubble.visible = false;
      this.fx.add(this.shieldBubble);
      const shieldWireMat = new T.MeshBasicMaterial({ color: 0xffd0e4, wireframe: true, transparent: true, opacity: 0.11, depthWrite: false, blending: T.AdditiveBlending });
      this.shieldWire = new T.Mesh(new T.IcosahedronGeometry(1.01, 2), shieldWireMat);
      this.shieldWire.position.y = 1.02;
      this.shieldWire.scale.set(0.86, 1.16, 0.84);
      this.shieldWire.visible = false;
      this.fx.add(this.shieldWire);
      this.boostRings = [];
      for (let i = 0; i < 4; i++) {
        const mat = new T.MeshBasicMaterial({ color: i % 2 ? 0xffffff : 0x7df9ff, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
        const ring = new T.Mesh(new T.TorusGeometry(0.62, 0.03, 8, 40), mat);
        ring.visible = false;
        this.fx.add(ring);
        this.boostRings.push(ring);
      }
      // ground contact shadow
      this.shadow = new T.Mesh(new T.CircleGeometry(0.62, 28), new T.MeshBasicMaterial({ color: 0x0a0004, transparent: true, opacity: 0.46, depthWrite: false }));
      this.shadow.rotation.x = -Math.PI / 2;
      this.shadow.position.y = 0.021;
      this.root.add(this.shadow);
    }

    setSkin(index) {
      const s = SKINS[((index | 0) % SKINS.length + SKINS.length) % SKINS.length];
      this.skinIndex = SKINS.indexOf(s);
      const M = this.mats, c = this._tmpColor;
      M.primary.color.set(s.primary);
      M.secondary.color.set(s.secondary);
      M.accent.color.set(s.accent);
      M.dark.color.set(s.dark);
      M.glow.color.set(s.glow).lerp(c.set('#ffffff'), 0.45);
      M.glow.emissive.set(s.glow);
      M.sole.color.set(s.sole).lerp(c.set('#ffffff'), 0.35);
      M.sole.emissive.set(s.sole);
      M.eye.emissive.set(s.eye);
      M.core.emissive.set(s.core);
      M.core.emissiveIntensity = 1.3;
      M.glow.emissiveIntensity = 2.6;
      this.coreLight.color.set(s.core);
    }

    update(dt, st) {
      dt = Math.min(dt, 0.05);
      this.time += dt;
      const t = this.time;
      const spd = st.speed || 16;
      const boost = !!st.boost;
      this.runPhase += dt * (7.2 + spd * 0.3) * (boost ? 1.14 : 1);
      const c = this.runPhase, s = Math.sin(c), cs = Math.cos(c);
      // Physical jump height (session.y) — raise the whole rig off the ground.
      const h = Math.max(0, st.height || 0);
      const airT = st.airborne ? 1 : 0;
      const slideT = st.sliding && !st.airborne ? 1 : 0;
      this.airBlend = damp(this.airBlend, airT, 11, dt);
      this.slideBlend = damp(this.slideBlend, slideT, 15, dt);
      const aB = this.airBlend, sB = this.slideBlend;
      const mix = (a, b, k) => a + (b - a) * k;

      // ── run cycle targets ──
      let hL = s * 0.98, hR = -s * 0.98;
      let kL = -Math.max(0, cs) * 1.25 - 0.1, kR = -Math.max(0, -cs) * 1.25 - 0.1;
      let aL = s * 0.82 + 0.06, aR = -s * 0.82 + 0.06;
      let eL = -0.86 + Math.min(0, s) * 0.42, eR = -0.86 + Math.min(0, -s) * 0.42;
      let bodyY = Math.abs(s) * 0.06 - 0.03;
      let bodyRX = -0.17 - 0.035 * Math.sin(c * 2);
      let bodyRY = -s * 0.1;
      let bodyRZ = 0;

      // ── jump blend ──
      const vy = clamp(st.vy || 0, -12, 12);
      if (aB > 0.0005) {
        const jH = st.sliding ? 0.45 : 0.6, jK = -1.05;
        hL = mix(hL, jH, aB); hR = mix(hR, -0.32, aB);
        kL = mix(kL, jK, aB); kR = mix(kR, -0.5, aB);
        aL = mix(aL, -0.6, aB); aR = mix(aR, -1.05, aB);
        eL = mix(eL, -0.7, aB); eR = mix(eR, -0.5, aB);
        bodyY = mix(bodyY, 0.04, aB);
        bodyRX = mix(bodyRX, -0.04 - vy * 0.02, aB);
        bodyRY = mix(bodyRY, 0, aB);
      }
      // ── slide blend ──
      if (sB > 0.0005) {
        hL = mix(hL, 0.72, sB); hR = mix(hR, 0.9, sB);
        kL = mix(kL, -0.16, sB); kR = mix(kR, -0.28, sB);
        aL = mix(aL, -0.7, sB); aR = mix(aR, -0.35, sB);
        eL = mix(eL, -0.25, sB); eR = mix(eR, -0.4, sB);
        bodyY = mix(bodyY, -0.225, sB);
        bodyRX = mix(bodyRX, 0.95, sB);
        bodyRY = mix(bodyRY, 0, sB);
      }
      const laneVel = st.laneVel || 0;
      bodyRZ = clamp(-laneVel * 0.016, -0.26, 0.26) * (1 - sB * 0.7);

      this.body.position.y = bodyY + h;
      this.fx.position.y = h;
      this.body.rotation.set(bodyRX, bodyRY + clamp(-laneVel * 0.008, -0.12, 0.12), bodyRZ);
      this.head.rotation.x = -bodyRX * 0.42;
      this.head.rotation.z = bodyRZ * 0.25;

      const L = this.legs[0], R = this.legs[1];
      L.leg.rotation.x = hL; L.knee.rotation.x = kL;
      R.leg.rotation.x = hR; R.knee.rotation.x = kR;
      const AL = this.arms[0], AR = this.arms[1];
      AL.arm.rotation.x = aL; AL.elbow.rotation.x = eL; AL.arm.rotation.z = -0.1 - Math.abs(laneVel) * 0.012;
      AR.arm.rotation.x = aR; AR.elbow.rotation.x = eR; AR.arm.rotation.z = 0.1 + Math.abs(laneVel) * 0.012;

      // reactor pulse
      const pulse = 1 + Math.sin(t * (6 + (st.chase || 0) * 6)) * 0.075;
      this.coreHeart.scale.set(0.165 * pulse, 0.165 * pulse, 0.165 * pulse);
      this.coreHeart.rotation.y = Math.sin(t * 1.4) * 0.35;
      this.coreMount.rotation.z = Math.sin(t * 1.1) * 0.05;
      const gold = (st.powers && st.powers.golden > 0) || false;
      const shield = (st.powers && st.powers.shield > 0) || false;
      this.coreLight.intensity = 1.25 + Math.sin(t * 7) * 0.4 + (gold ? 0.9 : 0) + (boost ? 0.7 : 0);

      // scarf wave — trails toward +z (camera side)
      const trail = (0.16 + aB * 0.24) * (boost ? 0.55 : 1);
      for (let i = 0; i < this.scarf.length; i++) {
        const seg = this.scarf[i];
        const k = i / (this.scarf.length - 1);
        const w = t * (5.5 + spd * 0.12) - i * 0.85;
        const amp = 0.03 + k * 0.12;
        seg.position.x = Math.sin(w) * amp + Math.sin(w * 0.43 + 1.2) * amp * 0.5 - laneVel * 0.035 * k;
        seg.position.y = 1.525 + Math.sin(w * 1.32 + 0.7) * (0.025 + k * 0.055) - k * k * 0.34 + aB * 0.1 - sB * 0.22 + Math.cos(c * 2) * 0.02;
        seg.position.z = 0.17 + i * trail + aB * 0.08;
        seg.rotation.x = 0.12 + Math.sin(w * 0.9) * 0.16 - k * 0.12 - sB * 0.35;
        seg.rotation.y = Math.cos(w * 1.1) * 0.28 * (0.3 + k);
      }

      // ground shadow stays on the floor and shrinks with jump height
      this.shadow.scale.setScalar(clamp(1 - h * 0.09, 0.55, 1.05));
      this.shadow.material.opacity = clamp(0.46 - h * 0.11, 0.14, 0.46);

      // ── FX shells ──
      this.goldenShell.visible = gold;
      if (gold) {
        this.goldenShell.material.opacity = 0.13 + 0.06 * Math.sin(t * 9);
        this.goldenShell.rotation.y += dt * 1.8;
        this.goldenShell.scale.setScalar(1 + Math.sin(t * 6.5) * 0.025);
      }
      for (let i = 0; i < this.goldRings.length; i++) {
        const r = this.goldRings[i];
        r.visible = gold;
        if (!gold) continue;
        const a = t * (1.6 + i * 0.5) * (i ? -1 : 1) + i * 1.6;
        r.rotation.set(Math.PI / 2 + Math.sin(a) * 0.55, Math.cos(a) * 0.5, a * 0.8);
        r.position.y = 0.95 + i * 0.28 + Math.sin(t * 3 + i) * 0.1;
        r.material.opacity = 0.5 + Math.sin(t * 8 + i) * 0.16;
      }
      this.shieldBubble.visible = this.shieldWire.visible = shield;
      if (shield) {
        this.shieldBubble.material.opacity = 0.12 + 0.06 * Math.sin(t * 5.5);
        this.shieldWire.material.opacity = 0.08 + 0.05 * Math.sin(t * 4.3 + 1);
        this.shieldWire.rotation.y += dt * 0.5;
        this.shieldBubble.scale.set(0.86 + Math.sin(t * 5) * 0.015, 1.16 + Math.sin(t * 5) * 0.015, 0.84 + Math.sin(t * 5) * 0.015);
      }
      for (let i = 0; i < this.boostRings.length; i++) {
        const r = this.boostRings[i];
        r.visible = boost;
        if (!boost) continue;
        const ph = ((t * 2.9 + i / this.boostRings.length) % 1 + 1) % 1;
        r.position.set(Math.sin(i * 2.1 + t * 2) * 0.16, 0.55 + ph * 1.15, 0.5 + ph * 1.7);
        r.scale.setScalar(0.42 + ph * 0.5);
        r.rotation.set(0, 0, t * 2 + i);
        r.material.opacity = Math.sin(ph * Math.PI) * 0.72;
      }
      this.root.visible = st.visible !== false;
    }
  }

  // ─────────────────────────────────────────────────────────────
  //  LEUKOCYTE (white blood cell pursuer)
  // ─────────────────────────────────────────────────────────────
  class WBCModel {
    constructor() {
      this.root = new T.Group();
      this.root.name = 'Leukocyte';
      this.inner = new T.Group();
      this.root.add(this.inner);
      this.time = 0;
      this.caught = 0;
      this.caughtTarget = 0;
      this.lobes = [];
      this.clones = [];
      this._build();
    }

    _build() {
      const inner = this.inner;
      const S = (r, w = 28, h = 20) => new T.SphereGeometry(r, w, h);
      // soft inner plasma
      this.fill = new T.Mesh(S(1.56, 32, 24), new T.MeshBasicMaterial({ color: 0xd9b9f7, transparent: true, opacity: 0.13, depthWrite: false }));
      this.fill.renderOrder = 1;
      inner.add(this.fill);

      // membrane — pale, wet, semi-translucent
      const memOpts = {
        color: 0xffeef8, roughness: 0.17, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.22,
        sheen: 1.0, sheenRoughness: 0.45, sheenColor: new T.Color(0xffc4e8),
        emissive: new T.Color(0x8f5ccc), emissiveIntensity: 0.2,
        transparent: true, opacity: 0.5, depthWrite: false, envMapIntensity: 1.65, side: T.FrontSide,
      };
      this.memMat = new T.MeshPhysicalMaterial(memOpts);
      this.membrane = new T.Mesh(S(1.76, 52, 38), this.memMat);
      this.membrane.renderOrder = 5;
      inner.add(this.membrane);

      // pseudopod lobes (amoeboid silhouette bulges on every side)
      const lobeDefs = [
        { p: [-1.26, 0.18, 0.66], s: [0.95, 0.82, 0.86], ph: 0.2 },
        { p: [1.22, 0.36, 0.62], s: [0.9, 0.78, 0.85], ph: 1.7 },
        { p: [0.36, 1.06, 0.5], s: [0.86, 0.78, 0.76], ph: 3.1 },
        { p: [-0.32, -1.04, 0.46], s: [0.92, 0.7, 0.8], ph: 4.4 },
        { p: [-1.06, -0.38, -0.48], s: [0.82, 0.72, 0.98], ph: 2.5 },
        { p: [1.08, -0.26, -0.46], s: [0.82, 0.74, 0.98], ph: 5.3 },
        { p: [-0.2, 0.28, -0.95], s: [1.05, 0.9, 0.8], ph: 0.9 },
      ];
      const lobeGeo = S(1, 22, 16);
      this.lobeMat = this.memMat.clone();
      this.lobeMat.opacity = 0.42;
      this.lobeMat.emissive = new T.Color(0xb278e8);
      this.lobeMat.emissiveIntensity = 0.24;
      for (const d of lobeDefs) {
        const m = new T.Mesh(lobeGeo, this.lobeMat);
        m.position.set(d.p[0], d.p[1], d.p[2]);
        m.scale.set(d.s[0], d.s[1], d.s[2]);
        m.renderOrder = 6;
        m.userData = { base: d.p.slice(), scale: d.s.slice(), ph: d.ph, lead: d.p[2] < 0 };
        inner.add(m);
        this.lobes.push(m);
      }

      // multilobed nucleus — violet horseshoe
      this.nucleus = new T.Group();
      inner.add(this.nucleus);
      const nucMat = new T.MeshPhysicalMaterial({ color: 0x7444b2, roughness: 0.42, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.35, emissive: 0x5d2c9c, emissiveIntensity: 0.5, envMapIntensity: 0.9 });
      const nucMat2 = new T.MeshPhysicalMaterial({ color: 0x9663d6, roughness: 0.45, metalness: 0.08, clearcoat: 0.4, emissive: 0x6a38ad, emissiveIntensity: 0.55 });
      const nucMat3 = new T.MeshPhysicalMaterial({ color: 0x5a2f96, roughness: 0.5, metalness: 0.08, emissive: 0x4a2385, emissiveIntensity: 0.5 });
      const addN = (pos, sc, mat, rot) => {
        const m = new T.Mesh(S(1, 24, 18), mat);
        m.position.set(pos[0], pos[1], pos[2]);
        m.scale.set(sc[0], sc[1], sc[2]);
        if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
        this.nucleus.add(m);
        return m;
      };
      addN([-0.54, 0.27, 0.18], [0.52, 0.46, 0.46], nucMat, [0.2, 0.2, 0.35]);
      addN([0.5, 0.34, 0.22], [0.47, 0.42, 0.44], nucMat2, [-0.1, -0.2, -0.3]);
      addN([0.0, -0.5, 0.26], [0.54, 0.48, 0.46], nucMat3, [0.1, 0.1, 0.05]);
      addN([-0.36, -0.26, 0.72], [0.3, 0.24, 0.3], nucMat2, [0.2, 0.3, 0.4]);
      addN([0.42, -0.12, 0.68], [0.26, 0.23, 0.28], nucMat, [-0.2, 0, -0.3]);
      // connecting chromatin bridges
      const bridgeCurve = new T.CatmullRomCurve3([
        new T.Vector3(-0.54, 0.27, 0.2), new T.Vector3(-0.3, -0.08, 0.3), new T.Vector3(0.0, -0.5, 0.28),
        new T.Vector3(0.3, -0.1, 0.3), new T.Vector3(0.5, 0.34, 0.24),
      ]);
      const bridgeMat = new T.MeshPhysicalMaterial({ color: 0x6a3aa6, roughness: 0.48, metalness: 0.08, emissive: 0x4f2788, emissiveIntensity: 0.45 });
      const bridge = new T.Mesh(new T.TubeGeometry(bridgeCurve, 24, 0.16, 10, false), bridgeMat);
      this.nucleus.add(bridge);
      const bridge2 = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([
        new T.Vector3(-0.36, -0.26, 0.72), new T.Vector3(-0.2, -0.45, 0.48), new T.Vector3(0.0, -0.5, 0.28),
      ]), 10, 0.11, 8, false), nucMat2);
      this.nucleus.add(bridge2);
      const bridge3 = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([
        new T.Vector3(0.42, -0.12, 0.68), new T.Vector3(0.4, -0.36, 0.48), new T.Vector3(0.2, -0.48, 0.3),
      ]), 10, 0.1, 8, false), nucMat);
      this.nucleus.add(bridge3);

      // organelles — a few glossy granules & capsules inside the cytoplasm
      const orgGeo = new T.CapsuleGeometry(0.12, 0.26, 4, 9);
      const orgCols = [0xffc15e, 0xff7fb8, 0x7de9ff, 0xffe6a8, 0xc58cff, 0x8ff0d0];
      const orgPos = [[-1.05, 0.72, 0.52], [1.06, 0.78, 0.45], [-0.92, -0.82, 0.5], [0.92, -0.7, 0.56], [0.05, 1.16, 0.42], [-0.12, -1.15, 0.4]];
      this.organelles = [];
      for (let i = 0; i < orgPos.length; i++) {
        const m = new T.Mesh(orgGeo, new T.MeshStandardMaterial({ color: orgCols[i], roughness: 0.3, metalness: 0.25, emissive: orgCols[i], emissiveIntensity: 0.55 }));
        m.position.set(orgPos[i][0], orgPos[i][1], orgPos[i][2]);
        m.rotation.set(i * 1.1, i * 0.7, i * 0.5);
        m.scale.setScalar(0.78 + (i % 3) * 0.22);
        m.renderOrder = 3;
        inner.add(m);
        this.organelles.push(m);
      }

      // cytoplasmic granules (colourful suspended dots)
      const count = 190;
      const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
      const palette = ['#ffd36a', '#ff95c8', '#8fecff', '#ffffff', '#c59bff', '#ffb36b', '#ff7c9a'].map((h) => new T.Color(h));
      const rnd = (a, b) => a + Math.random() * (b - a);
      for (let i = 0; i < count; i++) {
        const rr = Math.cbrt(rnd(0.08, 1)) * 1.56;
        const th = rnd(0, TAU), u = rnd(-1, 1), sr = Math.sqrt(1 - u * u);
        pos[i * 3] = rr * sr * Math.cos(th);
        pos[i * 3 + 1] = rr * sr * Math.sin(th) * 0.95;
        pos[i * 3 + 2] = rr * u * 0.9;
        const c = palette[i % palette.length];
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      const pg = new T.BufferGeometry();
      pg.setAttribute('position', new T.BufferAttribute(pos, 3));
      pg.setAttribute('color', new T.BufferAttribute(col, 3));
      this.granMat = new T.PointsMaterial({ size: 0.17, map: this._dotTexture(), vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true });
      this.granules = new T.Points(pg, this.granMat);
      this.granules.renderOrder = 4;
      inner.add(this.granules);

      // outer fresnel membrane glow
      this.glowMat = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.BackSide,
        uniforms: { uTime: { value: 0 }, uChase: { value: 0.1 }, uCaught: { value: 0 }, uColor: { value: new T.Color(0xffa8e0) }, uColor2: { value: new T.Color(0x9b7bff) } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP;\nvoid main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform float uTime; uniform float uChase; uniform float uCaught; uniform vec3 uColor; uniform vec3 uColor2; varying vec3 vN; varying vec3 vV; varying vec3 vP;\nvoid main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.1); float wave = 0.72 + 0.28 * sin(vP.y * 5.0 + uTime * 2.4) * sin(vP.x * 4.0 - uTime * 1.7); vec3 col = mix(uColor, uColor2, clamp(0.5 + 0.5 * sin(vP.y * 2.0 + vP.x * 1.5), 0.0, 1.0)); float a = f * wave * (0.42 + 0.4 * uChase + 0.55 * uCaught); gl_FragColor = vec4(col * (0.9 + 1.5 * uChase + 1.6 * uCaught) * wave, a); }',
      });
      this.glowShell = new T.Mesh(S(1.86, 44, 32), this.glowMat);
      this.glowShell.renderOrder = 7;
      inner.add(this.glowShell);

      // tiny point light to tint the player's surroundings when near
      this.light = new T.PointLight(0xffb0e8, 0.7, 9, 2);
      this.light.position.set(0, 0.3, -1.4);
      inner.add(this.light);
    }

    _dotTexture() {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const g = cv.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.35, 'rgba(255,255,255,0.85)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      const tex = new T.CanvasTexture(cv);
      return tex;
    }

    setCaught(target) { this.caughtTarget = target ? 1 : 0; }

    update(dt, time, chase, mode) {
      dt = Math.min(dt, 0.05);
      this.time = time;
      const inner = this.inner;
      const t = time;
      const caught = (this.caught = damp(this.caught, this.caughtTarget, 5.5, dt));
      const active = mode === 'run' || mode === 'caught';
      const c = active ? chase : 0.14;
      if (inner) inner.position.y = Math.sin(t * 1.7) * 0.14;
      inner.rotation.z = Math.sin(t * 0.72) * 0.1;
      inner.rotation.y = Math.sin(t * 0.56) * 0.16 + c * 0.1;
      inner.rotation.x = Math.sin(t * 0.84 + 1.1) * 0.075;
      const ms = 1 + Math.sin(t * 2.3) * 0.024 + c * 0.03 + caught * 0.08;
      this.membrane.scale.setScalar(ms);
      this.glowShell.scale.setScalar(ms * 1.015);
      this.fill.scale.setScalar(ms * 0.98);

      this.nucleus.rotation.z = Math.sin(t * 0.62) * 0.24;
      this.nucleus.rotation.y = Math.sin(t * 0.47 + 1.0) * 0.34;
      this.nucleus.position.set(Math.sin(t * 0.73) * 0.08, Math.cos(t * 0.58) * 0.07, -c * 0.06);
      const ns = 1 + Math.sin(t * 2.5 + 1) * 0.035;
      this.nucleus.scale.setScalar(ns);

      for (const m of this.lobes) {
        const u = m.userData, ph = u.ph;
        const wob = Math.sin(t * 1.35 + ph);
        const wob2 = Math.cos(t * 1.05 + ph * 1.7);
        let px = u.base[0] + wob * 0.12, py = u.base[1] + wob2 * 0.12, pz = u.base[2];
        if (u.lead) pz -= caught * 0.65 + c * 0.12;
        else pz += caught * 0.28;
        m.position.set(px, py, pz);
        const k = 1 + 0.075 * wob;
        m.scale.set(u.scale[0] * k, u.scale[1] * (1 + 0.07 * wob2), u.scale[2] * k);
      }
      for (let i = 0; i < this.organelles.length; i++) {
        const o = this.organelles[i];
        o.rotation.y += dt * (0.5 + i * 0.13);
        o.rotation.x += dt * 0.22;
        o.position.y += Math.sin(t * 1.9 + i * 1.3) * dt * 0.12;
      }
      this.granules.rotation.y = t * 0.22;
      this.granules.rotation.z = t * 0.13;
      this.granules.scale.setScalar(1 + Math.sin(t * 1.6 + 0.4) * 0.03 + caught * 0.1);
      this.granMat.opacity = 0.78 + 0.14 * Math.sin(t * 3.1) + caught * 0.1;

      this.memMat.opacity = 0.47 + 0.1 * c + 0.2 * caught;
      this.lobeMat.opacity = 0.4 + 0.1 * c + 0.2 * caught;
      this.lobeMat.emissiveIntensity = 0.22 + 0.25 * c + 0.35 * caught;
      this.glowMat.uniforms.uTime.value = t;
      this.glowMat.uniforms.uChase.value = c;
      this.glowMat.uniforms.uCaught.value = caught;
      this.light.intensity = 0.45 + c * 0.9 + caught * 1.6;
    }
  }

  AURA.PlayerRig = PlayerRig;
  AURA.WBCModel = WBCModel;
  AURA.SKINS = SKINS;
})();
