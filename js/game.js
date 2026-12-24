/* ═══════════════════════════════════════════════════════════════
   AURA RUN — Game director: state machine, physics, patterns,
   collisions, power-ups, UI, persistence, input & audio.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const AURA = window.AURA;
  const T = window.THREE;
  const { clamp, lerp } = AURA.math;

  // ─────────────────────────────────────────────────────────────
  //  Constants & tiny utilities
  // ─────────────────────────────────────────────────────────────
  const SAVE_KEY = 'aurarun_save_v1';
  const MAX_BOARD = 10;       // leaderboard keeps the best 10 runs
  const TAG_FALLBACK = 'RUNNER';
  const LANES = [-2.7, 0, 2.7];
  const ZONE_LEN = 650;
  const COUNT_STEP = 0.64;
  const BASE_SPEED = 17;
  const MAX_LIVES = 3;
  const GRAVITY = 24;
  const JUMP_V = 9.8;
  const SLIDE_TIME = 0.84;
  const MAX_POWER = { golden: 7.0, pulse: 5.5, scanner: 9.0, shield: 4.2 };
  const POWER_LABEL = { golden: 'GOLDEN HEART', pulse: 'ELECTRICAL PULSE', regen: 'REGENERATION', scanner: 'DEEPMYO SCANNER' };
  const POWER_RING = { golden: '#ffd36a', pulse: '#7df9ff', regen: '#ff9fc8', scanner: '#ff7fc2' };
  const CHIP_DEFS = {
    golden: { cls: 'golden', icon: '#i-heart-gold', title: 'GOLDEN HEART', max: MAX_POWER.golden, key: 'golden' },
    pulse: { cls: 'electric', icon: '#i-pulse', title: 'ELECTRICAL PULSE', max: MAX_POWER.pulse, key: 'pulse' },
    scanner: { cls: 'scanner', icon: '#i-scanner', title: 'DEEPMYO SCANNER', max: MAX_POWER.scanner, key: 'scanner' },
    shield: { cls: 'shield', icon: '#i-regen', title: 'REGEN SHIELD', max: MAX_POWER.shield, key: 'shield' },
  };
  const TIPS = [
    'Dodge erythrocytes · Harvest hearts · Outrun the leukocyte',
    'Jump the low discs · Slide under the high discs · Switch lanes for blockers',
    'Chain hearts to push the leukocyte back · Grab bio-enhancers',
    'Every collision feeds the leukocyte — keep three vitality pips alive',
  ];
  const rndLane = () => (Math.random() * 3) | 0;
  const otherLanes = (l) => [0, 1, 2].filter((k) => k !== l);
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  const pickOne = (arr) => arr[(Math.random() * arr.length) | 0];
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');
  const $ = (id) => document.getElementById(id);

  // ─────────────────────────────────────────────────────────────
  //  Module state
  // ─────────────────────────────────────────────────────────────
  let world = null, audio = null;
  let state = 'menu';
  let session = null;
  let save = { bestScore: 0, bestDistance: 0, totalHearts: 0, games: 0, suit: 0, muted: false, volume: 70, tag: TAG_FALLBACK, leaderboard: [], lastEntryId: '' };
  let lastEntry = null; // this session's qualifying run (game over screen), editable until the next run
  let saveMigrated = false;
  let modalOpen = null;
  let lastFocus = null;
  let gameClock = 0;
  let lastFrame = 0;
  let app = null, canvas = null;
  let els = {};
  let pips = [];
  let chipEls = {};
  let toastTimer = 0;
  let swipe = null;
  let ui = { score: -1, dist: -1, hearts: -1, best: -1, combo: -1, chaseTier: '', lives: -1 };
  let recordToken = 0;

  // ─────────────────────────────────────────────────────────────
  //  Persistence (profile + persistent leaderboard)
  // ─────────────────────────────────────────────────────────────
  function cleanTag(v, allowEmpty) {
    let s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12).toUpperCase();
    if (!s && !allowEmpty) s = TAG_FALLBACK;
    return s;
  }
  function normBoardEntry(o) {
    if (!o || typeof o !== 'object') return null;
    const score = Math.max(0, Math.floor(Number(o.score) || 0));
    const distance = Math.max(0, Math.floor(Number(o.distance) || 0));
    if (score <= 0 && distance <= 0) return null;
    return {
      id: typeof o.id === 'string' && o.id ? o.id.slice(0, 40) : ('r' + Math.random().toString(36).slice(2, 10)),
      name: cleanTag(o.name),
      score, distance,
      hearts: Math.max(0, Math.floor(Number(o.hearts) || 0)),
      suit: clamp((Number(o.suit) || 0) | 0, 0, 2),
      zone: clamp((Number(o.zone) || 0) | 0, 0, 3),
      date: Math.max(0, Number(o.date) || 0),
    };
  }
  function sortBoard(list) {
    // Highest score first; ties -> longer distance; then the earlier run keeps its place.
    return list.sort((a, b) => (b.score - a.score) || (b.distance - a.distance) || (a.date - b.date) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          save.bestScore = Math.max(0, Number(o.bestScore) || 0);
          save.bestDistance = Math.max(0, Number(o.bestDistance) || 0);
          save.totalHearts = Math.max(0, Number(o.totalHearts) || 0);
          save.games = Math.max(0, Number(o.games) || 0);
          save.suit = clamp((Number(o.suit) || 0) | 0, 0, 2);
          save.muted = !!o.muted;
          save.volume = clamp(Number(o.volume != null ? o.volume : 70), 0, 100);
          save.tag = cleanTag(o.tag);
          let board = null;
          if (Array.isArray(o.leaderboard)) {
            board = [];
            for (const e of o.leaderboard) { const n = normBoardEntry(e); if (n) board.push(n); }
          }
          if (!board) {
            // Older save without a leaderboard: seed it with the stored personal best.
            board = [];
            if (save.bestScore > 0) {
              const seed = normBoardEntry({ id: 'legacy-best', name: save.tag, score: save.bestScore, distance: save.bestDistance, hearts: 0, suit: save.suit, zone: 0, date: Date.now() });
              if (seed) { board.push(seed); saveMigrated = true; }
            }
          }
          save.leaderboard = sortBoard(board).slice(0, MAX_BOARD);
          save.lastEntryId = typeof o.lastEntryId === 'string' && save.leaderboard.some((e) => e.id === o.lastEntryId) ? o.lastEntryId : '';
        }
      }
    } catch (err) { /* private mode / blocked storage — play on */ }
  }
  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (err) { /* ignore */ }
  }
  /** Insert a finished run into the persistent top-10 board. Returns { entry, rank, qualified } or null. */
  function boardInsert(run) {
    if (!run) return null;
    const score = Math.max(0, Math.floor(Number(run.score) || 0));
    const distance = Math.max(0, Math.floor(Number(run.distance) || 0));
    if (score <= 0 && distance <= 0) return null; // ignore empty / instant runs
    const entry = normBoardEntry({
      id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      name: save.tag, score, distance,
      hearts: run.hearts, suit: run.suit, zone: run.zone, date: Date.now(),
    });
    if (!entry) return null;
    const list = save.leaderboard.slice();
    list.push(entry);
    sortBoard(list);
    const pos = list.indexOf(entry) + 1;
    const qualified = pos <= MAX_BOARD;
    save.leaderboard = list.slice(0, MAX_BOARD);
    if (qualified) save.lastEntryId = entry.id;
    return { entry, rank: qualified ? pos : 0, qualified };
  }
  const SUIT_NAMES = ['VOYAGER', 'HEMO', 'PLATINUM'];
  function fmtDay(ms) {
    if (!ms) return '';
    try {
      const d = new Date(ms);
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    } catch (err) { return ''; }
  }
  function renderLeaderboard() {
    if (!els.lbList) return;
    const list = save.leaderboard || [];
    setText(els.lbRuns, fmt(save.games));
    setText(els.lbBest, fmt(save.bestScore));
    els.lbBestDist.innerHTML = fmt(Math.floor(save.bestDistance)) + '<em>m</em>';
    els.lbEmpty.classList.toggle('hidden', list.length > 0);
    els.lbList.innerHTML = '';
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const latest = e.id === save.lastEntryId;
      const li = document.createElement('li');
      li.className = 'lb-row' + (i < 3 ? ' r' + (i + 1) : '') + (latest ? ' latest' : '');
      const rank = document.createElement('span');
      rank.className = 'lb-rank';
      rank.textContent = String(i + 1);
      const main = document.createElement('span');
      main.className = 'lb-main';
      const name = document.createElement('span');
      name.className = 'lb-name';
      const nameText = document.createElement('span');
      nameText.className = 'lb-name-text';
      nameText.textContent = e.name;
      name.appendChild(nameText);
      if (latest) {
        const chip = document.createElement('i');
        chip.className = 'lb-new';
        chip.textContent = 'LAST RUN';
        name.appendChild(chip);
      }
      const meta = document.createElement('span');
      meta.className = 'lb-meta';
      const bits = [];
      if (e.date) bits.push(fmtDay(e.date));
      bits.push(fmt(e.distance) + ' m');
      bits.push(e.hearts + (e.hearts === 1 ? ' heart' : ' hearts'));
      bits.push(SUIT_NAMES[clamp(e.suit | 0, 0, 2)]);
      meta.textContent = bits.filter(Boolean).join(' · ');
      main.appendChild(name);
      main.appendChild(meta);
      const score = document.createElement('span');
      score.className = 'lb-score';
      score.textContent = fmt(e.score);
      li.appendChild(rank);
      li.appendChild(main);
      li.appendChild(score);
      els.lbList.appendChild(li);
    }
    if (els.lbTagInput && document.activeElement !== els.lbTagInput) els.lbTagInput.value = save.tag || '';
  }
  /** Live-sync the runner tag inputs; a just-finished qualifying run is renamed with them. */
  function syncTagFrom(input) {
    const tag = cleanTag(input.value, true);
    save.tag = tag;
    const display = tag || TAG_FALLBACK;
    if (lastEntry && lastEntry.id === save.lastEntryId) {
      lastEntry.name = display;
      for (const e of save.leaderboard) if (e.id === lastEntry.id) e.name = display;
    }
    persist();
    const other = input === els.lbTagInput ? els.goTagInput : els.lbTagInput;
    if (other && document.activeElement !== other) other.value = tag;
    if (modalOpen === 'leaderboard') renderLeaderboard();
  }
  function bindTagInput(input) {
    if (!input) return;
    input.addEventListener('input', () => syncTagFrom(input));
    input.addEventListener('blur', () => {
      const tag = cleanTag(input.value, false);
      if (input.value !== tag) input.value = tag;
      save.tag = tag;
      syncTagFrom(input);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); input.blur(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); input.blur(); }
    });
  }

  // ─────────────────────────────────────────────────────────────
  //  Audio glue
  // ─────────────────────────────────────────────────────────────
  function ensureAudio() {
    if (!audio) return;
    if (!audio.ready) {
      audio.volume = save.volume / 100;
      audio.muted = save.muted;
      audio.init();
      applyAudioSettings();
    } else if (audio.ctx && audio.ctx.state === 'suspended') {
      audio.unlock();
    }
  }
  function applyAudioSettings() {
    if (!audio) return;
    audio.setVolume(save.volume / 100);
    audio.setMuted(save.muted);
  }
  function syncAudioUI() {
    document.querySelectorAll('.js-mute').forEach((btn) => {
      btn.classList.toggle('muted', save.muted);
      btn.setAttribute('aria-label', save.muted ? 'Unmute sound' : 'Mute sound');
      btn.setAttribute('title', save.muted ? 'Unmute (M)' : 'Mute (M)');
      const use = btn.querySelector('use');
      if (use) use.setAttribute('href', save.muted ? '#i-mute' : '#i-sound');
    });
    document.querySelectorAll('.js-volume').forEach((inp) => {
      if (document.activeElement !== inp || Number(inp.value) !== save.volume) inp.value = save.volume;
      inp.style.setProperty('--val', save.volume + '%');
    });
    document.querySelectorAll('.js-volume-value').forEach((el) => { el.textContent = Math.round(save.volume) + '%'; });
  }
  function toggleMute() {
    save.muted = !save.muted;
    if (audio && audio.ready) audio.setMuted(save.muted);
    else ensureAudio();
    syncAudioUI();
    persist();
    if (!save.muted) { ensureAudio(); audio.sfx('ui'); }
  }

  // ─────────────────────────────────────────────────────────────
  //  HUD / DOM helpers
  // ─────────────────────────────────────────────────────────────
  function setState(next) {
    state = next;
    app.dataset.state = next;
  }
  function setText(el, val) { if (el && el.textContent !== String(val)) el.textContent = val; }

  function renderPips(flashIndex) {
    if (!els.pips) return;
    els.pips.innerHTML = '';
    pips = [];
    const max = session ? session.maxLives : MAX_LIVES;
    const lives = session ? session.lives : MAX_LIVES;
    for (let i = 0; i < max; i++) {
      const s = document.createElement('span');
      s.className = 'pip' + (i >= lives ? ' lost' : '') + (i === flashIndex ? ' flash' : '');
      els.pips.appendChild(s);
      pips.push(s);
    }
  }

  function cssFlash(cls) {
    if (!els.flash) return;
    els.flash.className = '';
    void els.flash.offsetWidth;
    els.flash.className = cls;
  }

  function toast(text, ms) {
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms || 1900);
  }

  function floatPopup(text, x, y, z, cls, sub) {
    if (!world || !els.fx) return;
    const p = world.project(x, y, z);
    const el = document.createElement('div');
    el.className = 'float-score ' + (cls || '');
    el.innerHTML = text + (sub ? '<small>' + sub + '</small>' : '');
    const w = window.innerWidth, h = window.innerHeight;
    el.style.left = clamp(p.x, 56, w - 56) + 'px';
    el.style.top = clamp(p.y, 78, h - 100) + 'px';
    els.fx.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 1020);
  }

  function showBanner(zoneIdx) {
    const th = AURA.THEMES[zoneIdx];
    if (!th || !els.banner) return;
    setText(els.bannerName, th.name);
    setText(els.bannerDesc, th.desc);
    els.banner.classList.remove('show');
    void els.banner.offsetWidth;
    els.banner.classList.add('show');
  }

  function ensureChip(key) {
    let c = chipEls[key];
    if (c) {
      if (c.leaving) {
        c.leaving = false;
        clearTimeout(c.timer);
        c.el.classList.remove('leaving');
      }
      return c;
    }
    const def = CHIP_DEFS[key];
    const el = document.createElement('div');
    el.className = 'pu-chip ' + def.cls;
    el.innerHTML = '<svg><use href="' + def.icon + '"/></svg><div class="pu-info"><b>' + def.title + '</b><small><span class="pu-sec">' + def.max.toFixed(1) + 's</span><span>ACTIVE</span></small><div class="pu-bar"><i style="width:100%"></i></div></div>';
    const use = el.querySelector('use');
    if (use) use.setAttribute('href', def.icon);
    els.powerStack.appendChild(el);
    c = { el, sec: el.querySelector('.pu-sec'), bar: el.querySelector('.pu-bar i'), leaving: false, timer: 0, key };
    chipEls[key] = c;
    return c;
  }
  function setChip(key, t, max) {
    if (t > 0.0001) {
      const c = ensureChip(key);
      const s = t >= 10 ? t.toFixed(0) : t.toFixed(1);
      if (c.sec.textContent !== s + 's') c.sec.textContent = s + 's';
      c.bar.style.width = clamp((t / max) * 100, 0, 100).toFixed(1) + '%';
    } else {
      releaseChip(key);
    }
  }
  function releaseChip(key) {
    const c = chipEls[key];
    if (!c || c.leaving) return;
    c.leaving = true;
    c.el.classList.add('leaving');
    c.timer = setTimeout(() => {
      if (chipEls[key] === c && c.leaving) {
        if (c.el.parentNode) c.el.parentNode.removeChild(c.el);
        delete chipEls[key];
      }
    }, 300);
  }
  function clearChips(instant) {
    for (const k of Object.keys(chipEls)) {
      const c = chipEls[k];
      clearTimeout(c.timer);
      if (c.el.parentNode) c.el.parentNode.removeChild(c.el);
      delete chipEls[k];
    }
    chipEls = {};
    if (instant && els.powerStack) els.powerStack.innerHTML = '';
  }

  function updateHud() {
    const s = session;
    if (!s) return;
    const sc = Math.floor(s.scoreF), dist = Math.floor(s.distance);
    if (sc !== ui.score) { ui.score = sc; setText(els.score, fmt(sc)); }
    if (dist !== ui.dist) {
      ui.dist = dist;
      els.dist.innerHTML = fmt(dist) + '<em>m</em>';
    }
    if (s.hearts !== ui.hearts) { ui.hearts = s.hearts; setText(els.hearts, s.hearts); }
    const bestNow = Math.max(save.bestScore, sc);
    if (bestNow !== ui.best) { ui.best = bestNow; setText(els.best, fmt(bestNow)); }

    // Leukocyte pursuit gauge
    els.vitals.style.setProperty('--chase', s.chase.toFixed(3));
    const tier = s.chase >= 0.72 ? 'high' : s.chase >= 0.4 ? 'mid' : 'low';
    if (tier !== ui.chaseTier) {
      ui.chaseTier = tier;
      app.dataset.chase = tier;
      setText(els.chaseStatus, tier === 'low' ? 'DISTANCED' : tier === 'mid' ? 'CLOSING IN' : 'CRITICAL');
    }

    // Combo chip
    if (s.combo !== ui.combo) {
      const prev = ui.combo;
      ui.combo = s.combo;
      if (s.combo >= 3) {
        els.combo.classList.add('show');
        els.comboB.textContent = '×' + s.combo;
        els.combo.classList.remove('bump');
        void els.combo.offsetWidth;
        els.combo.classList.add('bump');
      } else {
        els.combo.classList.remove('show');
      }
      if (prev === -1) els.combo.classList.remove('show');
    }

    // Power-up chips
    setChip('golden', s.power.golden, MAX_POWER.golden);
    setChip('pulse', s.power.pulse, MAX_POWER.pulse);
    setChip('scanner', s.power.scanner, MAX_POWER.scanner);
    setChip('shield', s.shield, MAX_POWER.shield);

    // Overlay classes
    app.classList.toggle('boosting', s.power.pulse > 0);
    app.classList.toggle('golden', s.power.golden > 0);
    app.classList.toggle('scan-active', s.power.scanner > 0);
  }

  function refreshMenu() {
    setText(els.menuBest, fmt(save.bestScore));
    els.menuBestDist.innerHTML = fmt(Math.floor(save.bestDistance)) + '<em>m</em>';
    setText(els.menuHearts, fmt(save.totalHearts));
    document.querySelectorAll('.suit-btn').forEach((b) => {
      const on = Number(b.dataset.suit) === save.suit;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (els.best) setText(els.best, fmt(save.bestScore));
  }

  // ─────────────────────────────────────────────────────────────
  //  Session lifecycle
  // ─────────────────────────────────────────────────────────────
  function cleanupWorldEntities() {
    if (!world) return;
    for (const e of world.entities.slice()) {
      world.removeEntity(e);
      world._disposeEntity(e);
    }
    world.entities.length = 0;
    world.setScan(false);
  }

  function makeSession() {
    return {
      scoreF: 0, distance: 0, hearts: 0, combo: 0, comboTimer: 0, maxCombo: 0,
      lives: MAX_LIVES, maxLives: MAX_LIVES, chase: 0.12, invuln: 0, shield: 0, grace: 0,
      power: { golden: 0, pulse: 0, scanner: 0 },
      speed: BASE_SPEED, lane: 1, x: 0, laneVel: 0, y: 0, vy: 0, grounded: true, sliding: false,
      slideTimer: 0, jumpBuf: 0, slideBuf: 0, fastFall: false,
      patternIndex: 0, nextPatternAt: 62, nextPowerAt: 172 + Math.random() * 48, lastPattern: '', lastWasVertical: false, lastPower: '',
      nextGate: ZONE_LEN, zone: 0, heartPity: 0,
      goHide: 0, hintTimer: 0, runTime: 0, countdown: { t: 0, step: -1 }, catch: null, deathReason: '',
      goldCount: 0, coreCount: 0, shatterCount: 0,
    };
  }

  function startRun() {
    ensureAudio();
    closeModal(null, true);
    els.gameover.classList.add('hidden');
    els.pause.classList.add('hidden');
    els.menu.classList.remove('hidden'); // hidden via data-state CSS while playing
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    cleanupWorldEntities();
    clearChips(true);
    els.fx.innerHTML = '';
    els.combo.classList.remove('show', 'bump');
    els.toast.classList.remove('show');
    els.hint.classList.remove('fade');
    app.classList.remove('boosting', 'golden', 'scan-active');
    app.dataset.chase = 'low';
    recordToken++;
    lastEntry = null;
    session = makeSession();
    world.setZone(0, true);
    world.setScan(false);
    world.playerRig.setSkin(save.suit);
    // countdown overlay
    els.countdown.classList.remove('hidden');
    els.countdownNumber.textContent = '3';
    els.countdownNumber.classList.remove('go');
    els.countdownNumber.style.animation = 'none';
    void els.countdownNumber.offsetWidth;
    els.countdownNumber.style.animation = '';
    els.countdownFill.style.width = '0%';
    els.countdownTip.textContent = TIPS[(Math.random() * TIPS.length) | 0];
    // HUD reset
    renderPips();
    ui = { score: -1, dist: -1, hearts: -1, best: -1, combo: -1, chaseTier: '', lives: -1 };
    els.comboB.textContent = '×0';
    els.chaseStatus.textContent = 'DISTANCED';
    els.vitals.style.setProperty('--chase', '0.120');
    setState('countdown');
    audio.setMode('run');
    audio.setChase(0.12);
    updateHud();
  }

  function goMenu() {
    recordToken++;
    els.menu.classList.remove('hidden');
    els.pause.classList.add('hidden');
    els.gameover.classList.add('hidden');
    els.countdown.classList.add('hidden');
    closeModal(null, true);
    cleanupWorldEntities();
    clearChips(true);
    els.fx.innerHTML = '';
    els.combo.classList.remove('show', 'bump');
    els.toast.classList.remove('show');
    clearTimeout(toastTimer);
    lastEntry = null;
    app.classList.remove('boosting', 'golden', 'scan-active');
    app.dataset.chase = 'low';
    session = null;
    world.setScan(false);
    world.setZone(0, true);
    refreshMenu();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    setState('menu');
    if (audio) audio.setMode('menu');
  }

  function pauseGame(auto) {
    if (state !== 'playing' || !session) return;
    clearTimeout(toastTimer);
    els.toast.classList.remove('show');
    setState('paused');
    els.pause.classList.remove('hidden');
    if (audio) { audio.setMode('pause'); if (!auto) audio.sfx('uiBack'); }
    if (session.speed > 0) {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    }
  }

  function resumeGame() {
    if (state !== 'paused' || !session) return;
    els.pause.classList.add('hidden');
    setState('playing');
    session.invuln = Math.max(session.invuln, 0);
    if (audio) { audio.setMode('run'); audio.sfx('ui'); audio.setChase(session.chase); }
    lastFrame = performance.now();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // ─────────────────────────────────────────────────────────────
  //  Input actions
  // ─────────────────────────────────────────────────────────────
  function markHintUsed() {
    if (session && !session.hintUsed) {
      session.hintUsed = true;
      session.hintTimer = Math.max(session.hintTimer, 1.2);
    }
  }
  function moveLane(dir) {
    if (state !== 'playing' || !session) return;
    const s = session;
    const next = clamp(s.lane + dir, 0, 2);
    if (next === s.lane) return;
    s.lane = next;
    if (audio) audio.sfx('lane', { dir });
    markHintUsed();
  }
  function doJump() {
    if (state !== 'playing' || !session) return;
    const s = session;
    if (s.grounded) {
      s.sliding = false; s.slideTimer = 0;
      s.vy = JUMP_V; s.grounded = false; s.fastFall = false; s.jumpBuf = 0; s.slideBuf = 0;
      if (audio) audio.sfx('jump');
    } else {
      s.jumpBuf = 0.14;
    }
    markHintUsed();
  }
  function startSlide() {
    const s = session;
    if (!s || !s.grounded) return;
    s.sliding = true; s.slideTimer = SLIDE_TIME; s.jumpBuf = 0;
    if (audio) audio.sfx('slide');
  }
  function doSlide() {
    if (state !== 'playing' || !session) return;
    const s = session;
    if (s.grounded) {
      startSlide();
    } else {
      if (!s.fastFall) { if (audio) audio.sfx('dive'); }
      s.fastFall = true;
      s.vy = Math.min(s.vy, -15.5);
      s.slideBuf = 0.22;
    }
    markHintUsed();
  }
  const SWIPE_MIN = 16; // px of travel before a pointer/touch gesture counts as a swipe
  function handleSwipe(dx, dy) {
    if (state !== 'playing') return;
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (Math.max(ax, ay) < SWIPE_MIN) return;
    if (!swipe || swipe.fired) return;
    swipe.fired = true;
    // Vertical gestures win unless the swipe is clearly sideways (11° bias toward jump/slide).
    if (ax > ay * 1.12) moveLane(dx > 0 ? 1 : -1);
    else if (dy < 0) doJump();
    else doSlide();
  }
  function findTouch(list, id) {
    if (!list) return null;
    for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
    return null;
  }

  // ─────────────────────────────────────────────────────────────
  //  Pattern generator
  // ─────────────────────────────────────────────────────────────
  /**
   * Returns { obs:[{dz,lane,kind}], hearts:[{dz,lane,y,force?}], span, vertical, trailLane }
   * Every row is guaranteed to have a safe solution; multi-row patterns use
   * lane-only rows so consecutive rows never demand incompatible vertical verbs.
   */
  function generatePattern(name, d) {
    const obs = [], hearts = [];
    const O = (dz, lane, kind) => obs.push({ dz, lane, kind });
    const H = (dz, lane, y, force) => hearts.push({ dz, lane, y: y == null ? 1.32 : y, force });
    const arc = (dz, lane, midY, baseY, step, force) => {
      H(dz - step, lane, baseY); H(dz, lane, midY, force); H(dz + step, lane, baseY + 0.32);
    };
    let span = 0, vertical = false, trailLane = null;

    switch (name) {
      case 'single': {
        const l = rndLane(); O(0, l, 'full');
        trailLane = pickOne(otherLanes(l));
        H(3, trailLane, 1.32);
        span = 0;
        break;
      }
      case 'double': {
        const sh = shuffle([0, 1, 2]);
        O(0, sh[0], 'full'); O(0, sh[1], 'full');
        trailLane = sh[2]; H(2, sh[2], 1.32); H(7, sh[2], 1.32);
        span = 7;
        break;
      }
      case 'slalom': {
        const seq = shuffle([0, 1, 2]);
        for (let i = 0; i < 3; i++) {
          const dz = i * 14;
          O(dz, seq[i], 'full');
          const fl = otherLanes(seq[i]);
          H(dz + 5, fl[i % 2], 1.32);
        }
        trailLane = otherLanes(seq[2])[0];
        span = 33;
        break;
      }
      case 'jumpGate': {
        for (let l = 0; l < 3; l++) O(0, l, 'low');
        arc(0, 1, 2.62, 1.34, 6.4);
        trailLane = 1; span = 6.4; vertical = true;
        break;
      }
      case 'slideGate': {
        for (let l = 0; l < 3; l++) O(0, l, 'high');
        H(0, 1, 0.98); H(-4.8, 1, 1.05); H(4.8, 1, 0.98);
        trailLane = 1; span = 4.8; vertical = true;
        break;
      }
      case 'jumpFork': {
        const sh = shuffle([0, 1, 2]);
        O(0, sh[0], 'low'); O(0, sh[1], 'low'); O(0, sh[2], 'full');
        const arcLane = sh[0] === 1 || sh[1] === 1 ? 1 : sh[0];
        arc(0, arcLane, 2.6, 1.34, 6.2);
        trailLane = arcLane; span = 6.2; vertical = true;
        break;
      }
      case 'slideFork': {
        const sh = shuffle([0, 1, 2]);
        O(0, sh[0], 'high'); O(0, sh[1], 'high'); O(0, sh[2], 'full');
        const sl = sh[0];
        H(0, sl, 0.98); H(-4.5, sl, 1.06); H(4.5, sl, 0.98);
        trailLane = sl; span = 4.5; vertical = true;
        break;
      }
      case 'fullPlusLow': {
        const sh = shuffle([0, 1, 2]);
        O(0, sh[0], 'full'); O(0, sh[1], 'low');
        arc(0, sh[1], 2.58, 1.34, 6.0);
        trailLane = sh[2]; span = 6.0;
        break;
      }
      case 'fullPlusHigh': {
        const sh = shuffle([0, 1, 2]);
        O(0, sh[0], 'full'); O(0, sh[1], 'high');
        H(0, sh[1], 0.98); H(-4.2, sh[1], 1.06);
        trailLane = sh[2]; span = 0;
        break;
      }
      case 'stagger': {
        const sh = shuffle([0, 1, 2]);
        O(0, sh[0], 'full'); O(14.5, sh[1], 'full');
        H(4, sh[2], 1.32); H(9, sh[2], 1.32);
        trailLane = sh[2]; span = 14.5;
        break;
      }
      case 'zigzag': {
        const seq = shuffle([0, 1, 2]);
        for (let i = 0; i < 3; i++) {
          const dz = i * 12;
          H(dz - 3.4, seq[i], 1.32);
          H(dz, seq[i], 1.36, i === 1 ? 'special' : undefined);
          H(dz + 3.4, seq[i], 1.32);
        }
        trailLane = seq[2]; span = 24 + 3.4;
        break;
      }
      case 'combo':
      case 'gauntlet': {
        const spacing = name === 'combo' ? 15.4 : 13.8;
        const base = shuffle(['double', 'fullPlusLow', 'fullPlusHigh']);
        let rows;
        if (name === 'combo') rows = base.slice(0, 3);
        else {
          rows = base.concat([pickOne(base)]);
          // avoid immediate repeats
          for (let i = 1; i < rows.length; i++) if (rows[i] === rows[i - 1]) {
            const alt = pickOne(['double', 'fullPlusLow', 'fullPlusHigh'].filter((k) => k !== rows[i - 1]));
            rows[i] = alt;
          }
        }
        let off = 0, lastSub = null;
        for (const rn of rows) {
          const sub = generatePattern(rn, d);
          for (const o of sub.obs) obs.push({ dz: o.dz + off, lane: o.lane, kind: o.kind });
          for (const h of sub.hearts) hearts.push({ dz: h.dz + off, lane: h.lane, y: h.y, force: h.force });
          off += spacing;
          lastSub = sub;
        }
        let maxDz = 0;
        for (const o of obs) maxDz = Math.max(maxDz, o.dz);
        for (const h of hearts) maxDz = Math.max(maxDz, h.dz);
        span = maxDz; trailLane = lastSub ? lastSub.trailLane : rndLane(); vertical = false;
        break;
      }
      default: {
        const l = rndLane(); O(0, l, 'full'); trailLane = pickOne(otherLanes(l));
      }
    }
    return { name, obs, hearts, span, vertical, trailLane };
  }

  function pickPatternName(d, last, lastVertical) {
    const w = [
      ['single', 0.9], ['double', 1.75 + d * 1.2], ['slalom', 1.1 + d * 1.4],
      ['jumpGate', 1.35], ['slideGate', 1.35],
      ['jumpFork', 0.95 + d * 1.3], ['slideFork', 0.95 + d * 1.3],
      ['fullPlusLow', 1.15], ['fullPlusHigh', 1.15],
      ['stagger', 0.9 + d * 1.2], ['zigzag', 0.72],
    ];
    if (d > 0.28) w.push(['combo', 1.0 + d * 1.75]);
    if (d > 0.6) w.push(['gauntlet', 0.65 + d * 1.9]);
    let total = 0;
    const list = [];
    for (const [n, base] of w) {
      if (n === last) continue;
      let wt = base;
      if (lastVertical && (n === 'jumpGate' || n === 'slideGate')) wt *= 0.55;
      if (total === 0) { /* keep */ }
      total += wt;
      list.push([n, wt]);
    }
    let r = Math.random() * total;
    for (const [n, wt] of list) { r -= wt; if (r <= 0) return n; }
    return list[0][0];
  }

  function difficulty(dist) { return clamp((dist - 60) / 1400, 0, 1); }

  function rollHeartKind(s, force) {
    if (force === 'gold') return 'gold';
    if (force === 'special') return 'special';
    s.heartPity++;
    if (s.heartPity >= 21 || Math.random() < 0.05) { s.heartPity = 0; return 'gold'; }
    if (Math.random() < 0.06) return 'special';
    return 'red';
  }

  function choosePowerType(s) {
    const opts = [
      ['golden', 1.0], ['pulse', 1.15], ['regen', s.lives < s.maxLives ? 1.7 : 0.8], ['scanner', 1.0],
    ];
    let total = 0;
    const list = opts.map(([n, base]) => {
      const wt = n === s.lastPower ? base * 0.22 : base;
      total += wt; return [n, wt];
    });
    let r = Math.random() * total;
    for (const [n, wt] of list) { r -= wt; if (r <= 0) return n; }
    return 'golden';
  }

  function spawnNextPattern() {
    const s = session;
    if (!s) return;
    const d = difficulty(s.distance), spd = s.speed;
    let name;
    if (s.patternIndex === 0) name = 'single';
    else if (s.patternIndex === 1) name = 'jumpGate';
    else if (s.patternIndex === 2) name = 'slideGate';
    else name = pickPatternName(d, s.lastPattern, s.lastWasVertical);

    const d0 = s.nextPatternAt;

    // Gap power-up just before the pattern
    if (d0 >= s.nextPowerAt) {
      const type = choosePowerType(s);
      s.lastPower = type;
      s.nextPowerAt = d0 + 185 + Math.random() * 85;
      const z = -(d0 - 10.5 - s.distance);
      if (z < 3) world.spawnPowerup(LANES[rndLane()], z, type);
    }

    const pat = generatePattern(name, d);
    for (const o of pat.obs) {
      const z = -(d0 + o.dz - s.distance);
      if (z > 3) continue;
      world.spawnObstacle(LANES[o.lane], z, o.kind);
    }
    for (const h of pat.hearts) {
      const z = -(d0 + h.dz - s.distance);
      if (z > 3) continue;
      world.spawnHeart(LANES[h.lane], h.y, z, rollHeartKind(s, h.force));
    }

    let gap = clamp(spd * 0.62 + (4.5 + Math.random() * 5.0) - d * 2.0, 17, 37);
    if (pat.vertical) gap = Math.max(gap, spd * 0.86 + 6.5);
    const nextAt = d0 + pat.span + gap;

    // Heart trail in the safe lane across the gap
    const lane = pat.trailLane != null ? pat.trailLane : rndLane();
    const first = 4.2, lastAllowed = gap - 5.4;
    const count = clamp(Math.floor((lastAllowed - first) / 5.2) + 1, 0, 3);
    for (let k = 0; k < count; k++) {
      const z = -(d0 + pat.span + first + k * 5.2 - s.distance);
      if (z > 3) continue;
      world.spawnHeart(LANES[lane], 1.32, z, rollHeartKind(s));
    }

    s.nextPatternAt = nextAt;
    s.lastPattern = name;
    s.lastWasVertical = !!pat.vertical;
    s.patternIndex++;
  }

  function scheduleSpawns() {
    const s = session;
    if (!s) return;
    // Zone gate ring ~80 m before each boundary
    while (s.nextGate - s.distance <= 82) {
      const z = -(s.nextGate - s.distance);
      if (z < 3) world.spawnGate(z, Math.floor(s.nextGate / ZONE_LEN) % AURA.THEMES.length);
      s.nextGate += ZONE_LEN;
    }
    // Patterns within visibility range
    let guard = 0;
    while (s.nextPatternAt - s.distance <= 106 && guard < 4) { spawnNextPattern(); guard++; }
  }

  // ─────────────────────────────────────────────────────────────
  //  Power-ups & collection
  // ─────────────────────────────────────────────────────────────
  function enterZone(zone) {
    const s = session;
    s.zone = zone;
    world.setZone(zone);
    app.dataset.zone = String(zone);
    const th = AURA.THEMES[zone];
    setText(els.hudZone, th.name);
    showBanner(zone);
    world.fxBurst('zone', 0, 3.0, 0.5, { count: 34, carry: 0.25, ringX: 0, ringY: 3.0, ringZ: 0.5, ringColor: th.accent2, followRings: false });
    world.flash(0.28);
    world.kick(0.2);
    if (audio) audio.sfx('zone');
  }

  function collectHeart(e) {
    const s = session;
    if (!s) return;
    const kind = e.kind;
    e.hitDone = true;
    e.dead = true; e.alive = false;
    world.removeEntity(e);
    const base = kind === 'gold' ? 50 : kind === 'special' ? 25 : 10;
    const addHearts = kind === 'gold' ? 5 : kind === 'special' ? 2 : 1;
    s.combo++;
    s.comboTimer = 2.6;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    const mult = 1 + Math.min(4, Math.floor((s.combo - 1) / 4)) * 0.25;
    const pts = Math.round(base * mult * (s.power.pulse > 0 ? 2 : 1));
    s.scoreF += pts;
    s.hearts += addHearts;
    if (kind === 'gold') s.goldCount++;
    if (kind === 'special') s.coreCount++;

    let push = kind === 'gold' ? 0.075 : kind === 'special' ? 0.045 : 0.014;
    let milestone = false;
    if (s.combo % 4 === 0) {
      milestone = true;
      push += 0.06;
      world.fxBurst('shield', s.x, 1.15, 0.15, { count: 12, ringColor: '#9af3ff', ringX: s.x, ringY: 1.1, followRings: true });
    }
    s.chase = Math.max(0.035, s.chase - push);

    const gy = e.group ? e.group.position.y : e.y;
    world.fxBurst(kind === 'red' ? 'heart' : kind, e.x, gy, 0.15, { followRings: false });
    if (audio) audio.sfx(kind === 'gold' ? 'heartGold' : kind === 'special' ? 'heartCore' : 'heart', { combo: s.combo });
    if (kind === 'gold') { cssFlash('flash-gold'); world.flash(0.26); world.kick(0.16); }
    else if (kind === 'special') { world.flash(0.2); world.kick(0.1); }
    if (milestone) floatPopup('COMBO ×' + s.combo, s.x, gy + 1.0, 0.1, 'cyan', 'PUSHED BACK');
    floatPopup('+' + pts, e.x, gy + 0.48, 0.1, kind === 'gold' ? 'gold' : kind === 'special' ? 'core' : '', kind === 'gold' ? 'GOLDEN' : kind === 'special' ? 'AURA CORE' : '');
    if (navigator.vibrate && kind !== 'red') { try { navigator.vibrate(12); } catch (err) { /* ignore */ } }
  }

  function grantPower(type) {
    const s = session;
    if (!s) return;
    const col = POWER_RING[type] || '#ffffff';
    if (type === 'golden') {
      s.power.golden = MAX_POWER.golden;
      world.fxBurst('power', s.x, 1.45, 0.15, { ringColor: col, ringX: s.x, ringY: 1.2, followRings: true });
      cssFlash('flash-gold'); world.flash(0.36); world.kick(0.2);
      if (audio) audio.sfx('powerGolden');
      floatPopup('GOLDEN HEART', s.x, 2.15, 0.1, 'gold', 'AEGIS 7s');
      toast('GOLDEN HEART · AEGIS PROTOCOL — INVINCIBLE');
      if (navigator.vibrate) { try { navigator.vibrate(28); } catch (err) { /* ignore */ } }
    } else if (type === 'pulse') {
      s.power.pulse = MAX_POWER.pulse;
      world.fxBurst('boost', s.x, 1.3, 0.15, { ringColor: col, ringX: s.x, ringY: 1.15, followRings: true });
      cssFlash('flash-boost'); world.flash(0.5); world.kick(0.32);
      if (audio) audio.sfx('powerPulse');
      floatPopup('ELECTRICAL PULSE', s.x, 2.15, 0.1, 'cyan', '×2 OVERDRIVE');
      toast('ELECTRICAL PULSE · ACTION-POTENTIAL OVERDRIVE — ×2 SCORE');
      if (navigator.vibrate) { try { navigator.vibrate(30); } catch (err) { /* ignore */ } }
    } else if (type === 'regen') {
      const healed = s.lives < s.maxLives;
      if (healed) { s.lives++; renderPips(-1); }
      s.shield = MAX_POWER.shield;
      s.chase = Math.max(0.04, s.chase - 0.3);
      world.fxBurst('heal', s.x, 1.2, 0.15, { followRings: true, ringX: s.x, ringY: 1.1 });
      cssFlash('flash-regen'); world.flash(0.32); world.kick(0.18);
      if (audio) { audio.sfx('powerRegen'); if (healed) audio.sfx('heal'); }
      floatPopup(healed ? '+1 VITALITY' : 'SHIELD', s.x, 2.15, 0.1, 'cyan', 'REGENERATION');
      toast('REGENERATION · ' + (healed ? 'VITALITY RESTORED + ' : '') + 'SHIELD 4s · PURSUIT PUSHED BACK');
      if (navigator.vibrate) { try { navigator.vibrate(24); } catch (err) { /* ignore */ } }
    } else {
      s.power.scanner = MAX_POWER.scanner;
      world.setScan(true);
      world.fxBurst('power', s.x, 1.45, 0.15, { ringColor: col, ringX: s.x, ringY: 1.2, followRings: true });
      cssFlash('flash-scan'); world.flash(0.3);
      if (audio) audio.sfx('powerScanner');
      floatPopup('DEEPMYO SCAN', s.x, 2.15, 0.1, 'cyan', '3D MAPPING 9s');
      toast('DEEPMYO SCANNER · 3D OBSTACLE MAPPING ONLINE');
    }
  }

  // ─────────────────────────────────────────────────────────────
  //  Damage, catch & game over
  // ─────────────────────────────────────────────────────────────
  function applyHit() {
    const s = session;
    if (!s) return;
    s.lives = Math.max(0, s.lives - 1);
    s.combo = 0; s.comboTimer = 0;
    s.invuln = 1.9;
    s.chase = Math.min(1, s.chase + 0.38);
    renderPips(s.lives);
    world.fxBurst('hit', s.x, 1.25, 0.15, { followRings: true, ringX: s.x, ringY: 1.15 });
    world.kick(0.92); world.flash(0.46);
    cssFlash('flash-hurt');
    if (audio) audio.sfx('hit');
    floatPopup('−1 VITALITY', s.x, 1.95, 0.1, 'bad');
    if (navigator.vibrate) { try { navigator.vibrate(55); } catch (err) { /* ignore */ } }
    if (s.lives <= 0) triggerCatch('vitality');
    else if (s.chase >= 1) triggerCatch('pursuit');
  }

  function triggerCatch(reason) {
    const s = session;
    if (!s || state !== 'playing') return;
    s.deathReason = reason;
    s.catch = { t: 0, nextPulse: 0 };
    s.sliding = false; s.slideTimer = 0; s.vy = 0; s.y = 0; s.grounded = true; s.fastFall = false;
    s.power.golden = 0; s.power.pulse = 0; s.power.scanner = 0; s.shield = 0;
    world.setScan(false);
    clearChips(true);
    els.combo.classList.remove('show', 'bump');
    els.toast.classList.remove('show');
    clearTimeout(toastTimer);
    app.classList.remove('boosting', 'golden', 'scan-active');
    world.kick(1.35); world.flash(0.9);
    cssFlash('flash-catch');
    if (audio) { audio.setMode('caught'); audio.sfx('roar'); audio.sfx('gameOver'); }
    if (navigator.vibrate) { try { navigator.vibrate([60, 35, 130]); } catch (err) { /* ignore */ } }
    setState('caught');
  }

  function updateCaught(dt) {
    const s = session;
    if (!s) { goMenu(); return; }
    const c = s.catch;
    c.t += dt;
    c.nextPulse -= dt;
    const delta = s.speed * dt * 0.12;
    if (c.nextPulse <= 0) {
      c.nextPulse = 0.15;
      const col = c.t % 0.3 < 0.15 ? '#ff8fd0' : '#b997ff';
      world.ring(s.x, 1.45, 0.1, new T.Color(col), { start: 0.7, end: 4.4, duration: 0.55, opacity: 0.72, carry: 0, spin: 1.8 });
      world.fxBurst('core', s.x, 1.6, 0.1, { count: 7, noRings: true, carry: 0, power: 0.7 });
    }
    world.update(dt, gameClock, {
      mode: 'caught', delta, speed: 0, chase: 1, boost: false, scan: false,
      player: { x: s.x, laneVel: 0, height: 0, vy: 0, airborne: false, sliding: false, powers: {} },
    });
    if (c.t >= 1.45) showGameOver(s.deathReason);
  }

  function showGameOver(reason) {
    const s = session;
    if (!s || state === 'gameover') return;
    const finalScore = Math.floor(s.scoreF), finalDist = Math.floor(s.distance);
    const prevBest = save.bestScore;
    const newRecord = finalScore > prevBest && finalScore > 0;
    if (finalScore > save.bestScore) save.bestScore = finalScore;
    if (finalDist > save.bestDistance) save.bestDistance = finalDist;
    // Persistent leaderboard: every finished run is inserted; only the top 10 are kept.
    const board = boardInsert({ score: finalScore, distance: finalDist, hearts: s.hearts, suit: save.suit, zone: s.zone });
    lastEntry = board && board.qualified ? board.entry : null;
    save.totalHearts += s.hearts;
    save.games += 1;
    persist();
    setText(els.goReason, reason === 'pursuit'
      ? 'The leukocyte ran your Myo-Runner down and engulfed it in the bloodstream.'
      : 'Your Myo-Vitality ran dry and the leukocyte closed in for the capture.');
    setText(els.goScore, fmt(finalScore));
    setText(els.goHearts, s.hearts);
    els.goDistance.innerHTML = fmt(finalDist) + '<em>m</em>';
    setText(els.goBest, fmt(save.bestScore));
    els.newRecord.classList.toggle('hidden', !newRecord);
    const qualified = !!(board && board.qualified);
    if (els.goRank) {
      els.goRank.classList.toggle('hidden', !qualified);
      if (qualified) {
        setText(els.goRankPos, '#' + board.rank);
        setText(els.goRankNote, board.rank === 1 ? 'TOP OF THE BOARD' : (newRecord ? 'PERSONAL BEST' : 'NEW ENTRY'));
        if (els.goTagInput && document.activeElement !== els.goTagInput) els.goTagInput.value = lastEntry.name;
      }
    }
    if (els.countdown) els.countdown.classList.add('hidden');
    els.gameover.classList.remove('hidden');
    setState('gameover');
    if (audio) audio.setMode('gameover');
    if (newRecord) {
      const tok = ++recordToken;
      setTimeout(() => { if (tok === recordToken && state === 'gameover') { ensureAudio(); if (audio) audio.sfx('record'); } }, 620);
    }
    refreshMenu();
  }

  function updateGameOver(dt) {
    const s = session;
    if (!s) { world.update(dt, gameClock, { mode: 'gameover', delta: 0, speed: 0, player: { x: 0, laneVel: 0, height: 0, vy: 0, airborne: false, sliding: false, powers: {} }, chase: 1 }); return; }
    world.update(dt, gameClock, {
      mode: 'gameover', delta: 0, speed: 0, chase: 1, boost: false, scan: false,
      player: { x: s.x, laneVel: 0, height: 0, vy: 0, airborne: false, sliding: false, powers: {} },
    });
  }

  // ─────────────────────────────────────────────────────────────
  //  Collisions
  // ─────────────────────────────────────────────────────────────
  const crossed = (e, half) => e.prevZ < half && e.z > -half;

  function handleCollisions() {
    const s = session;
    const arr = world.entities;
    for (let i = 0; i < arr.length; i++) {
      const e = arr[i];
      if (e.dead || e.hitDone) continue;
      if (e.type === 'heart') {
        if (crossed(e, 0.95) && Math.abs(s.x - e.x) < 1.25) {
          const py = s.y + (s.sliding ? 0.6 : 1.14);
          if (Math.abs(e.baseY - py) < 1.02) collectHeart(e);
        }
      } else if (e.type === 'power') {
        if (crossed(e, 1.05) && Math.abs(s.x - e.x) < 1.32) {
          const py = s.y + (s.sliding ? 0.6 : 1.14);
          if (Math.abs(e.baseY - py) < 1.58) {
            e.hitDone = true;
            const kind = e.kind;
            e.dead = true; e.alive = false;
            world.removeEntity(e);
            world.fxBurst('power', e.x, 1.5, 0.15, { ringColor: POWER_RING[kind] || '#ffffff' });
            grantPower(kind);
          }
        }
      } else if (e.type === 'obstacle') {
        if (!crossed(e, 0.8)) continue;
        if (Math.abs(s.x - e.x) >= 1.12) continue;
        let collides = false;
        if (e.kind === 'full') collides = true;
        else if (e.kind === 'low') collides = s.y < 1.12;
        else if (e.kind === 'high') collides = !(s.sliding && s.y < 0.3);
        if (!collides) continue;
        e.hitDone = true;
        if (s.power.golden > 0) {
          s.shatterCount++;
          e.dead = true; e.alive = false;
          world.removeEntity(e);
          s.scoreF += 15;
          world.fxBurst('shatter', e.x, e.y || 1.5, 0.15, { ringColor: '#ffd36a' });
          world.kick(0.28); world.flash(0.16);
          if (audio) audio.sfx('shatter');
          floatPopup('+15', e.x, 2.15, 0.1, 'gold', 'SHATTER');
          continue;
        }
        if (s.invuln > 0 || s.grace > 0) continue;
        if (s.shield > 0) {
          s.shield = 0;
          e.dead = true; e.alive = false;
          world.removeEntity(e);
          world.fxBurst('shield', s.x, 1.2, 0.15, { followRings: true, ringX: s.x, ringY: 1.1 });
          cssFlash('flash-regen'); world.kick(0.5);
          if (audio) audio.sfx('shieldBlock');
          floatPopup('SHIELD BLOCK', s.x, 2.1, 0.1, 'cyan');
          continue;
        }
        applyHit();
        if (state !== 'playing') break;
      }
    }
  }

  // ─────────────────────────────────────────────────────────────
  //  Playing update
  // ─────────────────────────────────────────────────────────────
  function buildView(mode, delta, extra) {
    const s = session;
    const v = {
      mode, delta, speed: s ? s.speed : 14, chase: s ? s.chase : 0.16,
      boost: !!(s && s.power.pulse > 0), scan: !!(s && s.power.scanner > 0),
      player: s ? {
        x: s.x, laneVel: s.laneVel, height: s.y, vy: s.vy, airborne: !s.grounded, sliding: s.sliding,
        powers: { golden: s.power.golden, shield: s.shield },
      } : { x: 0, laneVel: 0, height: 0, vy: 0, airborne: false, sliding: false, powers: {} },
    };
    if (extra) Object.assign(v, extra);
    return v;
  }

  function land(impact) {
    const s = session;
    s.y = 0; s.vy = 0; s.grounded = true; s.fastFall = false;
    if (impact > 7.5) world.kick(clamp((impact - 6.5) * 0.016, 0, 0.15));
    if (s.jumpBuf > 0 && s.slideBuf <= 0) {
      s.jumpBuf = 0; s.sliding = false; s.slideTimer = 0;
      s.vy = JUMP_V; s.grounded = false;
      if (audio) audio.sfx('jump');
    } else if (s.slideBuf > 0) {
      s.slideBuf = 0;
      startSlide();
    }
  }

  function updatePlaying(dt) {
    const s = session;
    if (!s) return;
    s.runTime += dt;

    if (s.goHide > 0) {
      s.goHide -= dt;
      if (s.goHide <= 0) els.countdown.classList.add('hidden');
    }
    if (s.hintTimer > 0) {
      s.hintTimer -= dt;
      if (s.hintTimer <= 0) els.hint.classList.add('fade');
    }

    // Combo timer
    if (s.comboTimer > 0) {
      s.comboTimer -= dt;
      if (s.comboTimer <= 0) { s.comboTimer = 0; s.combo = 0; }
    }
    // Invulnerability / shield / powers
    if (s.invuln > 0) s.invuln = Math.max(0, s.invuln - dt);
    if (s.grace > 0) s.grace = Math.max(0, s.grace - dt);
    let ended = false;
    if (s.power.golden > 0) { s.power.golden = Math.max(0, s.power.golden - dt); if (s.power.golden === 0) ended = true; }
    if (s.power.pulse > 0) { s.power.pulse = Math.max(0, s.power.pulse - dt); if (s.power.pulse === 0) ended = true; }
    if (s.power.scanner > 0) {
      s.power.scanner = Math.max(0, s.power.scanner - dt);
      if (s.power.scanner === 0) { ended = true; world.setScan(false); }
    }
    if (s.shield > 0) { s.shield = Math.max(0, s.shield - dt); if (s.shield === 0) ended = true; }
    if (ended && audio) audio.sfx('powerEnd');

    // Speed, distance & continuous score
    const base = BASE_SPEED + 17 * (1 - Math.exp(-Math.max(0, s.distance - 40) / 700));
    const pulsing = s.power.pulse > 0;
    s.speed = base * (pulsing ? 1.48 : 1);
    const delta = s.speed * dt;
    s.distance += delta;
    s.scoreF += delta * (pulsing ? 2 : 1);

    // Leukocyte pursuit passively relaxes when clean
    const decay = s.chase > 0.25 ? 0.026 : 0.016;
    s.chase = Math.max(0.035, s.chase - decay * dt);

    // Sector crossing
    const zone = Math.floor(s.distance / ZONE_LEN) % AURA.THEMES.length;
    if (zone !== s.zone) {
      enterZone(zone);
      // Banner + zone burst are emitted at the crossing; continue cleanly.
    }

    // Lane movement (critically damped, fast response)
    s.jumpBuf = Math.max(0, s.jumpBuf - dt);
    s.slideBuf = Math.max(0, s.slideBuf - dt);
    const tx = LANES[s.lane];
    const k = 1 - Math.exp(-17 * dt);
    const ox = s.x;
    s.x += (tx - s.x) * k;
    s.laneVel = clamp((s.x - ox) / Math.max(dt, 1e-4), -45, 45);

    // Vertical physics
    if (!s.grounded) {
      s.vy -= GRAVITY * (s.fastFall ? 1.35 : 1) * dt;
      s.y += s.vy * dt;
      if (s.y <= 0) land(-s.vy);
    }
    if (s.sliding && s.grounded) {
      s.slideTimer -= dt;
      if (s.slideTimer <= 0) { s.sliding = false; s.slideTimer = 0; }
    }

    // Scroll the world & animate everything
    world.update(dt, gameClock, buildView('playing', delta));
    if (state !== 'playing') return;

    handleCollisions();
    if (state !== 'playing') { updateHud(); return; }

    scheduleSpawns();
    updateHud();
    if (audio) audio.setChase(s.chase);
  }

  function skipCountdown() {
    if (state !== 'countdown' || !session) return;
    session.countdown.t = 3 * COUNT_STEP;
  }

  function updateCountdown(dt) {
    const s = session;
    if (!s) return;
    const cd = s.countdown;
    cd.t += dt;
    const step = Math.floor(cd.t / COUNT_STEP);
    if (step !== cd.step) {
      cd.step = step;
      if (step < 3) {
        const num = 3 - step;
        els.countdownNumber.textContent = String(num);
        els.countdownNumber.classList.remove('go');
        els.countdownNumber.style.animation = 'none';
        void els.countdownNumber.offsetWidth;
        els.countdownNumber.style.animation = '';
        els.countdownFill.style.width = (num / 3 * 100) + '%';
        if (audio) audio.sfx('count');
      } else if (step === 3) {
        els.countdownNumber.textContent = 'GO!';
        els.countdownNumber.classList.add('go');
        els.countdownNumber.style.animation = 'none';
        void els.countdownNumber.offsetWidth;
        els.countdownNumber.style.animation = '';
        els.countdownFill.style.width = '100%';
        if (audio) audio.sfx('go');
        s.grace = 0.45;
        s.goHide = 0.62;
        s.hintTimer = 6.5;
        setState('playing');
        if (audio) { audio.setMode('run'); audio.setChase(s.chase); }
        lastFrame = performance.now();
        // world update for this frame with the race now live (delta 0 so movement begins next frame)
        scheduleSpawns();
        updateHud();
        return;
      }
    }
    world.update(dt, gameClock, {
      mode: 'countdown', delta: 0, speed: BASE_SPEED, chase: 0.12, boost: false, scan: false,
      player: { x: 0, laneVel: 0, height: 0, vy: 0, airborne: false, sliding: false, powers: {} },
    });
  }

  // ─────────────────────────────────────────────────────────────
  //  Menu / paused updates
  // ─────────────────────────────────────────────────────────────
  function updateMenu(dt) {
    world.update(dt, gameClock, {
      mode: 'menu', delta: 6.5 * dt, speed: 14, chase: 0.16, boost: false, scan: false,
      player: { x: 0, laneVel: 0, height: 0, vy: 0, airborne: false, sliding: false, powers: {} },
    });
  }

  function updatePaused() {
    if (!session) { updateMenu(0); return; }
    world.update(0, gameClock, buildView('paused', 0));
  }

  // ─────────────────────────────────────────────────────────────
  //  Main loop
  // ─────────────────────────────────────────────────────────────
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (!(dt > 0)) dt = 0;
    if (world) world.noteFrame(dt);
    if (dt > 0.05) dt = 0.05;
    gameClock += dt;
    if (!world) return;
    switch (state) {
      case 'menu': updateMenu(dt); break;
      case 'countdown': updateCountdown(dt); break;
      case 'playing': updatePlaying(dt); break;
      case 'paused': updatePaused(); break;
      case 'caught': updateCaught(dt); break;
      case 'gameover': updateGameOver(dt); break;
      default: break;
    }
  }

  // ─────────────────────────────────────────────────────────────
  //  Modals
  // ─────────────────────────────────────────────────────────────
  function openModal(id) {
    if (state !== 'menu' && state !== 'gameover') return;
    const m = $(id);
    if (!m) return;
    if (modalOpen) { const prev = $(modalOpen); if (prev) prev.classList.add('hidden'); }
    lastFocus = document.activeElement;
    m.classList.remove('hidden');
    modalOpen = id;
    if (id === 'leaderboard') renderLeaderboard();
    if (audio) { ensureAudio(); audio.sfx('ui'); }
    const closeBtn = m.querySelector('.panel-close') || m.querySelector('[data-close]');
    if (closeBtn) setTimeout(() => { try { closeBtn.focus({ preventScroll: true }); } catch (err) { closeBtn.focus(); } }, 60);
  }
  function closeModal(id, silent) {
    const which = id || modalOpen;
    if (!which) return;
    const m = $(which);
    if (m) m.classList.add('hidden');
    modalOpen = null;
    if (!silent && audio) audio.sfx('uiBack');
    if (lastFocus && lastFocus.focus && document.body.contains(lastFocus)) {
      try { lastFocus.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
    lastFocus = null;
  }

  // ─────────────────────────────────────────────────────────────
  //  Event wiring
  // ─────────────────────────────────────────────────────────────
  function selectSuit(index) {
    index = clamp(index | 0, 0, 2);
    if (save.suit === index) return;
    save.suit = index;
    persist();
    world.playerRig.setSkin(index);
    refreshMenu();
    if (audio) { ensureAudio(); audio.sfx('select'); }
  }

  function onKeyDown(e) {
    const code = e.code;
    const tgt = e.target;
    const isField = tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA');
    if (isField) {
      if (code === 'Escape' && modalOpen) { e.preventDefault(); closeModal(); }
      return;
    }
    if (modalOpen) {
      if (code === 'Escape') { e.preventDefault(); closeModal(); }
      return;
    }
    if (state === 'menu') {
      if (code === 'KeyM') { e.preventDefault(); toggleMute(); return; }
      if ((code === 'Enter' || code === 'NumpadEnter') && !(tgt && tgt.tagName === 'BUTTON')) {
        e.preventDefault(); ensureAudio(); if (audio) audio.sfx('ui'); startRun();
      }
      return;
    }
    if (state === 'gameover') {
      if (code === 'Enter' || code === 'NumpadEnter') { e.preventDefault(); ensureAudio(); if (audio) audio.sfx('ui'); startRun(); }
      else if (code === 'Escape') { e.preventDefault(); goMenu(); }
      else if (code === 'KeyM') { e.preventDefault(); toggleMute(); }
      return;
    }
    if (state === 'countdown') {
      if (code === 'Space' || code === 'Enter' || code === 'NumpadEnter') { e.preventDefault(); skipCountdown(); }
      else if (code === 'KeyM') { e.preventDefault(); toggleMute(); }
      else if (code === 'Escape') { e.preventDefault(); goMenu(); }
      return;
    }
    if (state === 'paused') {
      if (code === 'Escape' || code === 'KeyP' || code === 'Enter' || code === 'NumpadEnter') { e.preventDefault(); resumeGame(); }
      else if (code === 'KeyM') { e.preventDefault(); toggleMute(); }
      return;
    }
    if (state === 'playing') {
      const gameKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyA', 'KeyD', 'KeyW', 'KeyS'];
      if (gameKeys.includes(code)) e.preventDefault();
      if (e.repeat) return;
      switch (code) {
        case 'ArrowLeft': case 'KeyA': moveLane(-1); break;
        case 'ArrowRight': case 'KeyD': moveLane(1); break;
        case 'ArrowUp': case 'KeyW': case 'Space': doJump(); break;
        case 'ArrowDown': case 'KeyS': doSlide(); break;
        case 'Escape': case 'KeyP': pauseGame(); break;
        case 'KeyM': toggleMute(); break;
        default: break;
      }
    }
  }

  function bindEvents() {
    // audio start on first gesture
    window.addEventListener('pointerdown', ensureAudio, { passive: true });
    window.addEventListener('keydown', ensureAudio, { passive: true });
    window.addEventListener('keydown', onKeyDown, { passive: false });

    // Main buttons
    $('btn-play').addEventListener('click', () => { ensureAudio(); if (audio) audio.sfx('ui'); startRun(); });
    $('btn-howto').addEventListener('click', () => openModal('howto'));
    $('btn-science').addEventListener('click', () => openModal('science'));
    $('btn-leaderboard').addEventListener('click', () => openModal('leaderboard'));
    $('btn-go-leaderboard').addEventListener('click', () => openModal('leaderboard'));
    $('btn-pause').addEventListener('click', () => pauseGame());
    $('btn-mute-hud').addEventListener('click', toggleMute);
    $('btn-resume').addEventListener('click', resumeGame);
    $('btn-pause-restart').addEventListener('click', () => { ensureAudio(); if (audio) audio.sfx('ui'); startRun(); });
    $('btn-pause-menu').addEventListener('click', () => { if (audio) audio.sfx('uiBack'); goMenu(); });
    $('btn-restart').addEventListener('click', () => { ensureAudio(); if (audio) audio.sfx('ui'); startRun(); });
    $('btn-menu').addEventListener('click', () => { if (audio) audio.sfx('uiBack'); goMenu(); });

    // Close buttons for modals
    document.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', (e) => { e.preventDefault(); closeModal(el.dataset.close); });
    });

    // Runner tag inputs (game over rank row + leaderboard panel)
    bindTagInput(els.goTagInput);
    bindTagInput(els.lbTagInput);

    // Mute & volume (possibly multiple instances)
    document.querySelectorAll('.js-mute').forEach((btn) => {
      if (btn.id === 'btn-mute-hud') return; // already bound
      btn.addEventListener('click', toggleMute);
    });
    document.querySelectorAll('.js-volume').forEach((inp) => {
      inp.addEventListener('input', () => {
        ensureAudio();
        save.volume = clamp(Number(inp.value) || 0, 0, 100);
        if (save.muted && save.volume > 0) { save.muted = false; if (audio) audio.setMuted(false); }
        if (audio) audio.setVolume(save.volume / 100);
        syncAudioUI();
        persist();
      });
      inp.addEventListener('change', () => { if (audio) audio.sfx('ui'); });
    });

    // Suit picker (event delegation to stay robust)
    document.querySelectorAll('.suit-btn').forEach((btn) => {
      btn.addEventListener('click', () => selectSuit(Number(btn.dataset.suit)));
      btn.addEventListener('mouseenter', () => { /* reserved for sound preview */ });
    });

    // Swipe input on the canvas:
    //  • native Touch Events drive fingers (reliable on every mobile browser, incl. older iOS)
    //  • Pointer Events drive mouse / pen only (touch pointers are ignored to avoid double-firing)
    canvas.addEventListener('pointerdown', (e) => {
      if (state !== 'playing' || e.pointerType === 'touch') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      swipe = { kind: 'pointer', id: e.pointerId, x: e.clientX, y: e.clientY, fired: false };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!swipe || swipe.kind !== 'pointer' || e.pointerId !== swipe.id || state !== 'playing') return;
      handleSwipe(e.clientX - swipe.x, e.clientY - swipe.y);
    });
    const endPointer = (e) => {
      if (!swipe || swipe.kind !== 'pointer' || e.pointerId !== swipe.id) return;
      if (e.type === 'pointerup' && state === 'playing') handleSwipe(e.clientX - swipe.x, e.clientY - swipe.y);
      swipe = null;
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    canvas.addEventListener('touchstart', (e) => {
      if (state !== 'playing') return;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      if (swipe && swipe.kind === 'touch') return; // already tracking the first finger
      swipe = { kind: 'touch', id: t.identifier, x: t.clientX, y: t.clientY, fired: false };
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      if (!swipe || swipe.kind !== 'touch') return;
      if (e.cancelable) e.preventDefault(); // block page scroll / pull-to-refresh / URL-bar gestures mid-run
      if (state !== 'playing') return;
      const t = findTouch(e.touches, swipe.id) || findTouch(e.changedTouches, swipe.id);
      if (!t) return;
      handleSwipe(t.clientX - swipe.x, t.clientY - swipe.y);
    }, { passive: false });
    const endTouch = (e) => {
      if (!swipe || swipe.kind !== 'touch') return;
      const t = findTouch(e.changedTouches, swipe.id);
      if (!t && findTouch(e.touches, swipe.id)) return; // some other finger lifted — keep tracking ours
      if (t && e.type === 'touchend' && state === 'playing') handleSwipe(t.clientX - swipe.x, t.clientY - swipe.y);
      swipe = null;
    };
    canvas.addEventListener('touchend', endTouch, { passive: true });
    canvas.addEventListener('touchcancel', endTouch, { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // pause when the tab loses focus
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && state === 'playing') pauseGame(true);
    });

    // Resize
    const doResize = () => { if (world) world.resize(); };
    window.addEventListener('resize', doResize);
    window.addEventListener('orientationchange', () => setTimeout(doResize, 120));

    // Safety: pause if a touch starts on the game canvas while modal open etc. handled by state checks
  }

  // ─────────────────────────────────────────────────────────────
  //  Debug / test hooks
  // ─────────────────────────────────────────────────────────────
  function debugForceObstacle(kind, lane, z) {
    if (!session || !world) return null;
    return world.spawnObstacle(LANES[lane == null ? 1 : lane], z == null ? -9 : z, kind || 'full');
  }
  function debugForceHeart(kind, lane, z, y) {
    if (!session || !world) return null;
    return world.spawnHeart(LANES[lane == null ? 1 : lane], y == null ? 1.32 : y, z == null ? -6 : z, kind || 'red');
  }
  function debugForcePower(type, lane, z) {
    if (!session || !world) return null;
    return world.spawnPowerup(LANES[lane == null ? 1 : lane], z == null ? -8 : z, type || 'golden');
  }
  function debugSetZone(z) {
    if (!session || !world) return;
    world.setZone(z, false);
    session.zone = z;
    app.dataset.zone = String(z);
    setText(els.hudZone, AURA.THEMES[z].name);
    showBanner(z);
  }
  // Fast-forward the simulation without rendering (used by automated tests on slow/headless GPUs).
  function debugAdvance(seconds, step) {
    if (!world) return state;
    const h = clamp(step || 1 / 60, 1 / 240, 0.05);
    const n = Math.max(1, Math.min(12000, Math.ceil((seconds || 0.1) / h)));
    const prev = world.suspendRender;
    world.suspendRender = true;
    for (let i = 0; i < n; i++) {
      gameClock += h;
      if (state === 'playing') updatePlaying(h);
      else if (state === 'countdown') updateCountdown(h);
      else if (state === 'caught') updateCaught(h);
      else if (state === 'gameover') updateGameOver(h);
      else if (state === 'menu') updateMenu(h);
      else break;
    }
    world.suspendRender = prev;
    lastFrame = performance.now();
    return state;
  }

  // ─────────────────────────────────────────────────────────────
  //  Boot
  // ─────────────────────────────────────────────────────────────
  function cacheEls() {
    app = $('app');
    canvas = $('game-canvas');
    els = {
      menu: $('menu'), score: $('hud-score'), hearts: $('hud-hearts'), dist: $('hud-distance'), best: $('hud-best'),
      hudZone: $('hud-zone'), hint: $('hud-hint'), pips: $('vitality-pips'), chaseStatus: $('chase-status'),
      chaseFill: $('chase-fill'), chaseMarker: $('chase-marker'), powerStack: $('powerup-stack'),
      combo: $('combo-chip'), comboB: document.querySelector('#combo-chip b'),
      vitals: document.querySelector('.vitals'),
      banner: $('zone-banner'), bannerName: $('zone-banner-name'), bannerDesc: $('zone-banner-desc'),
      fx: $('fx-layer'), flash: $('flash'), toast: $('toast'), countdown: $('countdown'),
      countdownNumber: $('countdown-number'), countdownFill: $('countdown-fill'), countdownTip: $('countdown-tip'),
      pause: $('pause'), gameover: $('gameover'), goReason: $('gameover-reason'), goScore: $('gameover-score'),
      goHearts: $('gameover-hearts'), goDistance: $('gameover-distance'), goBest: $('gameover-best'),
      newRecord: $('new-record'), webglError: $('webgl-error'),
      menuBest: $('menu-best'), menuBestDist: $('menu-best-distance'), menuHearts: $('menu-total-hearts'),
      goRank: $('go-rank'), goRankPos: $('go-rank-pos'), goRankNote: $('go-rank-note'), goTagInput: $('go-tag-input'),
      lbList: $('lb-list'), lbEmpty: $('lb-empty'), lbRuns: $('lb-runs'), lbBest: $('lb-best'), lbBestDist: $('lb-best-dist'), lbTagInput: $('lb-tag-input'),
    };
  }

  function showWebglError(err) {
    console.error('[AURA RUN] WebGL initialisation failed:', err);
    if (els.menu) els.menu.style.display = 'none';
    if (els.webglError) els.webglError.classList.remove('hidden');
    if (els.hud) els.hud.style.display = 'none';
  }

  function boot() {
    cacheEls();
    loadSave();
    if (saveMigrated) persist();
    audio = new AURA.AudioEngine();
    audio.volume = save.volume / 100;
    audio.muted = save.muted;
    audio.setMode('menu');
    syncAudioUI();
    refreshMenu();
    if (!window.THREE) { showWebglError(new Error('Three.js failed to load')); return; }
    try {
      world = new AURA.World(canvas);
    } catch (err) {
      world = null;
      showWebglError(err);
      return;
    }
    world.playerRig.setSkin(save.suit);
    world.setZone(0, true);
    renderPips();
    app.dataset.state = 'menu';
    app.dataset.chase = 'low';
    app.dataset.zone = '0';
    bindEvents();

    window.AURARUN = {
      get state() { return state; },
      get session() { return session; },
      get world() { return world; },
      get audio() { return audio; },
      get save() { return save; },
      get modal() { return modalOpen; },
      start: startRun, pause: pauseGame, resume: resumeGame, menu: goMenu,
      input: { left: () => moveLane(-1), right: () => moveLane(1), jump: doJump, slide: doSlide, skip: skipCountdown },
      debug: {
        obstacle: debugForceObstacle, heart: debugForceHeart, power: debugForcePower,
        zone: debugSetZone, grant: grantPower, hit: applyHit, catch: triggerCatch,
        addDistance: (m) => { if (session) { session.distance += m; } },
        gameOver: showGameOver,
        clear: () => cleanupWorldEntities(),
        advance: debugAdvance,
        skip: skipCountdown,
      },
    };

    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
