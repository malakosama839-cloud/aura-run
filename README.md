# AURA RUN — The Bloodstream Chase

A 3D endless runner through the human cardiovascular system, built by **AURA** around the
**DeepMyo-3D** biomedical research identity. Suit up as AURA's **Myo-Runner**, harvest
anatomical hearts, weave past giant erythrocytes, and outrun the leukocyte hunting you
through the living bloodstream grid.

Everything is procedural — geometry, textures, VFX and audio — with no external runtime
dependencies beyond the vendored Three.js build.

---

## Play now

No build step or install is required.

1. **Double-click `index.html`** (Chrome, Edge, Firefox or Safari with WebGL 2), **or**
2. Serve the folder locally for the most reliable font/audio behaviour:

   ```powershell
   cd AURA_RUN
   python -m http.server 8080 --bind 127.0.0.1
   # open http://127.0.0.1:8080/index.html
   ```

Headphones are recommended — the audio is synthesised live with the Web Audio API.
On first click/tap the game unlocks audio and starts the menu pulse.

---

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Switch lane left / right | `←` `→` or `A` `D` | Swipe left / right |
| Jump (over low erythrocytes, grab high hearts) | `↑` `W` or `Space` | Swipe up |
| Slide (under overhead erythrocytes) | `↓` or `S` | Swipe down |
| Dive (fast-fall from mid-air) | `↓` / `S` while airborne | Swipe down while airborne |
| Pause / resume | `Esc` or `P` | Pause button |
| Start run / restart | `Enter` | Buttons |
| Mute / unmute | `M` | Speaker buttons |

---

## How the run works

- **Three bloodstream channels.** Switch lanes quickly around full erythrocytes, jump
  low-floaters and slide under overhead discs. Some rows are safe only in one lane.
- **Myo-Vitality.** You start with three pips. A collision costs one, resets your combo
  and lets the leukocyte close in. Lose all three — or let the pursuit meter fill — and
  the leukocyte engulfs the Myo-Runner.
- **Hearts.** Every heart is a procedural anatomical model:
  - **Regular heart** (red) — 1 heart, 10 base points.
  - **Golden heart** (rare) — 5 hearts, 50 base points, pushes the leukocyte back.
  - **Aura Core** (glowing special) — 2 hearts, 25 base points.
  - Collecting hearts builds a **combo** (milestone multipliers up to ×2 and extra push-back).
- **Leukocyte pursuit.** The multilobed white blood cell with translucent membrane,
  granules, nucleus lobes and pseudopods looms behind you. Clean play lets it drift back;
  hits and mistakes bring it closer. Perfect play can *push it back* at combo milestones.
- **Score** grows with distance (metres) plus hearts. Each run ends with a full stat
  breakdown and a **new personal best** badge when you beat your record.

### Power-ups

| Power-up | Effect | Duration |
| --- | --- | --- |
| **Golden Heart** | Aegis Protocol — invincibility; obstacles shatter for +15 each | 7 s |
| **Electrical Pulse** | Action-potential overdrive — ×1.48 speed, ×2 score, electric FX, wider FOV | 5.5 s |
| **Regeneration** | Restores +1 vitality (when missing), grants a shield that blocks one hit, pushes the leukocyte back | shield 4.2 s |
| **DeepMyo Scanner** | 3D obstacle mapping — highlights upcoming erythrocytes so you can plan lanes early | 9 s |

### Sectors

Every 650 m the bloodstream changes theme and the pace climbs:

1. **Aorta Prime** — the baseline crimson artery.
2. **Capillary Nexus** — magenta micro-vessel bed.
3. **Pulmonary Tide** — plum oxygenation zone.
4. **Ventricular Core** — deep red muscular chamber.

### Myo-Suits

Pick a suit on the start screen — **Voyager**, **Hemo** or **Platinum**. Your pick, best
score, best distance, total hearts harvested, audio level and mute state are saved in
`localStorage` under `aurarun_save_v1`.

---

## The science behind the run

The **Science** panel in the menu presents the AURA team's **DeepMyo-3D** project —
*Volumetric Mapping of Arrhythmogenic Ventricular Substrates via Anisotropic
Physics-Informed AI* — with the original research poster (`assets/deepmyo-poster.jpg`)
and results (Dice 0.726 MATLAB, 0.721 openCARP). The DeepMyo Scanner power-up is a
playful nod to that 3D scar reconstruction, and every heart, erythrocyte and leukocyte
is modelled to stay scientifically recognisable.

**AURA Team:** Sama Mohamed · Mostafa Mohamed · Malak Osama · Ahd Ahmed · Adam Diaa ·
Ebrahim Nasser — Supervised by Dr. Ahmed Abd El Samea · MTHG202.

---

## Project structure

```
AURA_RUN/
├─ index.html            Markup, SVG icon library, menus, HUD, modals
├─ css/style.css         Brand system, glass UI, responsive/mobile layouts
├─ js/
│  ├─ three.min.js       Three.js r160 (vendored, UMD global THREE)
│  ├─ audio.js           Procedural Web Audio engine (music pulse + SFX)
│  ├─ models.js          Procedural geometry: heart, erythrocytes, tunnel, ribs
│  ├─ actors.js          PlayerRig (run/jump/slide animation, 3 suits) + WBCModel
│  ├─ world.js           Renderer, shaders, camera, themes, WBC placement, FX
│  ├─ factories.js       Entity spawning, pools and per-type animation
│  └─ game.js            Game director: state machine, input, scoring, HUD, saves
├─ assets/
│  ├─ aura-logo.png      Original AURA logo (menu, HUD, pause, game over, modals)
│  ├─ deepmyo-poster.jpg Research poster shown in the Science panel
│  ├─ heart-reference.png Reference sheet used while modelling the heart
│  ├─ linktree-cover.jpg Square 1000×1000 thumbnail, ready for a link-in-bio page
│  ├─ share-card.jpg     1200×630 preview card for social/link previews
│  ├─ menu-cover.jpg     1440×900 start-screen artwork
│  └─ fonts/             Orbitron + Rajdhani (self-hosted woff2)
├─ .gitignore
└─ README.md
```

## Publishing on GitHub Pages

The game is a static site with relative paths only, so it runs at any URL path.

1. Create a **Public** repository (for example `aura-run`) with **no** README, `.gitignore`
   or licence, so it starts empty.
2. Put the **contents of this folder** at the repository root — `index.html` must sit at
   the top level next to `css/`, `js/` and `assets/` (do not upload the `AURA_RUN`
   folder itself, or the URL gains an extra `/AURA_RUN/` segment).
3. Repository **Settings → Pages → Build and deployment**: Source = *Deploy from a
   branch*, Branch = `main`, folder = `/ (root)`, then **Save**.
4. After a minute or two the game is live at `https://<username>.github.io/aura-run/`.
   Paste that URL into the link-in-bio page; `assets/linktree-cover.jpg` works as the
   thumbnail.

With Git installed, steps 2–4 are just:

```powershell
cd AURA_RUN
git init -b main
git add .
git commit -m "AURA RUN — The Bloodstream Chase"
git remote add origin https://github.com/<username>/aura-run.git
git push -u origin main
```

### Notes

- **No build tooling.** Plain `<script>` tags, so the game runs from a static server or
  straight from disk.
- **Adaptive resolution.** The renderer caps device pixel ratio (1.75 desktop / 1.5
  mobile) and automatically steps the render scale down toward 1× if frames stay slow,
  keeping the game smooth on high-DPI laptops and phones.
- **Responsive UI.** Separate layouts for desktop, tablet/portrait phones (touch hints,
  swipe controls, stacked HUD, full-width panels) and short landscape phones.
- **Accessibility & comfort.** Focus-visible outlines, `aria` labels on dialogs and
  controls, and `prefers-reduced-motion` disables ambient CSS motion.
- **Debug hooks (for QA).** `window.AURARUN` exposes read-only state plus
  `AURARUN.debug.advance(seconds)` / `skip()` / `grant(type)` / `zone(n)` / `power()` /
  `obstacle()` / `heart()` / `clear()` for deterministic automated testing.
