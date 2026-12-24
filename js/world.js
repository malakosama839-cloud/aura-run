/* ═══════════════════════════════════════════════════════════════
   AURA RUN — World, shaders, lighting, camera & theme engine
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const AURA = (window.AURA = window.AURA || {});
  const T = window.THREE;
  const { clamp, lerp, damp, smoothstep } = AURA.math;
  const TAU = Math.PI * 2;

  // ─────────────────────────────────────────────────────────────
  //  Shared GLSL noise library (procedural living tissue)
  // ─────────────────────────────────────────────────────────────
  const NOISE_GLSL = `
    float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
    float fbm(vec2 p){ float v = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
      for (int i = 0; i < 4; i++){ v += a * noise(p); p = m * p + vec2(3.1, 1.7); a *= 0.5; } return v; }
    float fbm3(vec2 p){ float v = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
      for (int i = 0; i < 3; i++){ v += a * noise(p); p = m * p + vec2(3.1, 1.7); a *= 0.5; } return v; }
    vec2 hash22(vec2 p){ float n = hash21(p); return vec2(n, hash21(p + n * 31.7)); }
    float cells(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
      for (int y = -1; y <= 1; y++){ for (int x = -1; x <= 1; x++){
        vec2 g = vec2(float(x), float(y)); vec2 o = hash22(i + g); float d = length(g + o - f);
        if (d < d1){ d2 = d1; d1 = d; } else if (d < d2){ d2 = d; } } }
      return d2 - d1; }
    float ecgShape(float t){ float y = 0.0;
      y -= 0.09 * exp(-pow((t - 0.16) / 0.030, 2.0));
      y += 0.13 * exp(-pow((t - 0.29) / 0.017, 2.0));
      y -= 0.46 * exp(-pow((t - 0.338) / 0.011, 2.0));
      y += 0.27 * exp(-pow((t - 0.382) / 0.014, 2.0));
      y -= 0.12 * exp(-pow((t - 0.425) / 0.032, 2.0));
      y += 0.24 * exp(-pow((t - 0.67) / 0.085, 2.0));
      return y; }
  `;

  // ─────────────────────────────────────────────────────────────
  //  WALL SHADER — folded vascular endothelium, cells, veins, ECG
  // ─────────────────────────────────────────────────────────────
  const WALL_VERT = `
    varying vec2 vUv; varying vec3 vWorld; varying float vFogDepth;
    void main(){
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      vec4 mv = viewMatrix * wp;
      vFogDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const WALL_FRAG = `
    precision highp float;
    uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3;
    uniform vec3 uGrid; uniform vec3 uAccent; uniform vec3 uFog;
    uniform float uTime; uniform float uFlow; uniform float uFogDensity; uniform float uFlash; uniform float uBoost;
    varying vec2 vUv; varying vec3 vWorld; varying float vFogDepth;
    ${NOISE_GLSL}
    void main(){
      float pz = vWorld.z - uFlow;
      vec2 p = vec2(vUv.x * 11.0, pz * 0.22);
      float warp = fbm(p * 0.55 + vec2(0.0, uTime * 0.03));
      vec2 q = p + vec2(warp, fbm(p * 0.6 + 4.7)) * 2.3;
      float tissue = fbm3(q * 0.9 + vec2(0.0, uTime * 0.02));
      float folds = fbm3(q * 1.7 - vec2(1.3, 0.0));
      vec3 col = mix(uC0, uC1, smoothstep(0.24, 0.82, tissue));
      col = mix(col, uC2 * 0.42 + uC1 * 0.35, smoothstep(0.5, 0.86, folds) * 0.55);
      // mosaic of endothelial cells
      float e = cells(q * 1.12 + vec2(0.0, uTime * 0.015));
      float cellEdge = 1.0 - smoothstep(0.0, 0.13, e);
      col *= 1.0 - cellEdge * 0.34;
      col += uC2 * smoothstep(0.56, 0.95, noise(q * 3.1)) * 0.14 * (1.0 - cellEdge);
      // glowing vein network
      float vn = noise(q * 1.25 + vec2(0.0, uTime * 0.03));
      float vn2 = noise(q * 2.5 - 4.0);
      float pulse = 0.62 + 0.38 * sin(pz * 0.16 - uTime * 1.8 + q.x * 0.4);
      float vein = pow(clamp(1.0 - abs(vn - 0.5) * 2.0, 0.0, 1.0), 24.0) * pulse;
      float vein2 = pow(clamp(1.0 - abs(vn2 - 0.5) * 2.0, 0.0, 1.0), 32.0) * pulse;
      col += (uC2 * 0.62 + uAccent * 0.38) * vein * 0.9;
      col += uC3 * vein2 * 0.3;
      // plasma sheen
      float streak = pow(noise(vec2(p.x * 1.3 + uTime * 0.06, p.y * 0.35 - uTime * 0.02)), 3.5);
      col += uC3 * streak * 0.11;
      float sheen = pow(0.5 + 0.5 * sin(q.y * 1.7 + q.x * 0.6 + tissue * 4.0), 6.0);
      col += uC3 * sheen * 0.075;
      // longitudinal endothelial folds — subtle darkened ribs
      float foldLine = pow(abs(sin(vUv.x * 3.14159 * 18.0)), 10.0);
      col *= 1.0 - foldLine * 0.13;
      // scientific grid
      float gu = abs(fract(vUv.x * 16.0) - 0.5);
      float gLineU = 1.0 - smoothstep(0.0, 0.028, gu);
      float gz = abs(fract(pz * 0.45 + 0.5) - 0.5);
      float gLineZ = 1.0 - smoothstep(0.0, 0.03, gz);
      float gridMask = (gLineU * 0.55 + gLineZ * 0.34) * (0.4 + 0.35 * sin(uTime * 0.7 + pz * 0.05));
      col += uGrid * gridMask * 0.34;
      // ECG telemetry strips flanking the tunnel
      float ec = ecgShape(fract(pz * 0.026 + 0.15));
      float d1 = abs(vUv.x - (0.135 + ec * 0.085));
      float d2 = abs(vUv.x - (0.865 - ec * 0.085));
      float l1 = 1.0 - smoothstep(0.0, 0.0055, d1);
      float l2 = 1.0 - smoothstep(0.0, 0.0055, d2);
      float b1 = 1.0 - smoothstep(0.0, 0.0024, abs(vUv.x - 0.135));
      float b2 = 1.0 - smoothstep(0.0, 0.0024, abs(vUv.x - 0.865));
      float ecgGlow = (l1 + l2) + (b1 + b2) * 0.28;
      col += (uC3 * 0.5 + uGrid * 0.7) * ecgGlow * (0.72 + 0.28 * sin(uTime * 2.2));
      // shadow toward the floor & side borders
      float edgeShade = smoothstep(0.0, 0.1, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x));
      col *= mix(0.55, 1.0, edgeShade);
      col *= 0.82 + 0.18 * smoothstep(0.05, 0.4, vUv.x) * (1.0 - smoothstep(0.6, 0.95, vUv.x));
      // boost / hit flash
      col += uAccent * uFlash * (0.25 + vein * 0.7);
      col += vec3(0.35, 0.85, 1.0) * uBoost * (0.05 + vein * 0.35 + streak * 0.2);
      // exponential fog
      float fogF = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
      col = mix(col, uFog, clamp(fogF, 0.0, 1.0));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;

  // ─────────────────────────────────────────────────────────────
  //  FLOOR SHADER — flowing plasma, lane channels, ticks, ECG
  // ─────────────────────────────────────────────────────────────
  const FLOOR_VERT = `
    varying vec3 vWorld; varying float vFogDepth;
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      vec4 mv = viewMatrix * wp;
      vFogDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const FLOOR_FRAG = `
    precision highp float;
    uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3;
    uniform vec3 uGrid; uniform vec3 uAccent; uniform vec3 uFog;
    uniform float uTime; uniform float uFlow; uniform float uFogDensity; uniform float uFlash; uniform float uBoost;
    varying vec3 vWorld; varying float vFogDepth;
    ${NOISE_GLSL}
    void main(){
      float pz = vWorld.z - uFlow;
      float x = vWorld.x;
      float ax = abs(x);
      float t = uTime;
      float w = fbm3(vec2(x * 0.35, pz * 0.12) + vec2(0.0, -t * 0.05));
      vec2 q = vec2(x * 0.9 + w * 1.3, pz * 0.3 + fbm3(vec2(x * 0.25, pz * 0.09) + 2.1) * 0.8 + t * 0.035);
      float flowN = fbm3(q * 1.35);
      float rip = fbm(q * 0.8);
      vec3 col = mix(uC0, uC1, smoothstep(0.24, 0.86, flowN));
      col = mix(col, uC2 * 0.4, smoothstep(0.56, 0.95, rip) * 0.52);
      // bright plasma currents
      float cur = pow(clamp(1.0 - abs(fbm3(q * 0.72 + 3.0) - 0.5) * 2.0, 0.0, 1.0), 7.0);
      col += (uC2 * 0.55 + uC3 * 0.14) * cur * 0.55;
      // cell caustics
      float e = cells(vec2(x * 0.8 + w * 0.7, pz * 0.42 + t * 0.025));
      float cm = 1.0 - smoothstep(0.0, 0.085, e);
      col *= 1.0 - cm * 0.22;
      col += uC3 * smoothstep(0.16, 0.02, e) * 0.03;
      // lane dividers at |x| = 1.35 and 4.05
      float dl = min(min(abs(ax - 1.35), abs(ax - 4.05)), 6.0);
      float lineCore = 1.0 - smoothstep(0.0, 0.052, dl);
      float lineGlow = exp(-dl * dl * 8.0);
      float pulse = 0.7 + 0.3 * sin(pz * 0.22 - t * 3.2);
      col += uC3 * lineGlow * 0.25 * pulse;
      col += mix(uC3, vec3(1.0), 0.4) * lineCore * 0.82 * pulse;
      // outer rails
      float rail = 1.0 - smoothstep(0.0, 0.04, abs(ax - 4.55));
      col += uAccent * rail * 0.22 * pulse;
      // centre lane dashes
      float dz = fract(pz * 0.11);
      float dash = (1.0 - smoothstep(0.0, 0.07, ax)) * smoothstep(0.05, 0.12, dz) * (1.0 - smoothstep(0.5, 0.57, dz));
      col += uAccent * dash * 0.46;
      // distance ticks inside lanes
      float tz = abs(fract(pz * 0.22 + 0.5) - 0.5);
      float tick = 1.0 - smoothstep(0.0, 0.02, tz);
      float tl = min(ax, abs(ax - 2.7));
      float laneTick = 1.0 - smoothstep(0.42, 0.5, tl);
      col += uGrid * tick * laneTick * 0.2 * smoothstep(0.18, 0.3, ax);
      // lane channel shading (centres slightly brighter)
      col *= 0.9 + 0.12 * (1.0 - smoothstep(0.0, 1.35, tl));
      // floor ECG traces in the side gutters
      float ec = ecgShape(fract(pz * 0.045 + 0.2));
      float ex = ax - 5.45 - ec * 0.5 * sign(x);
      float ecgL = 1.0 - smoothstep(0.0, 0.075, abs(ex));
      float ecgB = 1.0 - smoothstep(0.0, 0.022, abs(ax - 5.45));
      float ecgIn = smoothstep(4.15, 4.6, ax) * (1.0 - smoothstep(7.6, 8.3, ax));
      col += (uC3 * 0.5 + uGrid * 0.65) * (ecgL + ecgB * 0.32) * ecgIn * 0.75 * (0.72 + 0.28 * sin(t * 2.4 + pz * 0.1));
      // gutters darken toward vessel walls
      float side = smoothstep(6.1, 8.3, ax);
      col *= 1.0 - side * 0.48;
      col += uC2 * side * 0.055 * (0.6 + 0.4 * sin(pz * 0.5 + x * 2.0 + t));
      // boost & flash tint
      col += uAccent * uFlash * 0.32;
      col += vec3(0.3, 0.8, 1.0) * uBoost * (0.06 + lineGlow * 0.25 + cur * 0.25);
      float fogF = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
      col = mix(col, uFog, clamp(fogF, 0.0, 1.0));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;

  // ─────────────────────────────────────────────────────────────
  //  Small helpers
  // ─────────────────────────────────────────────────────────────
  function makeGlowTexture(inner, mid, size = 128) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.22, inner || 'rgba(255,235,240,0.9)');
    gr.addColorStop(0.55, mid || 'rgba(255,120,150,0.35)');
    gr.addColorStop(1, 'rgba(255,80,120,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function makeEnvTexture() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 256;
    const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#fff3e6');
    gr.addColorStop(0.28, '#ffb9c9');
    gr.addColorStop(0.55, '#8a1b3a');
    gr.addColorStop(0.8, '#3a0816');
    gr.addColorStop(1, '#140208');
    g.fillStyle = gr;
    g.fillRect(0, 0, 512, 256);
    const blobs = [
      [110, 58, 82, 'rgba(255,255,255,0.95)'], [300, 40, 64, 'rgba(180,246,255,0.85)'],
      [420, 90, 74, 'rgba(255,170,200,0.75)'], [210, 120, 96, 'rgba(255,90,130,0.45)'],
    ];
    for (const b of blobs) {
      const rg = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
      rg.addColorStop(0, b[3]);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, 512, 256);
    }
    const tex = new T.CanvasTexture(cv);
    tex.mapping = T.EquirectangularReflectionMapping;
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  // ─────────────────────────────────────────────────────────────
  //  WORLD
  // ─────────────────────────────────────────────────────────────
  class World {
    constructor(canvas) {
      this.canvas = canvas;
      this.disposed = false;
      this.time = 0;
      this.flowDist = 0;
      this.themeIdx = 0;
      this.zoneTarget = 0;
      this.zoneIdx = 0;
      this.mode = 'menu';
      this.entities = [];
      this.shake = 0;
      this.scanActive = false;
      this.flashBoost = 0;
      this.boostAmt = 0;
      this.caughtVisual = 0;
      this._lookAt = new T.Vector3(0, 1.6, -8);
      this._camPos = new T.Vector3(0, 4.2, 9.8);
      this._wbcPos = new T.Vector3(-1.8, 2.4, -2.5);
      this._wbcScale = 0.95;
      this._tmpV = new T.Vector3();
      this._initRenderer();
      this._initTheme();
      this._initScene();
      this._buildEnvironment();
      this._buildFactories();
      this._buildActors();
      this.resize();
    }

    _initRenderer() {
      const renderer = new T.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.autoClear = true;
      this.renderer = renderer;
      this.mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || Math.min(window.innerWidth, window.innerHeight) < 600;
    }

    _initTheme() {
      const parse = (th) => ({
        wall: th.wall.map((c) => new T.Color(c)),
        floor: th.floor.map((c) => new T.Color(c)),
        grid: new T.Color(th.grid), fog: new T.Color(th.fog), bg: new T.Color(th.bg),
        ambient: new T.Color(th.ambient), key: new T.Color(th.key), rim: new T.Color(th.rim),
        accent: new T.Color(th.accent), accent2: new T.Color(th.accent2),
      });
      this.allThemes = AURA.THEMES.map(parse);
      const src = this.allThemes[0];
      const clone = (o) => ({
        wall: o.wall.map((c) => c.clone()), floor: o.floor.map((c) => c.clone()),
        grid: o.grid.clone(), fog: o.fog.clone(), bg: o.bg.clone(), ambient: o.ambient.clone(),
        key: o.key.clone(), rim: o.rim.clone(), accent: o.accent.clone(), accent2: o.accent2.clone(),
      });
      this.cur = clone(src);
      this.tgt = clone(src);
      this.themeName = AURA.THEMES[0].name;
    }

    setZone(index, instant) {
      const i = ((index % AURA.THEMES.length) + AURA.THEMES.length) % AURA.THEMES.length;
      this.zoneTarget = i;
      this.zoneIdx = i;
      const src = this.allThemes[i];
      this.tgt = {
        wall: src.wall.map((c) => c.clone()), floor: src.floor.map((c) => c.clone()),
        grid: src.grid.clone(), fog: src.fog.clone(), bg: src.bg.clone(), ambient: src.ambient.clone(),
        key: src.key.clone(), rim: src.rim.clone(), accent: src.accent.clone(), accent2: src.accent2.clone(),
      };
      this.themeName = AURA.THEMES[i].name;
      if (instant) {
        this.cur = {
          wall: this.tgt.wall.map((c) => c.clone()), floor: this.tgt.floor.map((c) => c.clone()),
          grid: this.tgt.grid.clone(), fog: this.tgt.fog.clone(), bg: this.tgt.bg.clone(), ambient: this.tgt.ambient.clone(),
          key: this.tgt.key.clone(), rim: this.tgt.rim.clone(), accent: this.tgt.accent.clone(), accent2: this.tgt.accent2.clone(),
        };
        this._applyTheme();
      }
    }

    _initScene() {
      const scene = new T.Scene();
      this.scene = scene;
      this.fogDensity = 0.0105;
      scene.fog = new T.FogExp2(this.cur.fog.getHex(), this.fogDensity);
      scene.background = this.cur.bg.clone();
      const aspect = Math.max(0.3, window.innerWidth / Math.max(1, window.innerHeight));
      this.camera = new T.PerspectiveCamera(58, aspect, 0.1, 270);

      // environment reflections via PMREM
      try {
        const envTex = makeEnvTexture();
        const pmrem = new T.PMREMGenerator(this.renderer);
        const rt = pmrem.fromEquirectangular(envTex);
        scene.environment = rt.texture;
        envTex.dispose();
        pmrem.dispose();
      } catch (err) {
        console.warn('[AURA] env map skipped', err);
      }

      // lights
      this.hemi = new T.HemisphereLight(0xffd4dd, 0x26050d, 0.9);
      scene.add(this.hemi);
      this.keyLight = new T.DirectionalLight(0xffe0d2, 2.1);
      this.keyLight.position.set(4, 11, 5);
      scene.add(this.keyLight);
      this.rimLight = new T.DirectionalLight(0x8ff4ff, 1.5);
      this.rimLight.position.set(-6, 7, -9);
      scene.add(this.rimLight);
      this.fillLight = new T.DirectionalLight(0xff9bb5, 0.7);
      this.fillLight.position.set(0, 2, 10);
      scene.add(this.fillLight);
    }

    _buildEnvironment() {
      const B = AURA.build, scene = this.scene;

      // ── Shader materials with live uniform objects ──────────────
      const uBase = () => ({
        uC0: { value: new T.Color() }, uC1: { value: new T.Color() }, uC2: { value: new T.Color() }, uC3: { value: new T.Color() },
        uGrid: { value: new T.Color() }, uAccent: { value: new T.Color() }, uFog: { value: new T.Color() },
        uTime: { value: 0 }, uFlow: { value: 0 }, uFogDensity: { value: this.fogDensity }, uFlash: { value: 0 }, uBoost: { value: 0 },
      });
      this.wallUniforms = uBase();
      this.floorUniforms = uBase();
      this.wallMat = new T.ShaderMaterial({ uniforms: this.wallUniforms, vertexShader: WALL_VERT, fragmentShader: WALL_FRAG, side: T.BackSide });
      this.floorMat = new T.ShaderMaterial({ uniforms: this.floorUniforms, vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, side: T.DoubleSide });

      // material useful as fallback / debug
      this.mats = {
        rib: new T.MeshStandardMaterial({ color: 0xff7a96, emissive: 0xff3d60, emissiveIntensity: 0.75, roughness: 0.3, metalness: 0.55, envMapIntensity: 1.25 }),
        ribThin: new T.MeshStandardMaterial({ color: 0xffd9e2, emissive: 0xff8aa4, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.4 }),
        branch: new T.MeshStandardMaterial({ vertexColors: true, color: 0xffc6d2, emissive: 0x7d1734, emissiveIntensity: 0.5, roughness: 0.38, metalness: 0.25, envMapIntensity: 1.1 }),
        ambRbc: new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.3, emissive: 0x3a0510, emissiveIntensity: 0.4, transparent: true, opacity: 0.86, envMapIntensity: 1.0, side: T.DoubleSide }),
        gate: new T.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false }),
        gateGlow: new T.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false }),
        streak: new T.LineBasicMaterial({ color: 0xffc2cf, transparent: true, opacity: 0.3, blending: T.AdditiveBlending, depthWrite: false }),
        dust: new T.PointsMaterial({ color: 0xffd7e0, size: 0.11, transparent: true, opacity: 0.65, blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true, map: makeGlowTexture('rgba(255,255,255,0.95)', 'rgba(255,170,200,0.4)', 64) }),
      };

      // ── Tunnel segments ─────────────────────────────────────────
      const tunnelGeo = B.buildTunnelGeometry();
      this.tunnelSegs = [];
      for (const z of [15, -75, -165]) {
        const m = new T.Mesh(tunnelGeo, this.wallMat);
        m.position.z = z;
        m.frustumCulled = false;
        scene.add(m);
        this.tunnelSegs.push(m);
      }
      // ── Floor (static, procedural in world-z) ──────────────────
      const floorGeo = new T.PlaneGeometry(22, 300, 1, 1);
      floorGeo.rotateX(-Math.PI / 2);
      this.floor = new T.Mesh(floorGeo, this.floorMat);
      this.floor.position.set(0, 0, -92);
      this.floor.frustumCulled = false;
      scene.add(this.floor);

      // a faint additive ECU/radar ring plane under the start zone
      const gridRing = new T.Mesh(new T.RingGeometry(0.55, 0.6, 64), new T.MeshBasicMaterial({ color: 0xffc7d2, transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      gridRing.rotation.x = -Math.PI / 2;
      gridRing.position.set(0, 0.03, 2.2);
      scene.add(gridRing);
      this.startRing = gridRing;

      // ── Structural ribs ─────────────────────────────────────────
      const ribGeo = B.buildRibGeometry();
      this.ribs = [];
      for (let i = 0; i < 7; i++) {
        const g = new T.Group();
        const rib = new T.Mesh(ribGeo, this.mats.rib);
        g.add(rib);
        const thin = new T.Mesh(ribGeo, this.mats.ribThin);
        thin.scale.set(0.94, 0.94, 1);
        thin.position.set(0, AURA.TUNNEL.cy * 0.06, 0.5);
        g.add(thin);
        g.position.z = 12 - i * 36;
        scene.add(g);
        this.ribs.push(g);
      }

      // ── Branch clusters hugging the walls ──────────────────────
      const branchL = B.buildBranchClusterGeometry(-1);
      const branchR = B.buildBranchClusterGeometry(1);
      this.branches = [];
      for (let i = 0; i < 5; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const m = new T.Mesh(side < 0 ? branchL : branchR, this.mats.branch);
        m.position.set(side * 8.35, 2.2 + (i % 3) * 0.75, 8 - i * 46);
        m.rotation.set(0, 0, side * 0.05);
        m.scale.setScalar(0.82);
        scene.add(m);
        this.branches.push(m);
      }

      // ── Ambient drifting red blood cells (decor, outside play lanes) ──
      // Lower tessellation than the gameplay obstacles: these are small, translucent and numerous.
      const rbcGeo = B.buildRBCGeometry(9, 22);
      this.ambRbc = new T.InstancedMesh(rbcGeo, this.mats.ambRbc, 28);
      this.ambRbc.frustumCulled = false;
      this.ambData = [];
      let seed = 1337;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 28; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const high = i % 3 === 0;
        this.ambData.push({
          x: high ? (rnd() * 2 - 1) * 4.8 : side * (4.5 + rnd() * 2.6),
          y: high ? 5.0 + rnd() * 2.4 : 1.4 + rnd() * 3.2,
          z: 12 - rnd() * 200,
          s: 0.26 + rnd() * 0.3,
          rx: rnd() * TAU, ry: rnd() * TAU, rz: rnd() * TAU,
          sx: (rnd() - 0.5) * 0.7, sy: (rnd() - 0.5) * 0.7, sz: (rnd() - 0.5) * 0.5,
        });
      }
      this._dummy = new T.Object3D();
      this._ambUpdate();
      scene.add(this.ambRbc);

      // ── Flow speed-line streaks + plasma dust ──────────────────
      this.streakCount = 64;
      const sp = new Float32Array(this.streakCount * 2 * 3);
      this.streakData = [];
      for (let i = 0; i < this.streakCount; i++) {
        this.streakData.push({
          x: (rnd() * 2 - 1) * 7.4, y: 0.35 + rnd() * 7.6, z: 14 - rnd() * 200,
          len: 0.8 + rnd() * 2.6, sp: 0.7 + rnd() * 0.7,
        });
      }
      const sg = new T.BufferGeometry();
      sg.setAttribute('position', new T.BufferAttribute(sp, 3));
      this.streakGeo = sg;
      this.streaks = new T.LineSegments(sg, this.mats.streak);
      this.streaks.frustumCulled = false;
      scene.add(this.streaks);

      this.dustCount = 150;
      const dp = new Float32Array(this.dustCount * 3);
      this.dustData = [];
      for (let i = 0; i < this.dustCount; i++) {
        this.dustData.push({
          x: (rnd() * 2 - 1) * 8.2, y: 0.3 + rnd() * 8.2, z: 12 - rnd() * 195,
          sp: 0.35 + rnd() * 1.1, ph: rnd() * TAU,
        });
        dp[i * 3] = this.dustData[i].x; dp[i * 3 + 1] = this.dustData[i].y; dp[i * 3 + 2] = this.dustData[i].z;
      }
      const dg = new T.BufferGeometry();
      dg.setAttribute('position', new T.BufferAttribute(dp, 3));
      this.dustGeo = dg;
      this.dust = new T.Points(dg, this.mats.dust);
      this.dust.frustumCulled = false;
      scene.add(this.dust);

      this._applyTheme();
    }

    _ambUpdate() {
      if (!this.ambRbc) return;
      const d = this._dummy;
      for (let i = 0; i < this.ambData.length; i++) {
        const a = this.ambData[i];
        d.position.set(a.x, a.y, a.z);
        d.rotation.set(a.rx, a.ry, a.rz);
        d.scale.setScalar(a.s);
        d.updateMatrix();
        this.ambRbc.setMatrixAt(i, d.matrix);
      }
      this.ambRbc.instanceMatrix.needsUpdate = true;
    }

    _updateEnvironment(dt, delta) {
      for (const s of this.tunnelSegs) {
        s.position.z += delta;
        if (s.position.z > 73) s.position.z -= 270;
      }
      for (const r of this.ribs) {
        r.position.z += delta;
        if (r.position.z > 24) r.position.z -= 252;
      }
      for (const b of this.branches) {
        b.position.z += delta;
        if (b.position.z > 22) b.position.z -= 230;
      }
      // ambient RBC drift
      for (const a of this.ambData) {
        a.z += delta * 0.85;
        a.rx += a.sx * dt; a.ry += a.sy * dt; a.rz += a.sz * dt;
        a.y += Math.sin(this.time * 0.7 + a.x) * dt * 0.12;
        if (a.z > 15) {
          a.z -= 212;
          a.x = Math.abs(a.x) > 3.8 ? Math.sign(a.x) * (4.5 + Math.random() * 2.6) : (Math.random() * 2 - 1) * 4.8;
        }
      }
      this._ambUpdate();
      // flow streaks
      const sp = this.streakGeo.attributes.position.array;
      const boost = this.boostAmt;
      for (let i = 0; i < this.streakCount; i++) {
        const s = this.streakData[i];
        s.z += delta * s.sp + 2 * dt;
        if (s.z > 16) { s.z -= 212; s.x = (Math.random() * 2 - 1) * 7.4; s.y = 0.35 + Math.random() * 7.6; }
        const k = i * 6;
        const len = s.len * (1 + boost * 2.2);
        sp[k] = s.x; sp[k + 1] = s.y; sp[k + 2] = s.z;
        sp[k + 3] = s.x; sp[k + 4] = s.y; sp[k + 5] = s.z - len;
      }
      this.streakGeo.attributes.position.needsUpdate = true;
      this.mats.streak.opacity = 0.24 + boost * 0.34;
      // dust motes
      const dp = this.dustGeo.attributes.position.array;
      for (let i = 0; i < this.dustCount; i++) {
        const d = this.dustData[i];
        d.z += delta * d.sp;
        if (d.z > 14) { d.z -= 206; d.x = (Math.random() * 2 - 1) * 8.2; d.y = 0.3 + Math.random() * 8.0; }
        dp[i * 3] = d.x + Math.sin(this.time * 0.8 + d.ph) * 0.22;
        dp[i * 3 + 1] = d.y + Math.cos(this.time * 0.65 + d.ph) * 0.2;
        dp[i * 3 + 2] = d.z;
      }
      this.dustGeo.attributes.position.needsUpdate = true;
      this.mats.dust.opacity = 0.55 + 0.12 * Math.sin(this.time * 1.7) + boost * 0.25;
      if (this.startRing) {
        this.startRing.position.z += delta;
        if (this.startRing.position.z > 18) this.startRing.position.z -= 34;
      }
    }

    _updateTheme(dt) {
      const k = 1 - Math.exp(-dt * 0.62);
      const c = this.cur, tg = this.tgt;
      for (let i = 0; i < 4; i++) { c.wall[i].lerp(tg.wall[i], k); c.floor[i].lerp(tg.floor[i], k); }
      c.grid.lerp(tg.grid, k); c.fog.lerp(tg.fog, k); c.bg.lerp(tg.bg, k);
      c.ambient.lerp(tg.ambient, k); c.key.lerp(tg.key, k); c.rim.lerp(tg.rim, k);
      c.accent.lerp(tg.accent, k); c.accent2.lerp(tg.accent2, k);
      this._applyTheme();
    }

    _applyTheme() {
      const c = this.cur, W = this.wallUniforms, F = this.floorUniforms;
      if (!W) return;
      for (let i = 0; i < 4; i++) {
        W.uC0.value.copy(c.wall[0]); W.uC1.value.copy(c.wall[1]); W.uC2.value.copy(c.wall[2]); W.uC3.value.copy(c.wall[3]);
        F.uC0.value.copy(c.floor[0]); F.uC1.value.copy(c.floor[1]); F.uC2.value.copy(c.floor[2]); F.uC3.value.copy(c.floor[3]);
      }
      for (const U of [W, F]) { U.uGrid.value.copy(c.grid); U.uAccent.value.copy(c.accent); U.uFog.value.copy(c.fog); }
      this.scene.fog.color.copy(c.fog);
      this.scene.background.copy(c.bg);
      this.hemi.color.copy(c.ambient);
      this.keyLight.color.copy(c.key);
      this.rimLight.color.copy(c.rim);
      this.fillLight.color.copy(c.accent).lerp(c.key, 0.4);
      this.mats.rib.color.copy(c.accent).lerp(c.key, 0.35);
      this.mats.rib.emissive.copy(c.accent);
      this.mats.ribThin.color.copy(c.accent2);
      this.mats.ribThin.emissive.copy(c.accent2);
      this.mats.branch.color.copy(c.accent2).lerp(c.key, 0.4);
      this.mats.branch.emissive.copy(c.accent).multiplyScalar(0.55);
      this.mats.gate.color.copy(c.accent2).lerp(c.key, 0.35);
      this.mats.gateGlow.color.copy(c.accent);
      this.mats.streak.color.copy(c.accent2).lerp(c.key, 0.4);
      this.mats.dust.color.copy(c.accent2).lerp(c.key, 0.45);
    }

    _buildActors() {
      this.playerRig = new AURA.PlayerRig();
      this.scene.add(this.playerRig.root);
      this.wbc = new AURA.WBCModel();
      this.wbc.root.scale.setScalar(1.0);
      this.scene.add(this.wbc.root);
      this._buildMenuHero();
    }

    _buildMenuHero() {
      const g = new T.Group();
      g.name = 'MenuHero';
      const heroMat = new T.MeshPhysicalMaterial({
        vertexColors: true, color: 0xfff2d6, roughness: 0.2, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.18,
        emissive: 0xff9a2e, emissiveIntensity: 0.55, envMapIntensity: 1.7, transparent: true, opacity: 0.97,
      });
      const redMat = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.1, clearcoat: 0.9, emissive: 0x8a0f24, emissiveIntensity: 0.55, envMapIntensity: 1.25 });
      const coreMat = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.18, clearcoat: 1, emissive: 0xff3d9a, emissiveIntensity: 0.75, envMapIntensity: 1.4 });
      const gHeart = AURA.build.buildHeartGeometry('gold');
      const gRed = AURA.build.buildHeartGeometry('red');
      const gCore = AURA.build.buildHeartGeometry('special');
      this.menuHero = { group: g, main: null, ringA: null, ringB: null, glow: null, smalls: [] };
      const main = new T.Mesh(gHeart, heroMat);
      main.scale.setScalar(1.5);
      main.position.set(0, 0, 0);
      g.add(main);
      const glow = new T.Sprite(new T.SpriteMaterial({ map: makeGlowTexture('rgba(255,240,210,0.95)', 'rgba(255,180,80,0.42)', 256), color: 0xffc668, transparent: true, opacity: 0.78, blending: T.AdditiveBlending, depthWrite: false }));
      glow.scale.setScalar(7.2);
      g.add(glow);
      // orbit rings
      const ringMatA = new T.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      const ringMatB = new T.MeshBasicMaterial({ color: 0x9af3ff, transparent: true, opacity: 0.45, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      const ringA = new T.Mesh(new T.TorusGeometry(2.15, 0.022, 8, 80), ringMatA);
      ringA.rotation.set(1.15, 0.2, 0.2);
      g.add(ringA);
      const ringB = new T.Mesh(new T.TorusGeometry(2.55, 0.016, 8, 80), ringMatB);
      ringB.rotation.set(1.3, -0.35, -0.4);
      g.add(ringB);
      // satellite hearts
      const defs = [
        { geo: gRed, mat: redMat, pos: [1.55, -0.85, -1.1], s: 0.52, glow: 0xff5a7a },
        { geo: gCore, mat: coreMat, pos: [-1.35, 0.95, -1.3], s: 0.46, glow: 0xff6fc0 },
        { geo: gRed, mat: redMat, pos: [-1.1, -1.15, -0.8], s: 0.4, glow: 0xff5a7a },
        { geo: gHeart, mat: heroMat, pos: [1.0, 1.45, -1.6], s: 0.42, glow: 0xffc668 },
      ];
      for (const d of defs) {
        const m = new T.Mesh(d.geo, d.mat);
        m.scale.setScalar(d.s);
        m.position.set(d.pos[0], d.pos[1], d.pos[2]);
        g.add(m);
        const sglow = new T.Sprite(new T.SpriteMaterial({ map: makeGlowTexture('rgba(255,255,255,0.9)', 'rgba(255,140,170,0.35)', 128), color: d.glow, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false }));
        sglow.scale.setScalar(d.s * 5.2);
        sglow.position.copy(m.position);
        g.add(sglow);
        this.menuHero.smalls.push({ mesh: m, glow: sglow, base: d.pos.slice(), ph: Math.random() * TAU, s: d.s });
      }
      Object.assign(this.menuHero, { main, ringA, ringB, glow, g });
      g.position.set(1.52, 3.28, -1.2);
      g.visible = false;
      this.scene.add(g);
    }

    // ── Called by game each frame ───────────────────────────────
    update(dt, time, view) {
      dt = Math.min(Math.max(dt, 0), 0.06);
      const mode = view.mode || this.mode;
      this.mode = mode;
      this.time = time;
      const delta = view.delta || 0;
      this.flowDist += delta;
      const paused = mode === 'paused';
      const step = paused ? 0 : dt;

      // environment scroll + shader uniforms
      if (delta !== 0) this._updateEnvironment(step, delta);
      else { this.mats.streak.opacity = 0.24 + this.boostAmt * 0.34; }
      this._updateTheme(step);
      const W = this.wallUniforms, F = this.floorUniforms;
      W.uTime.value = time; W.uFlow.value = this.flowDist;
      F.uTime.value = time; F.uFlow.value = this.flowDist;
      this.flashBoost = Math.max(0, this.flashBoost - step * 2.4);
      this.boostAmt = damp(this.boostAmt, view.boost ? 1 : 0, 6, step);
      W.uFlash.value = F.uFlash.value = this.flashBoost;
      W.uBoost.value = F.uBoost.value = this.boostAmt;

      // player state
      const pl = view.player || {};
      this._followX = pl.x || 0;

      // entities + fx
      this._updateEntities(step, delta, time, view);
      this._updateFX(step, delta);

      // player rig
      const rigSt = {
        speed: view.speed || 15, laneVel: pl.laneVel || 0, height: pl.height || 0, vy: pl.vy || 0,
        airborne: !!pl.airborne, sliding: !!pl.sliding, chase: view.chase || 0.1,
        powers: pl.powers || {}, boost: !!view.boost, visible: true,
      };
      if (mode === 'menu') this.playerRig.root.position.set(window.innerWidth < 900 ? 1.4 : -0.55, 0, 0);
      else this.playerRig.root.position.set(pl.x || 0, 0, 0);
      this.playerRig.update(step, rigSt);

      // leukocyte + camera
      this._updateWBC(step, view);
      this._updateCamera(step, view);
      this._updateMenuHero(step, time, mode);

      // nearest pulse for shader accent (only in run)
      if (!this.suspendRender) this.renderer.render(this.scene, this.camera);
    }

    _updateMenuHero(dt, time, mode) {
      const hero = this.menuHero;
      if (!hero) return;
      const show = mode === 'menu';
      hero.group.visible = show;
      if (!show) return;
      const g = hero.group;
      const narrow = window.innerWidth < 900;
      g.position.x = narrow ? -1.19 : 1.15;
      g.position.y = (narrow ? 7.16 : 3.28) + Math.sin(time * 0.9) * 0.12;
      g.scale.setScalar(narrow ? 0.28 : 1);
      g.rotation.y = Math.sin(time * 0.42) * 0.32 - 0.18;
      hero.main.rotation.y = Math.sin(time * 0.7) * 0.45;
      hero.main.rotation.z = Math.sin(time * 0.55 + 0.5) * 0.06;
      const pulse = 1 + Math.sin(time * 2.4) * 0.025;
      hero.main.scale.set(1.5 * pulse, 1.5 * pulse, 1.5 * pulse);
      hero.glow.material.opacity = 0.64 + 0.12 * Math.sin(time * 2.2);
      hero.ringA.rotation.z = time * 0.35;
      hero.ringB.rotation.z = -time * 0.26;
      for (const s of hero.smalls) {
        const k = Math.sin(time * 1.2 + s.ph);
        s.mesh.position.y = s.base[1] + k * 0.16;
        s.mesh.rotation.y = time * 0.8 + s.ph;
        s.glow.position.y = s.mesh.position.y;
        s.glow.material.opacity = 0.45 + 0.14 * Math.sin(time * 2 + s.ph);
      }
    }

    _updateWBC(dt, view) {
      const mode = view.mode || 'menu';
      const pl = view.player || {};
      const px = pl.x || 0;
      const chase = clamp(view.chase != null ? view.chase : 0.15, 0, 1);
      let tx, ty, tz, ts, lam = 5;
      if (mode === 'menu') {
        const narrow = window.innerWidth < 900;
        tx = narrow ? -4.9 : -1.1; ty = narrow ? 6.52 : 3.45; tz = narrow ? 1.27 : -3.1; ts = narrow ? 0.46 : 0.94; lam = 2.5;
      } else if (mode === 'caught' || mode === 'gameover') {
        tx = px; ty = 1.62; tz = 0.15; ts = 2.08; lam = 5.5;
      } else {
        const portrait = this.camera.aspect < 0.82;
        // closes the gap from far behind-left (distanced) to looming over the runner (critical)
        const k = clamp((chase - 0.08) / 0.74, 0, 1);
        const ck = k * k * (3 - 2 * k);
        if (portrait) {
          // Portrait phones have a narrow horizontal field of view: keep the leukocyte
          // out at the far left edge so it never sits on top of a lane while playing.
          tx = lerp(-5.4, -4.3, ck) + px * 0.35;
          ty = lerp(1.05, 2.1, ck);
          tz = lerp(1.4, 2.8, ck);
          ts = lerp(0.5, 0.72, ck);
        } else {
          // Wide/landscape: loom in from the far left edge, staying clear of the left lane.
          tx = lerp(-4.25, -2.95, ck) + px * 0.55;
          ty = lerp(1.78, 2.85, ck);
          tz = lerp(2.5, 4.7, ck);
          ts = lerp(0.7, 0.98, ck);
        }
        lam = 4.5;
      }
      this._wbcPos.x = damp(this._wbcPos.x, tx, lam, dt);
      this._wbcPos.y = damp(this._wbcPos.y, ty, lam * 0.8, dt);
      this._wbcPos.z = damp(this._wbcPos.z, tz, lam, dt);
      this._wbcScale = damp(this._wbcScale, ts, 3.6, dt);
      const w = this.wbc;
      w.root.position.copy(this._wbcPos);
      w.root.scale.setScalar(this._wbcScale);
      w.setCaught(mode === 'caught' || mode === 'gameover');
      w.update(dt, this.time, chase, mode);
    }

    _updateCamera(dt, view) {
      const mode = view.mode || 'menu';
      const pl = view.player || {};
      const px = pl.x || 0;
      const cam = this.camera;
      const portrait = cam.aspect < 0.82;
      const wide = cam.aspect > 1.9;
      const boost = view.boost ? 1 : 0;
      const desiredPos = this._tmpV;
      let targetFov = 58, lam = 6.2, lookLam = 7.5;
      const look = this._lookAt;
      if (mode === 'menu') {
        const narrow = window.innerWidth < 900;
        if (narrow) {
          desiredPos.set(-2.4, 3.9, 10.6);
          look.set(-3.5, 2.25, -2.2);
          targetFov = 62;
        } else {
          desiredPos.set(-2.55, 3.55, 8.6);
          look.set(-3.95, 2.1, -2.4);
          targetFov = 52;
        }
        lam = 2.6; lookLam = 2.8;
      } else if (mode === 'caught' || mode === 'gameover') {
        desiredPos.set(px * 0.25 + 0.85, 4.35, 8.55);
        look.set(px * 0.4, 1.95, 0.15);
        targetFov = 60;
        lam = 4.5; lookLam = 5;
      } else {
        let camZ = 9.9, camY = 4.25, lookY = 1.55, lookZ = -8.8, fov = 58;
        if (portrait) { camZ = 11.6; camY = 4.9; lookY = 1.45; lookZ = -9.5; fov = 70; }
        else if (wide) { camZ = 9.4; camY = 3.95; lookY = 1.5; lookZ = -9.2; fov = 62; }
        desiredPos.set(px * 0.24, camY + (view.boost ? -0.12 : 0), camZ - (view.boost ? 0.45 : 0));
        look.set(px * 0.36, lookY, lookZ);
        targetFov = fov + (view.boost ? 7 : 0);
        if (mode === 'countdown') { lam = 3.2; lookLam = 4; }
      }
      const k = 1 - Math.exp(-lam * dt);
      cam.position.lerp(desiredPos, mode === 'paused' ? 0 : k);
      const lk = 1 - Math.exp(-lookLam * dt);
      this._smoothLook = this._smoothLook || look.clone();
      if (mode === 'menu' && this._lastMode !== 'menu') this._smoothLook.copy(look);
      this._smoothLook.lerp(look, mode === 'paused' ? 0 : lk);
      this._lastMode = mode;

      // screen shake
      this.shake = Math.max(0, this.shake - dt * (1.6 + this.shake * 3.2));
      let sx = 0, sy = 0, sr = 0;
      if (this.shake > 0.001 && mode !== 'paused') {
        const s = this.shake * this.shake * 0.9 + this.shake * 0.2;
        sx = (Math.random() * 2 - 1) * s;
        sy = (Math.random() * 2 - 1) * s * 0.8;
        sr = (Math.random() * 2 - 1) * this.shake * 0.018;
      }
      cam.position.x += sx;
      cam.position.y += sy;
      cam.lookAt(this._smoothLook.x, this._smoothLook.y, this._smoothLook.z);
      cam.rotation.z += sr;

      targetFov = clamp(targetFov + boost * 2, 40, 82);
      if (Math.abs(cam.fov - targetFov) > 0.01) {
        cam.fov = damp(cam.fov, targetFov, 4.5, dt);
        cam.updateProjectionMatrix();
        if (this.fxParticles) this.fxParticles.updatePixelFactor(cam, this.renderer);
      }
    }

    // ── Public helpers ──────────────────────────────────────────
    kick(amount) { this.shake = Math.min(1.5, Math.max(this.shake, amount)); }
    flash(amount) { this.flashBoost = Math.min(1.5, this.flashBoost + amount); }

    resize() {
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
      const mobile = this.mobile;
      const cap = mobile ? 1.5 : 1.75;
      this._dprCap = cap;
      if (this._dprScale == null) this._dprScale = 1;
      const dpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, cap) * this._dprScale);
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
      const aspect = w / h;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.viewW = w; this.viewH = h;
      if (this.fxParticles) this.fxParticles.updatePixelFactor(this.camera, this.renderer);
    }

    /** Adaptive resolution: on high-DPI screens, step the render scale down
     *  toward 1× when frames stay slow, so gameplay remains responsive. */
    noteFrame(rawSec) {
      if (this.suspendRender) return;
      const base = Math.min(window.devicePixelRatio || 1, this._dprCap || 1.5);
      if (base * (this._dprScale || 1) <= 1.02) { this._slow = 0; return; }
      const sec = Math.min(rawSec || 0, 0.25);
      if (sec > 1 / 40) this._slow = (this._slow || 0) + sec;
      else this._slow = Math.max(0, (this._slow || 0) - sec * 0.6);
      if (this._slow > 1.5) {
        this._slow = 0;
        this._dprScale = Math.max(0.55, (this._dprScale || 1) * 0.82);
        this.resize();
      }
    }

    project(x, y, z) {
      const v = this._proj || (this._proj = new T.Vector3());
      v.set(x, y, z).project(this.camera);
      const w = this.viewW || window.innerWidth, h = this.viewH || window.innerHeight;
      return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible: v.z < 1 && v.z > -1 };
    }

    setScan(on) { this.scanActive = !!on; }
  }

  AURA.World = World;
  AURA.glowTexture = makeGlowTexture;
})();
