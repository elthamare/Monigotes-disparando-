"use strict";
/* ============================================================
   MONIGOTES DISPARANDO — cliente web v1.5
   La simulación vive en sim.js (compartida con el servidor
   Cloudflare y los tests). Aquí: perfil/desbloqueos, sonido
   WebAudio con timbre propio por arma, dibujo, menú, entrada
   y cliente multijugador (salas con código vía net.js).
   Modo local contra bots sin conexión; online autoritativo.
   ============================================================ */
const Sim = (typeof MonigotesSim !== "undefined") ? MonigotesSim
  : (typeof require !== "undefined" ? require("./sim.js") : null);
const {
  ARENA_R, MATCH_SECONDS, PLAYER_R, VIEW_W, CELL, GRID_N, XP_LEVELS, XP_LEVELS_V1,
  CIRCLE_PHASES, CHARACTERS, MAPS, POWERUPS, DIFFICULTIES, PERSONALITIES,
  COSMETICS, WALL_BUILD_RANGE, FOG_VIEW_DIST, DASH_CD, PORTAL_CD, CRATE_TIME, GRENADES,
  WALL_SMASH_RANGE, WALL_SMASH_CD, WALL_SMASH_AMMO, WALL_SMASH_DMG, AIM_LINE_LEN,
  MAX_PARTICLES, MAX_LIGHTS, MAX_DEATH_FX, TAP_MAX_MS, TAP_MAX_PX,
  clamp, dist2, hasLineOfSight, circleRadiusAt, levelForXp, orientationIndex,
  buildTerrain, solidAt, solidCell, damageCell, damageTerrainAt, createWallAt,
  createWallArc, clearDisc, applyTerrainChange, pointVisible, visibilityPolygon,
  aimLineEnd, wallAheadDist, arenaExtras, arenaFeatures, weightedPowerupType,
  viewHeightFor, seededRng, classifyTap,
} = Sim;
const sim = Sim.createSim({ fx: true });
const S = sim.S;
const rand = (a, b) => a + Math.random() * (b - a);
const choice = arr => arr[Math.floor(Math.random() * arr.length)];
function cosmeticById(id) { return COSMETICS.find(c => c.id === id) || COSMETICS[0]; }
function cosmeticUnlocked(cos, profile) { return profileLevel(profile) >= cos.level; }
const input = {
  moveX: 0, moveY: 0, aimX: 0, aimY: 0, firing: false, aimAngle: null, aiming: false,
  keys: {}, mouseX: 0, mouseY: 0, mouseDown: false,
  joyMove: null, joyAim: null, pendingAim: null, quickShot: false, dashX: 0, dashY: 0, camDrag: null,
  dashQueued: false, lastMoveTapT: -9999,
  mouseDownT: 0, mouseStartX: 0, mouseStartY: 0, mouseMoved: 0,
};
const online = { active: false, youId: null, awarded: false, lastSnapAt: 0 };
const PROFILE_KEY = "monigotes-disparando-perfil";
function normalizeProfile(raw) {
  const p = Object.assign({ xp: 0, wins: 0, matches: 0, kills: 0 }, raw || {});
  if (!p.winsByMap || typeof p.winsByMap !== "object") p.winsByMap = {};
  /* Migración v1 -> v1.1: se conserva XP y el nivel ya alcanzado,
     aunque la curva nueva sea más exigente (minLevel). */
  if (!p.version || p.version < 2) {
    p.minLevel = Math.max(p.minLevel || 1, levelForXp(p.xp || 0, XP_LEVELS_V1));
  }
  /* v1.4 (perfil v3): estadísticas, ajustes y cosméticos. Los campos
     antiguos wins/matches/kills alimentan las estadísticas. */
  if (!p.stats || typeof p.stats !== "object") p.stats = {};
  p.stats.matches = Math.max(p.stats.matches || 0, p.matches || 0);
  p.stats.wins = Math.max(p.stats.wins || 0, p.wins || 0);
  p.stats.kills = Math.max(p.stats.kills || 0, p.kills || 0);
  p.stats.bestStreak = p.stats.bestStreak || 0;
  p.stats.curStreak = p.stats.curStreak || 0;
  if (!p.stats.charPlays || typeof p.stats.charPlays !== "object") p.stats.charPlays = {};
  if (!p.settings || typeof p.settings !== "object") p.settings = {};
  if (!DIFFICULTIES[p.settings.difficulty]) p.settings.difficulty = "normal";
  if (p.settings.sound === undefined) p.settings.sound = true;
  if (p.settings.vibrate === undefined) p.settings.vibrate = true;
  if (!COSMETICS.some(c => c.id === p.settings.cosmetic)) p.settings.cosmetic = "clasico";
  p.version = 3;
  return p;
}
function favoriteCharId(profile) {
  let best = null, bestN = 0;
  for (const id of Object.keys(profile.stats.charPlays || {})) {
    if (profile.stats.charPlays[id] > bestN) { bestN = profile.stats.charPlays[id]; best = id; }
  }
  return best;
}
function profileLevel(p) {
  return Math.max(levelForXp(p.xp || 0), p.minLevel || 1);
}
function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return normalizeProfile(JSON.parse(raw));
  } catch (e) { /* almacenamiento no disponible */ }
  return normalizeProfile(null);
}
function saveProfile(p) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) { /* sin guardar */ }
}
function charById(id) { return CHARACTERS.find(c => c.id === id); }
function mapById(id) { return MAPS.find(m => m.id === id); }
/* Desbloqueo: nivel suficiente Y ganar al menos una vez en su arena.
   Vaquero y Robo-Tanque son iniciales (nivel 1, sin victoria exigida). */
function charUnlocked(ch, profile) {
  if (profileLevel(profile) < ch.unlockLevel) return false;
  if (ch.unlockLevel <= 1) return true;
  return (profile.winsByMap[ch.arena] || 0) >= 1;
}
function charLockText(ch, profile) {
  const parts = [];
  if (profileLevel(profile) < ch.unlockLevel) parts.push("Nivel " + ch.unlockLevel);
  if (ch.unlockLevel > 1 && !(profile.winsByMap[ch.arena] >= 1)) {
    parts.push("ganar en " + mapById(ch.arena).name);
  }
  return parts.length ? "🔒 " + parts.join(" + ") : "";
}

/* ---------- Sonido generado por WebAudio (sin archivos) ----------
   Disparos por arma, impactos, demolición, recogida, muerte,
   círculo, teletransporte/salto/tirolina/tubo, dash, caja y una
   música retro sencilla en bucle. Se desbloquea tras el primer
   toque/clic; sin AudioContext (tests en Node) no hace nada. */
const WEAPON_SOUND_IDS = ["vaquero", "robot", "ninja", "astronauta",
  "pirata", "mago", "caballera", "cavernicola"];
const Sound = {
  ctx: null, master: null, musicGain: null, muted: false,
  musicStep: 0, musicNext: 0, lastShot: 0,
  available() {
    return typeof window !== "undefined" &&
      !!(window.AudioContext || window.webkitAudioContext);
  },
  ensure() {
    if (!this.available()) return false;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.16;
      this.musicGain.connect(this.master);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return true;
  },
  setMuted(m) {
    this.muted = !!m;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
  },
  tone(freq, dur, type, vol, slideTo, dest) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || "square";
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    g.gain.setValueAtTime(vol || 0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest || this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol, filterFreq) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass"; f.frequency.value = filterFreq || 1800;
    const g = this.ctx.createGain(); g.gain.value = vol || 0.2;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  },
  /* dist: distancia al jugador, para atenuar lo lejano. */
  sfx(name, dist, charId) {
    if (!this.ctx || this.muted) return;
    const att = dist === undefined ? 1 : clamp(1 - dist / 1150, 0.06, 1);
    if (att <= 0.07 && name !== "circle" && name !== "crate") return;
    const v = att;
    switch (name) {
      case "shoot": {
        const now = performance.now();
        if (now - this.lastShot < 40) return; // no saturar con 15 tiradores
        this.lastShot = now;
        /* Timbre propio e inconfundible por arma. */
        switch (charId) {
          case "vaquero": // revólver seco y metálico
            this.noise(0.07, 0.16 * v, 3200); this.tone(880, 0.06, "square", 0.1 * v, 320); break;
          case "robot": // escopeta grave y ancha
            this.noise(0.22, 0.3 * v, 900); this.tone(120, 0.2, "triangle", 0.24 * v, 55); break;
          case "ninja": // shuriken que silba
            this.tone(1900, 0.14, "sine", 0.1 * v, 900); this.noise(0.05, 0.05 * v, 5200); break;
          case "astronauta": // plasma que cae de tono
            this.tone(1250, 0.18, "sawtooth", 0.11 * v, 240); break;
          case "pirata": // trabucazo enorme
            this.noise(0.34, 0.36 * v, 620); this.tone(82, 0.32, "sine", 0.3 * v, 40);
            setTimeout(() => this.noise(0.12, 0.12 * v, 1800), 60); break;
          case "mago": // orbe mágico con brillo
            this.tone(620, 0.22, "sine", 0.13 * v, 1240);
            this.tone(930, 0.18, "triangle", 0.08 * v, 1560); break;
          case "caballera": // ballesta: cuerda y virote
            this.noise(0.04, 0.12 * v, 2600); this.tone(1500, 0.1, "triangle", 0.07 * v, 700); break;
          case "cavernicola": // pedrada que zumba
            this.noise(0.12, 0.14 * v, 700); this.tone(190, 0.16, "sawtooth", 0.12 * v, 90); break;
          default:
            this.tone(620, 0.09, "square", 0.11 * v, 280); this.noise(0.06, 0.1 * v, 2400);
        }
        break;
      }
      case "wallSmash": // golpe especial contra el muro: crujido y piedra
        this.noise(0.3, 0.34 * v, 480); this.tone(74, 0.3, "triangle", 0.3 * v, 38);
        setTimeout(() => this.noise(0.16, 0.16 * v, 1100), 70); break;
      case "hit": this.tone(190, 0.07, "triangle", 0.16 * v, 90); break;
      case "hurt": this.tone(150, 0.14, "sawtooth", 0.2, 70); this.noise(0.1, 0.14, 900); break;
      case "wallHit": this.noise(0.07, 0.13 * v, 1300); break;
      case "demolish": this.noise(0.28, 0.3 * v, 650); this.tone(90, 0.25, "triangle", 0.22 * v, 45); break;
      case "explode": this.noise(0.4, 0.34 * v, 520); this.tone(70, 0.38, "sine", 0.3 * v, 34); break;
      case "pickup": this.tone(660, 0.09, "square", 0.14 * v); setTimeout(() => this.tone(990, 0.12, "square", 0.14 * v), 70); break;
      case "death": this.tone(520, 0.4, "square", 0.16 * v, 60); this.noise(0.3, 0.16 * v, 800); break;
      case "kill": this.tone(784, 0.1, "square", 0.16); setTimeout(() => this.tone(1175, 0.16, "square", 0.16), 80); break;
      case "circle": this.tone(440, 0.22, "triangle", 0.18); setTimeout(() => this.tone(440, 0.22, "triangle", 0.18), 260); break;
      case "portal": this.tone(300, 0.32, "sine", 0.2 * v, 1400); break;
      case "jump": this.tone(280, 0.3, "sine", 0.16 * v, 880); break;
      case "zip": this.noise(0.5, 0.1 * v, 3200); this.tone(1500, 0.45, "sine", 0.05 * v, 1100); break;
      case "tube": this.tone(180, 0.3, "triangle", 0.16 * v, 90); break;
      case "dash": this.noise(0.16, 0.14 * v, 2600); break;
      case "crate": this.tone(587, 0.16, "square", 0.16); setTimeout(() => this.tone(880, 0.24, "square", 0.16), 150); break;
      case "wallBuild": this.noise(0.14, 0.18 * v, 700); this.tone(140, 0.14, "triangle", 0.16 * v, 80); break;
      case "bounce": this.tone(1050, 0.06, "square", 0.1 * v, 700); break;
      case "win": [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.22, "square", 0.16), i * 140)); break;
      case "lose": [392, 330, 262, 196].forEach((f, i) => setTimeout(() => this.tone(f, 0.26, "triangle", 0.16), i * 170)); break;
    }
  },
  /* Música por escenario: cada arena su tema (escala, tempo, timbre
     y percusión), generado con WebAudio sin archivos. El menú tiene
     su propio tema alegre. Notas en semitonos sobre la raíz. */
  themes: {
    menu:      { root: 261.6, bpm: 112, wave: "square",   bass: "triangle", scale: [0,4,7,12,7,4, 0,4,7,12,14,12,7,4,2,0], perc: 0.5 },
    desierto:  { root: 220.0, bpm: 96,  wave: "triangle", bass: "sine",     scale: [0,3,5,7,10,7,5,3, 0,3,5,12,10,7,5,3], perc: 0.3 },
    estacion:  { root: 196.0, bpm: 132, wave: "sawtooth", bass: "square",   scale: [0,0,12,0,10,0,12,15, 0,0,12,0,10,7,5,3], perc: 0.8 },
    templo:    { root: 293.7, bpm: 84,  wave: "sine",     bass: "sine",     scale: [0,2,5,7,9,7,5,2, 0,2,5,12,9,7,5,2], perc: 0.15 },
    luna:      { root: 174.6, bpm: 72,  wave: "sine",     bass: "triangle", scale: [0,7,12,14,12,7, 5,7,12,19,14,12,7,5,3,0], perc: 0.1 },
    isla:      { root: 246.9, bpm: 120, wave: "square",   bass: "triangle", scale: [0,4,7,4,9,7,4,2, 0,4,7,12,9,7,4,2], perc: 0.7 },
    bosque:    { root: 233.1, bpm: 90,  wave: "triangle", bass: "sine",     scale: [0,3,7,10,7,3,5,7, 0,3,7,12,10,7,5,3], perc: 0.25 },
    castillo:  { root: 164.8, bpm: 100, wave: "sawtooth", bass: "triangle", scale: [0,0,7,0,8,7,5,3, 0,0,7,12,10,8,7,5], perc: 0.6 },
    cueva:     { root: 146.8, bpm: 116, wave: "square",   bass: "sawtooth", scale: [0,1,6,7,6,1,0,6, 0,1,6,13,12,7,6,1], perc: 0.9 },
  },
  theme: null,
  updateMusic(themeKey) {
    if (!this.ctx || this.muted) return;
    const th = this.themes[themeKey] || this.themes.menu;
    if (this.theme !== themeKey) { this.theme = themeKey; this.musicStep = 0; this.musicNext = 0; }
    const now = this.ctx.currentTime;
    if (this.musicNext < now) this.musicNext = now + 0.05;
    const stepDur = 60 / th.bpm / 2;
    while (this.musicNext < now + 0.35) {
      const i = this.musicStep % th.scale.length;
      const when = this.musicNext;
      const freq = th.root * Math.pow(2, th.scale[i] / 12);
      const mk = (f, dur, type, vol) => {
        const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
        o.type = type; o.frequency.value = f;
        gn.gain.setValueAtTime(vol, when);
        gn.gain.exponentialRampToValueAtTime(0.001, when + dur);
        o.connect(gn); gn.connect(this.musicGain);
        o.start(when); o.stop(when + dur + 0.02);
      };
      mk(freq, stepDur * 0.95, th.wave, 0.26);
      if (i % 4 === 0) mk(th.root / 2, stepDur * 3.6, th.bass, 0.5);
      if (i % 8 === 4) mk(freq * 1.5, stepDur * 1.8, "sine", 0.16);
      if (th.perc > 0 && i % 2 === 1 && Math.random() < th.perc) {
        const len = Math.floor(this.ctx.sampleRate * 0.03);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let k = 0; k < len; k++) ch[k] = (Math.random() * 2 - 1) * (1 - k / len);
        const src = this.ctx.createBufferSource(); src.buffer = buf;
        const gn = this.ctx.createGain(); gn.gain.value = 0.12;
        const flt = this.ctx.createBiquadFilter(); flt.type = "highpass"; flt.frequency.value = 6000;
        src.connect(flt); flt.connect(gn); gn.connect(this.musicGain);
        src.start(when);
      }
      this.musicStep++;
      this.musicNext += stepDur;
    }
  },
};
function vibrate(pattern) {
  if (S.profile && S.profile.settings && !S.profile.settings.vibrate) return;
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try { navigator.vibrate(pattern); } catch (e) { /* sin vibración */ }
  }
}
function distToPlayer(x, y) {
  return S.player ? Math.hypot(x - S.player.x, y - S.player.y) : 0;
}
let canvas, ctx, minimap, mmCtx, W = 0, H = 0, DPR = 1;

/* Sprite con 16 orientaciones: el cuerpo se voltea según el lado, la
   cara se oculta de espaldas (mirando hacia arriba), los ojos y el
   arma siguen la dirección exacta de apuntado en pasos de 22,5°. */
function drawSprite(c, ch, cx, cy, px, flip, alpha) {
  const rows = ch.sprite, cols = rows[0].length;
  c.save();
  c.globalAlpha = alpha;
  c.translate(cx, cy);
  if (flip) c.scale(-1, 1);
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < cols; x++) {
      const col = ch.palette[rows[y][x]];
      if (!col) continue;
      c.fillStyle = col;
      c.fillRect((x - cols / 2) * px, (y - rows.length) * px, px + 0.5, px + 0.5);
    }
  }
  c.restore();
}
function drawMonigote(c, e, sx, sy, scale) {
  const ori = orientationIndex(e.angle);
  const dirX = Math.cos(ori * Math.PI / 8);
  const dirY = Math.sin(ori * Math.PI / 8);
  const flip = dirX < -0.01;
  const back = dirY < -0.55;
  const side = Math.abs(dirX) > 0.82;
  const spd = Math.hypot(e.vx, e.vy);
  const moving = spd > 14;
  const w = e.char.weight;
  /* Andar con peso: rebote y balanceo según la masa visual; el tanque
     pisa lento y hunde, el ninja flota ligero. */
  const phase = e.stepPhase * Math.PI;
  const bounce = moving ? Math.abs(Math.sin(phase)) * (5.2 / Math.sqrt(w)) : Math.sin(e.walkT * 1.4) * 0.7;
  const sway = moving ? Math.sin(phase) * 0.055 * Math.sqrt(w) : 0;
  const lean = moving ? clamp(e.vx / Math.max(1, e.char.speed), -1, 1) * 0.10 : 0;
  let squash = moving ? 1 - Math.abs(Math.cos(phase)) * 0.045 * w : 1;
  if (e.dashT > 0) squash *= 0.82;
  if ((e.z || 0) < 0.05 && e.landT > 0) squash *= 0.85;
  const px = 3.25 * scale;
  const baseY = sy + 17 * scale - bounce * scale;
  const alpha = 1;
  /* Sombra suave que se encoge al rebotar, desplazada según la
     dirección de luz de cada escenario. */
  const lightA = S.map ? arenaExtras(S.map).lightAngle : -0.8;
  c.fillStyle = "rgba(10,6,20,0.38)";
  c.beginPath();
  c.ellipse(sx + Math.cos(lightA) * 9 * scale, sy + 6 * scale + Math.sin(lightA) * 4 * scale,
    (19 - bounce * 0.7) * scale, 6.5 * scale, lightA * 0.3, 0, Math.PI * 2);
  c.fill();
  /* Pies grandes alternos en la dirección de marcha. */
  if (moving) {
    const mvx = e.vx / spd, mvy = e.vy / spd;
    const step = Math.sin(phase) * 9 * scale;
    const footCol = e.char.palette.B || e.char.palette.D || "#2e2440";
    for (const sgn of [1, -1]) {
      const fx = sx + mvx * step * sgn + (-mvy) * 8 * scale * sgn;
      const fy = sy + 5 * scale + mvy * step * sgn * 0.55 + mvx * 3 * scale * sgn;
      const lift = Math.max(0, Math.sin(phase + (sgn > 0 ? 0 : Math.PI))) * 3.4 * scale / Math.sqrt(w);
      c.fillStyle = "rgba(10,6,20,0.35)";
      c.fillRect(fx - 5 * scale, sy + 6 * scale, 10 * scale, 3.4 * scale);
      c.fillStyle = footCol;
      c.fillRect(fx - 5 * scale, fy - lift, 10 * scale, 5 * scale);
    }
  }
  /* Cuerpo con balanceo, aplastamiento y estrechado de perfil.
     Sin tubo-arma: la mirada y la pose dicen hacia dónde apunta. */
  c.save();
  c.translate(sx, baseY);
  c.rotate(sway + lean);
  c.scale((side ? 0.84 : 1) * (2 - squash) * 0.5 + 0.5, squash);
  /* Inclinación hacia la dirección de apuntado al disparar. */
  if (e.muzzleT > 0) c.translate(dirX * 2.4 * scale, dirY * 1.4 * scale);
  c.translate(-sx, -baseY);
  drawSprite(c, e.char, sx, baseY, px, flip, alpha);
  if (e.hurtT > 0) {
    c.globalCompositeOperation = "source-atop";
    c.fillStyle = "rgba(255,80,80," + clamp(e.hurtT / 0.15, 0, 1) * 0.55 + ")";
    c.fillRect(sx - 22 * scale, baseY - 46 * scale, 44 * scale, 46 * scale);
    c.globalCompositeOperation = "source-over";
  }
  c.restore();
  const headY = baseY - 10.5 * px;
  if (back) {
    const cover = e.char.palette.H || e.char.palette.M || e.char.palette.N ||
                  e.char.palette.W || e.char.palette.K || e.char.palette.P || "#333";
    c.globalAlpha = alpha;
    c.fillStyle = cover;
    c.fillRect(sx - 3.2 * px, headY - 1.6 * px, 6.4 * px, 4.4 * px);
    c.globalAlpha = 1;
  } else if (dirY > -0.2) {
    c.globalAlpha = alpha;
    c.fillStyle = "#fff";
    const ex = dirX * 2.2 * px, ey = dirY * 1.1 * px;
    const spread = side ? 0.9 * px : 1.8 * px;
    c.fillRect(sx - spread + ex - px * 0.62, headY + ey - px * 0.2, px * 1.24, px * 1.3);
    if (!side) c.fillRect(sx + spread + ex - px * 0.62, headY + ey - px * 0.2, px * 1.24, px * 1.3);
    c.fillStyle = "#1c1428";
    c.fillRect(sx - spread + ex + dirX * px * 0.3 - px * 0.34, headY + ey, px * 0.68, px * 0.85);
    if (!side) c.fillRect(sx + spread + ex + dirX * px * 0.3 - px * 0.34, headY + ey, px * 0.68, px * 0.85);
    c.globalAlpha = 1;
  }
  /* Brazos que se balancean al andar; al disparar, pose de apuntado
     con fogonazo en estrella en la dirección de la mirada. */
  const armSwing = moving ? Math.sin(phase) * 6 * scale : 0;
  c.globalAlpha = alpha;
  c.strokeStyle = "rgba(20,14,34,0.9)"; c.lineWidth = 5.5 * scale; c.lineCap = "round";
  if (e.muzzleT > 0 || e.sinceShot < 0.22) {
    const hx = sx + dirX * 17 * scale, hy = sy - 17 * scale + dirY * 12 * scale;
    c.beginPath(); c.moveTo(sx + dirX * 6 * scale, sy - 15 * scale); c.lineTo(hx, hy); c.stroke();
    if (e.muzzleT > 0) {
      const fx = sx + dirX * 27 * scale, fy = sy - 17 * scale + dirY * 19 * scale;
      const grad = c.createRadialGradient(fx, fy, 0, fx, fy, 20 * scale);
      grad.addColorStop(0, "rgba(255,243,196,0.95)");
      grad.addColorStop(0.4, "rgba(255,210,63,0.55)");
      grad.addColorStop(1, "rgba(255,140,40,0)");
      c.fillStyle = grad;
      c.beginPath(); c.arc(fx, fy, 20 * scale, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#fff8e0";
      for (let i = 0; i < 4; i++) {
        const a = e.angle + i * Math.PI / 2 + 0.4;
        c.fillRect(fx + Math.cos(a) * 8 * scale - 2 * scale, fy + Math.sin(a) * 8 * scale - 2 * scale,
          4 * scale, 4 * scale);
      }
    }
  } else {
    c.beginPath();
    c.moveTo(sx - 13 * scale, sy - 16 * scale);
    c.lineTo(sx - 17 * scale + armSwing * 0.4, sy - 4 * scale + armSwing * 0.3);
    c.moveTo(sx + 13 * scale, sy - 16 * scale);
    c.lineTo(sx + 17 * scale - armSwing * 0.4, sy - 4 * scale - armSwing * 0.3);
    c.stroke();
  }
  c.globalAlpha = 1;
  if (e.hurtT > 0) {
    c.fillStyle = "rgba(255,60,60,0.35)";
    c.beginPath(); c.arc(sx, sy - 14 * scale, 21 * scale, 0, Math.PI * 2); c.fill();
  }
  if (e.shieldT > 0) {
    const pulse = 27 + Math.sin(e.walkT * 6) * 1.6;
    c.strokeStyle = "rgba(87,230,255,0.9)"; c.lineWidth = 2.5;
    c.beginPath(); c.arc(sx, sy - 14 * scale, pulse * scale, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = "rgba(87,230,255,0.3)";
    c.beginPath(); c.arc(sx, sy - 14 * scale, (pulse + 5) * scale, 0, Math.PI * 2); c.stroke();
  }
  /* Munición: arco ámbar = regeneración parcial; arco rojo con ↻ y
     cuenta atrás = recarga completa tras vaciar a cero. */
  if (e.reloadT > 0) {
    const frac = 1 - e.reloadT / Math.max(0.01, e.reloadTotal);
    c.strokeStyle = "rgba(0,0,0,0.55)"; c.lineWidth = 5 * scale;
    c.beginPath(); c.arc(sx, sy - 60 * scale, 11 * scale, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = "#ff5d5d";
    c.beginPath(); c.arc(sx, sy - 60 * scale, 11 * scale, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); c.stroke();
    c.fillStyle = "#fff8e0";
    c.font = "bold " + Math.max(9, Math.round(11 * scale)) + "px 'Courier New', monospace";
    c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("↻", sx, sy - 60 * scale);
  } else if (e.ammo < e.char.mag && e.sinceShot >= e.char.regenDelay) {
    const frac = e.ammo / e.char.mag;
    c.strokeStyle = "rgba(0,0,0,0.5)"; c.lineWidth = 4 * scale;
    c.beginPath(); c.arc(sx, sy - 60 * scale, 9 * scale, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = "#ffb84d";
    c.beginPath(); c.arc(sx, sy - 60 * scale, 9 * scale, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); c.stroke();
  }
}


/* Iconos pixel propios de power-up, legibles en móvil: formas
   grandes con contorno oscuro, sin depender del emoji del sistema. */
function drawPowerupIcon(c, type, cx, cy, size, t) {
  const u = size / 10; // unidad pixel del icono
  const pu = POWERUPS[type];
  c.save();
  c.translate(cx, cy);
  c.lineJoin = "round";
  const outline = (fn) => {
    c.strokeStyle = "rgba(16,10,30,0.95)"; c.lineWidth = u * 1.15;
    c.beginPath(); fn(); c.stroke();
    c.beginPath(); fn(); c.fill();
  };
  if (type === "velocidad") {
    c.fillStyle = "#ffd23f";
    outline(() => {
      c.moveTo(u * 1.2, -u * 4.6); c.lineTo(-u * 2.6, u * 0.8); c.lineTo(-u * 0.2, u * 0.8);
      c.lineTo(-u * 1.4, u * 4.6); c.lineTo(u * 2.8, -u * 1.1); c.lineTo(u * 0.3, -u * 1.1);
      c.closePath();
    });
    c.fillStyle = "#fff8e0";
    c.fillRect(-u * 0.5, -u * 3.4, u * 1.1, u * 3.2);
  } else if (type === "escudo") {
    c.fillStyle = "#57e6ff";
    outline(() => {
      c.moveTo(0, -u * 4.4); c.lineTo(u * 3.6, -u * 3.2); c.lineTo(u * 3.6, u * 0.6);
      c.quadraticCurveTo(u * 3.6, u * 3.4, 0, u * 4.8);
      c.quadraticCurveTo(-u * 3.6, u * 3.4, -u * 3.6, u * 0.6);
      c.lineTo(-u * 3.6, -u * 3.2); c.closePath();
    });
    c.fillStyle = "#e8fbff";
    c.fillRect(-u * 0.75, -u * 2.8, u * 1.5, u * 5.2);
    c.fillRect(-u * 2.3, -u * 1.25, u * 4.6, u * 1.5);
  } else if (type === "curacion") {
    const beat = 1 + Math.sin((t || 0) * 6) * 0.06;
    c.scale(beat, beat);
    c.fillStyle = "#ff5d5d";
    outline(() => {
      c.moveTo(0, u * 4.4);
      c.bezierCurveTo(-u * 5, u * 0.8, -u * 3.6, -u * 4.2, -u * 1.5, -u * 4.2);
      c.bezierCurveTo(-u * 0.4, -u * 4.2, 0, -u * 3.2, 0, -u * 2.4);
      c.bezierCurveTo(0, -u * 3.2, u * 0.4, -u * 4.2, u * 1.5, -u * 4.2);
      c.bezierCurveTo(u * 3.6, -u * 4.2, u * 5, u * 0.8, 0, u * 4.4);
    });
    c.fillStyle = "#fff";
    c.fillRect(-u * 0.7, -u * 2.2, u * 1.4, u * 3.6);
    c.fillRect(-u * 1.8, -u * 1.1, u * 3.6, u * 1.4);
  } else if (type === "muro") {
    c.fillStyle = "#c96a3a";
    outline(() => c.rect(-u * 4.4, -u * 3.6, u * 8.8, u * 7.2));
    c.strokeStyle = "#f4ead5"; c.lineWidth = u * 0.85;
    for (const yy of [-1.2, 1.2]) {
      c.beginPath(); c.moveTo(-u * 4.4, u * yy); c.lineTo(u * 4.4, u * yy); c.stroke();
    }
    for (const [xx, yy] of [[-2.2, -3.6], [2.2, -3.6], [0, -1.2], [-2.2, 1.2], [2.2, 1.2]]) {
      c.beginPath(); c.moveTo(u * xx, u * yy); c.lineTo(u * xx, u * (yy + 2.4)); c.stroke();
    }
    c.fillStyle = "rgba(255,248,224,0.5)";
    c.fillRect(-u * 4.4, -u * 3.6, u * 8.8, u * 1.1);
  } else if (type === "demoledor") {
    c.fillStyle = "#2b2b3a";
    outline(() => c.arc(-u * 0.6, u * 1.1, u * 3.7, 0, Math.PI * 2));
    c.fillStyle = "#8a97a8";
    c.fillRect(u * 0.9, -u * 3.1, u * 2.1, u * 1.7);
    c.strokeStyle = "#c98a5a"; c.lineWidth = u * 0.95; c.lineCap = "round";
    c.beginPath(); c.moveTo(u * 2.1, -u * 3.1);
    c.quadraticCurveTo(u * 3.4, -u * 4.6, u * 4.4, -u * 3.9); c.stroke();
    const spark = 0.75 + Math.sin((t || 0) * 18) * 0.25;
    c.fillStyle = "#ffd23f";
    c.save(); c.translate(u * 4.5, -u * 3.9); c.scale(spark, spark);
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, r = i % 2 ? u * 0.75 : u * 1.7;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath(); c.fill(); c.restore();
    c.fillStyle = "rgba(255,255,255,0.75)";
    c.fillRect(-u * 2.7, -u * 1.3, u * 1.5, u * 1.1);
  } else if (type === "doble") {
    for (const off of [-1.7, 1.7]) {
      c.fillStyle = "#ff8ce6";
      outline(() => {
        c.moveTo(u * (off + 2.6), 0); c.lineTo(u * (off - 0.6), -u * 1.9);
        c.lineTo(u * (off - 0.6), u * 1.9); c.closePath();
      });
      c.strokeStyle = "#fff"; c.lineWidth = u * 1.05; c.lineCap = "round";
      c.beginPath(); c.moveTo(u * (off - 3.4), 0); c.lineTo(u * (off - 0.6), 0); c.stroke();
    }
  } else if (type === "rebote") {
    c.strokeStyle = "#ffe08a"; c.lineWidth = u * 1.5; c.lineCap = "round";
    c.beginPath();
    c.moveTo(-u * 4.2, u * 2.8); c.lineTo(u * 0.4, -u * 1.6); c.lineTo(u * 4.2, u * 2.4);
    c.stroke();
    c.fillStyle = "#fff8e0";
    outline(() => c.arc(u * 4.2, u * 2.4, u * 1.55, 0, Math.PI * 2));
    c.fillStyle = "#8a97a8";
    c.fillRect(u * 0.4 - u * 0.55, -u * 4.6, u * 1.1, u * 6.4);
  } else if (type === "perforante") {
    c.rotate(-Math.PI / 4);
    c.strokeStyle = "#8be9c9"; c.lineWidth = u * 1.55; c.lineCap = "round";
    c.beginPath(); c.moveTo(-u * 4.2, 0); c.lineTo(u * 2.8, 0); c.stroke();
    c.fillStyle = "#eafff5";
    outline(() => {
      c.moveTo(u * 5, 0); c.lineTo(u * 2.2, -u * 1.9); c.lineTo(u * 2.2, u * 1.9); c.closePath();
    });
    c.fillStyle = "#ff5d5d";
    outline(() => {
      c.moveTo(-u * 4.6, 0); c.lineTo(-u * 2.6, -u * 2.2); c.lineTo(-u * 1.7, 0);
      c.lineTo(-u * 2.6, u * 2.2); c.closePath();
    });
  }
  c.restore();
}

function drawFlora(c, X, Y, scale, camX, camY, viewH, t) {
  for (const f of S.flora) {
    if (Math.abs(f.x - camX) > VIEW_W / 2 + 60 || Math.abs(f.y - camY) > viewH / 2 + 60) continue;
    const sway = Math.sin(t * 1.7 + f.seed * 3) * 3;
    const bx = X(f.x), by = Y(f.y);
    const hgt = (f.big ? 26 : 15) * scale;
    c.strokeStyle = S.map.deco; c.lineWidth = 2.4 * scale; c.lineCap = "round";
    for (let i = -1; i <= 1; i++) {
      c.beginPath();
      c.moveTo(bx + i * 5 * scale, by);
      c.quadraticCurveTo(bx + i * 6 * scale + sway * scale * 0.4, by - hgt * 0.6,
        bx + i * 7 * scale + sway * scale, by - hgt);
      c.stroke();
    }
    if (f.big) {
      c.fillStyle = S.map.wallTop;
      c.fillRect(bx + sway * scale - 3 * scale, by - hgt - 4 * scale, 6 * scale, 6 * scale);
    }
  }
}
function drawCritter(c, cr, X, Y, scale, t) {
  const flying = cr.kind === "pajaro" || cr.kind === "murcielago";
  const lift = cr.z * 95 * scale;
  const sx = X(cr.x), sy = Y(cr.y) - lift;
  /* Sombra en el suelo: delata el vuelo aunque esté tras un muro. */
  c.fillStyle = "rgba(10,6,20,0.3)";
  c.beginPath(); c.ellipse(X(cr.x), Y(cr.y) + 4 * scale, 11 * scale, 4 * scale, 0, 0, Math.PI * 2); c.fill();
  const flap = Math.sin(t * (cr.state === "flee" ? 26 : 7) + cr.seed * 5);
  const body = cr.kind === "murcielago" ? "#4a3a6e" : cr.kind === "cangrejo" ? "#e05a4a" :
    cr.kind === "conejo" ? "#e8e2d4" : cr.kind === "rana" ? "#57b84a" :
    cr.kind === "raton" ? "#9a8f85" : cr.kind === "lagarto" ? "#7a9e4a" : "#f4ead5";
  const accent = cr.kind === "pajaro" ? "#57a8e6" : body;
  c.fillStyle = body;
  if (flying) {
    const wing = (10 + flap * 7) * scale;
    c.beginPath();
    c.moveTo(sx, sy);
    c.lineTo(sx - 16 * scale, sy - wing * 0.7);
    c.lineTo(sx - 6 * scale, sy + 3 * scale);
    c.lineTo(sx + 6 * scale, sy + 3 * scale);
    c.lineTo(sx + 16 * scale, sy - wing * 0.7);
    c.closePath(); c.fill();
    c.fillStyle = accent;
    c.fillRect(sx - 4 * scale, sy - 5 * scale, 8 * scale, 8 * scale);
    c.fillStyle = "#ffb84d";
    c.fillRect(sx + 4 * scale, sy - 3 * scale, 5 * scale, 3 * scale);
  } else {
    const hop = cr.state === "flee" ? Math.abs(Math.sin(t * 18 + cr.seed)) * 6 * scale : 0;
    c.beginPath(); c.ellipse(sx, sy - 5 * scale - hop, 11 * scale, 7 * scale, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = accent;
    c.fillRect(sx + 7 * scale, sy - 11 * scale - hop, 7 * scale, 7 * scale);
    if (cr.kind === "conejo") {
      c.fillRect(sx + 8 * scale, sy - 22 * scale - hop, 3 * scale, 12 * scale);
      c.fillRect(sx + 12 * scale, sy - 22 * scale - hop, 3 * scale, 12 * scale);
    }
    c.fillStyle = "#1c1428";
    c.fillRect(sx + 11 * scale, sy - 9 * scale - hop, 2.4 * scale, 2.4 * scale);
  }
}

/* Portales, movilidad fija y caja de suministros. */
function drawFeatures(X, Y, scale, viewH) {
  if (!S.features) return;
  const t = S.time;
  for (const m of S.features.mobility) {
    const x1 = X(m.x), y1 = Y(m.y), x2 = X(m.x2), y2 = Y(m.y2);
    if (m.kind === "tirolina") {
      ctx.strokeStyle = "rgba(244,234,213,0.75)"; ctx.lineWidth = 2.4 * scale;
      ctx.setLineDash([10 * scale, 7 * scale]); ctx.lineDashOffset = -t * 30 * scale;
      ctx.beginPath(); ctx.moveTo(x1, y1 - 34 * scale); ctx.lineTo(x2, y2 - 34 * scale); ctx.stroke();
      ctx.setLineDash([]);
      for (const [px, py] of [[x1, y1], [x2, y2]]) {
        ctx.fillStyle = "#6b4a2a";
        ctx.fillRect(px - 4 * scale, py - 38 * scale, 8 * scale, 40 * scale);
        ctx.fillStyle = "#ffd23f";
        ctx.beginPath(); ctx.arc(px, py - 40 * scale, 7 * scale, 0, Math.PI * 2); ctx.fill();
      }
    } else if (m.kind === "tubo") {
      for (const [px, py] of [[x1, y1], [x2, y2]]) {
        const grad = ctx.createRadialGradient(px, py, 2, px, py, 30 * scale);
        grad.addColorStop(0, "#0c0a18"); grad.addColorStop(0.75, "#2b2440");
        grad.addColorStop(1, "#574b8a");
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(px, py, 29 * scale, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#c9b8ff"; ctx.lineWidth = 3 * scale;
        ctx.beginPath(); ctx.arc(px, py, 29 * scale, t * 1.6, t * 1.6 + 4.4); ctx.stroke();
        ctx.fillStyle = "#fff8e0";
        ctx.font = "bold " + Math.round(15 * scale) + "px 'Courier New', monospace";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("🕳️", px, py);
      }
    } else { /* salto */
      const pulse = 1 + Math.sin(t * 5) * 0.12;
      ctx.fillStyle = "rgba(87,230,255,0.28)";
      ctx.beginPath(); ctx.ellipse(x1, y1, 34 * scale * pulse, 15 * scale * pulse, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#57e6ff"; ctx.lineWidth = 3.4 * scale;
      ctx.beginPath(); ctx.ellipse(x1, y1, 30 * scale * pulse, 13 * scale * pulse, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#e8fbff";
      ctx.font = "bold " + Math.round(22 * scale) + "px 'Courier New', monospace";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("⬆", x1, y1 - (10 + Math.sin(t * 5) * 4) * scale);
      ctx.strokeStyle = "rgba(87,230,255,0.4)"; ctx.lineWidth = 2 * scale;
      ctx.setLineDash([6 * scale, 8 * scale]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 90 * scale, x2, y2);
      ctx.stroke(); ctx.setLineDash([]);
    }
  }
  for (const p of S.features.portals) {
    const px = X(p.x), py = Y(p.y);
    if (px < -90 || px > W + 90 || py < -110 || py > H + 90) continue;
    const spin = t * 2.6 + p.id * 2;
    const grad = ctx.createRadialGradient(px, py - 26 * scale, 2, px, py - 26 * scale, 44 * scale);
    grad.addColorStop(0, "rgba(234,220,255,0.95)");
    grad.addColorStop(0.45, "rgba(160,110,255,0.65)");
    grad.addColorStop(1, "rgba(90,50,200,0)");
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(px, py - 26 * scale, 30 * scale, 46 * scale, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#c9b8ff"; ctx.lineWidth = 3.4 * scale;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(px, py - 26 * scale, (24 - i * 6) * scale, (40 - i * 9) * scale,
        0, spin + i * 1.4, spin + i * 1.4 + 4.2);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(10,6,20,0.4)";
    ctx.beginPath(); ctx.ellipse(px, py + 8 * scale, 26 * scale, 7 * scale, 0, 0, Math.PI * 2); ctx.fill();
    if (Math.random() < 0.35) {
      sim.addParticle({ x: p.x + rand(-22, 22), y: p.y + rand(-52, 4), vx: rand(-24, 24),
        vy: rand(-66, -26), life: rand(0.4, 0.8), color: "#c9b8ff", size: rand(2.5, 4.5), kind: "pixel" });
    }
  }
  const crate = S.crate;
  if (crate && (crate.state === "falling" || crate.state === "landed")) {
    const cx = X(crate.x), groundY = Y(crate.y);
    const cy = groundY - crate.z * 340 * scale;
    ctx.fillStyle = "rgba(10,6,20,0.42)";
    ctx.beginPath();
    ctx.ellipse(cx, groundY + 8 * scale, (16 + (1 - crate.z) * 14) * scale, 6 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    if (crate.state === "falling") {
      ctx.fillStyle = "#ff5d5d";
      ctx.beginPath(); ctx.arc(cx, cy - 30 * scale, 30 * scale, Math.PI, 0); ctx.fill();
      ctx.fillStyle = "#fff8e0";
      ctx.beginPath(); ctx.arc(cx, cy - 30 * scale, 30 * scale, Math.PI * 1.25, Math.PI * 1.75); ctx.fill();
      ctx.strokeStyle = "rgba(20,14,34,0.8)"; ctx.lineWidth = 1.8 * scale;
      for (const sgn of [-1, 0, 1]) {
        ctx.beginPath(); ctx.moveTo(cx + sgn * 28 * scale, cy - 30 * scale);
        ctx.lineTo(cx + sgn * 12 * scale, cy - 8 * scale); ctx.stroke();
      }
    }
    ctx.fillStyle = "#8a6238";
    ctx.fillRect(cx - 19 * scale, cy - 16 * scale, 38 * scale, 32 * scale);
    ctx.strokeStyle = "#4a2f18"; ctx.lineWidth = 3 * scale;
    ctx.strokeRect(cx - 19 * scale, cy - 16 * scale, 38 * scale, 32 * scale);
    ctx.beginPath();
    ctx.moveTo(cx - 19 * scale, cy - 16 * scale); ctx.lineTo(cx + 19 * scale, cy + 16 * scale);
    ctx.moveTo(cx + 19 * scale, cy - 16 * scale); ctx.lineTo(cx - 19 * scale, cy + 16 * scale);
    ctx.stroke();
    ctx.fillStyle = "#ffd23f";
    ctx.fillRect(cx - 5 * scale, cy - 5 * scale, 10 * scale, 10 * scale);
    const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, 52 * scale);
    halo.addColorStop(0, "rgba(255,210,63,0.4)"); halo.addColorStop(1, "rgba(255,210,63,0)");
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(cx, cy, 52 * scale, 0, Math.PI * 2); ctx.fill();
  }
}
/* Niebla de línea de visión: oscurece lo no visible con borde suave
   y memoria corta semioscura. Una pasada con canvas auxiliar. */
let fogCanvas = null, fogCtx = null;
function spectatorAll() {
  return S.player && !S.player.alive && !(S.player.respawnT > 0) &&
    !S.entities.some(e => e !== S.player && e.team === S.player.team && e.alive);
}
function drawFog(X, Y, scale) {
  if (spectatorAll()) return; // muerto en solitario: se ve todo el mapa
  if (typeof document === "undefined" || !S.player) return;
  if (!fogCanvas) {
    fogCanvas = document.createElement("canvas");
    fogCtx = fogCanvas.getContext("2d");
  }
  if (fogCanvas.width !== W || fogCanvas.height !== H) {
    fogCanvas.width = W; fogCanvas.height = H;
  }
  const fc = fogCtx;
  fc.clearRect(0, 0, W, H);
  fc.fillStyle = "rgba(7,5,22,0.68)";
  fc.fillRect(0, 0, W, H);
  fc.globalCompositeOperation = "destination-out";
  const rays = S.quality.level > 0.7 ? 84 : S.quality.level > 0.45 ? 60 : 44;
  const cut = (vx, vy, alpha) => {
    const pts = visibilityPolygon(vx, vy, S.terrain, rays);
    fc.save();
    fc.globalAlpha = alpha;
    fc.shadowColor = "rgba(0,0,0,1)";
    fc.shadowBlur = 26;
    fc.fillStyle = "#000";
    fc.beginPath();
    pts.forEach((pt, i) => {
      const sx = X(pt.x), sy = Y(pt.y);
      if (i === 0) fc.moveTo(sx, sy); else fc.lineTo(sx, sy);
    });
    fc.closePath(); fc.fill(); fc.fill();
    fc.restore();
  };
  for (const mem of S.fogMemory) cut(mem.x, mem.y, 0.42 * clamp(mem.t / 1.6, 0, 1));
  drawAimLine(X, Y, scale);
  const viewer = sim.spectateTarget();
  cut(viewer.x, viewer.y, 1);
  /* Visión compartida en dúos con el compañero vivo. */
  if (S.mode === "duos") {
    const mate = S.entities.find(e => e.team === S.player.team && e.alive && !e.isPlayer);
    if (mate && mate !== viewer) cut(mate.x, mate.y, 0.92);
  }
  fc.globalCompositeOperation = "source-over";
  ctx.drawImage(fogCanvas, 0, 0, W, H);
}
function drawWeather(X, Y, scale) {
  if (!S.map) return;
  const kind = arenaExtras(S.map).weather;
  for (const w of S.weather) {
    const sx = X(w.x), sy = Y(w.y);
    if (sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30) continue;
    ctx.globalAlpha = clamp(w.life, 0, 0.75);
    if (kind === "arena") {
      ctx.strokeStyle = "#f0d9a8"; ctx.lineWidth = 2 * scale;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 16 * scale, sy + 3 * scale); ctx.stroke();
    } else if (kind === "hojas") {
      ctx.fillStyle = ["#7ab84a", "#c9a83a", "#57a84a"][Math.floor(w.seed) % 3];
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(w.seed + S.time * 2);
      ctx.fillRect(-4 * scale, -2.4 * scale, 8 * scale, 4.8 * scale); ctx.restore();
    } else if (kind === "brasas") {
      ctx.fillStyle = "#ff9d5c";
      ctx.fillRect(sx, sy, 3.4 * scale, 3.4 * scale);
    } else if (kind === "chispas") {
      ctx.fillStyle = "#a8e6ff";
      ctx.fillRect(sx, sy, 3 * scale, 3 * scale);
    } else {
      ctx.fillStyle = "rgba(244,234,213,0.8)";
      ctx.beginPath(); ctx.arc(sx, sy, 2.6 * scale, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}


/* Indicador de apuntado: línea transparente pero visible hacia
   donde apuntas, hasta el primer muro o el alcance útil (300 u).
   Color adaptativo por arena: núcleo claro con borde oscuro en
   suelos claros y al revés, para que contraste siempre. Solo la
   ve el jugador local. */
function aimLineColors(map) {
  const light = ["desierto", "isla", "luna"].includes(map && map.id);
  return light
    ? { core: "rgba(255,248,224,0.85)", edge: "rgba(40,16,8,0.55)", dot: "#ff5d5d" }
    : { core: "rgba(255,210,63,0.9)", edge: "rgba(10,6,20,0.6)", dot: "#fff8e0" };
}
function drawAimLine(X, Y, scale) {
  const p = S.player;
  if (!p || !p.alive || !input.aiming || input.aimAngle === null) return;
  const end = aimLineEnd(p.x, p.y, input.aimAngle, S.terrain,
    Math.min(AIM_LINE_LEN, p.char.range));
  const col = aimLineColors(S.map);
  const sx = X(p.x + Math.cos(input.aimAngle) * (p.r + 6));
  const sy = Y(p.y + Math.sin(input.aimAngle) * (p.r + 6));
  const ex = X(end.x), ey = Y(end.y);
  ctx.save();
  ctx.globalAlpha = 0.42;
  ctx.lineCap = "round";
  ctx.strokeStyle = col.edge; ctx.lineWidth = 5.5 * scale;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.strokeStyle = col.core; ctx.lineWidth = 2.2 * scale;
  ctx.setLineDash([10 * scale, 7 * scale]);
  ctx.lineDashOffset = -S.time * 90 * scale;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.setLineDash([]);
  /* Punto final: anillo si hay muro (ahí pegaría / ataque especial). */
  ctx.strokeStyle = col.dot; ctx.lineWidth = 2 * scale;
  ctx.beginPath(); ctx.arc(ex, ey, (end.hitWall ? 8 : 5) * scale, 0, Math.PI * 2); ctx.stroke();
  if (end.hitWall && end.dist <= p.r + WALL_SMASH_RANGE && p.wallSmashCd <= 0) {
    ctx.fillStyle = col.dot;
    ctx.font = "bold " + Math.max(11, Math.round(15 * scale)) + "px 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.fillText("💥", ex, ey - 14 * scale);
  }
  ctx.restore();
}
let camRoll = 0;
function render() {
  if (!ctx) return;
  const scale = W / VIEW_W;
  const viewH = H / scale;
  ctx.fillStyle = "#14101f";
  ctx.fillRect(0, 0, W, H);
  if (!S.map) return;
  const shakeX = S.shake ? rand(-S.shake, S.shake) : 0;
  const shakeY = S.shake ? rand(-S.shake, S.shake) : 0;
  const ox = W / 2 - S.camX * scale + shakeX;
  const oy = H / 2 - S.camY * scale + shakeY;
  const X = wx => ox + wx * scale;
  const Y = wy => oy + wy * scale;
  /* Roll sutil de cámara: lateral, dash, disparo y daño. Máx ~2.5°. */
  let rollTarget = 0;
  const pl = S.player;
  if (pl && pl.alive) {
    rollTarget += clamp(pl.vx / Math.max(1, pl.char.speed), -1, 1) * 0.018;
    if (pl.dashT > 0) rollTarget += clamp(pl.dashDx || 0, -1, 1) * 0.035;
    if (pl.muzzleT > 0) rollTarget += Math.cos(pl.angle) * 0.012;
    if (pl.hurtT > 0 && S.hurtDir) rollTarget += Math.cos(S.hurtDir.angle) * 0.03 * clamp(pl.hurtT / 0.15, 0, 1);
  }
  camRoll += (clamp(rollTarget, -0.044, 0.044) - camRoll) * 0.08;
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.rotate(camRoll); ctx.translate(-W / 2, -H / 2);
  const unroll = () => ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(X(0), Y(0), ARENA_R * scale, 0, Math.PI * 2);
  ctx.clip();
  const tile = 90;
  const x0 = Math.floor((S.camX - VIEW_W / 2) / tile) * tile;
  const y0 = Math.floor((S.camY - viewH / 2) / tile) * tile;
  for (let ty = y0; ty < S.camY + viewH / 2 + tile; ty += tile) {
    for (let tx = x0; tx < S.camX + VIEW_W / 2 + tile; tx += tile) {
      ctx.fillStyle = ((tx / tile + ty / tile) % 2 === 0) ? S.map.groundA : S.map.groundB;
      ctx.fillRect(X(tx), Y(ty), tile * scale + 1, tile * scale + 1);
    }
  }
  ctx.fillStyle = S.map.deco;
  for (let ty = y0; ty < S.camY + viewH / 2 + tile; ty += tile) {
    for (let tx = x0; tx < S.camX + VIEW_W / 2 + tile; tx += tile) {
      const h = Math.abs(Math.sin(tx * 12.9898 + ty * 78.233) * 43758.5453) % 1;
      if (h > 0.5) ctx.fillRect(X(tx + h * 60), Y(ty + h * 40), 12 * scale, 7 * scale);
      if (h > 0.82) { ctx.globalAlpha = 0.5; ctx.fillRect(X(tx + h * 30), Y(ty + h * 70), 22 * scale, 10 * scale); ctx.globalAlpha = 1; }
    }
  }
  /* Luz ambiental: foco suave sobre el centro de cámara. */
  const light = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, Math.max(W, H) * 0.72);
  light.addColorStop(0, "rgba(255,246,214,0.13)");
  light.addColorStop(0.55, "rgba(255,246,214,0.03)");
  light.addColorStop(1, "rgba(8,4,20,0.30)");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, W, H);
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.arc(X(0), Y(0), S.circleR * scale, 0, Math.PI * 2, true);
  ctx.fillStyle = "rgba(200,30,40,0.38)";
  ctx.fill("evenodd");
  ctx.restore();

  ctx.strokeStyle = "#f4ead5"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(X(0), Y(0), ARENA_R * scale, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = "#57e6ff"; ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  ctx.beginPath(); ctx.arc(X(0), Y(0), S.circleR * scale, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  /* Terreno destructible: sombra desplazada + rejilla pixelada. */
  if (S.terrain && S.terrain.canvas) {
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.42;
    ctx.drawImage(S.terrain.canvas, X(-ARENA_R) + 6 * scale, Y(-ARENA_R) + 8 * scale,
      ARENA_R * 2 * scale, ARENA_R * 2 * scale);
    ctx.globalAlpha = 1;
    ctx.drawImage(S.terrain.canvas, X(-ARENA_R), Y(-ARENA_R),
      ARENA_R * 2 * scale, ARENA_R * 2 * scale);
  }

  for (const f of S.footprints) {
    ctx.save();
    ctx.globalAlpha = clamp(f.life / 2.6, 0, 1) * 0.4;
    ctx.translate(X(f.x), Y(f.y)); ctx.rotate(f.angle);
    ctx.fillStyle = "rgba(20,12,30,1)";
    /* Suela + talón, como una pisada de verdad. */
    ctx.beginPath();
    ctx.ellipse(1.5 * scale, 0, 5.5 * scale, 2.9 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-5 * scale, 0, 2.4 * scale, 2.2 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  for (const d of S.decals) {
    ctx.globalAlpha = clamp(d.life / 14, 0, 1) * 0.55;
    ctx.fillStyle = "#17101f";
    ctx.beginPath();
    ctx.ellipse(X(d.x), Y(d.y), d.r * scale, d.r * 0.62 * scale, d.seed, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawFeatures(X, Y, scale, viewH);
  drawFlora(ctx, X, Y, scale, S.camX, S.camY, viewH, S.time);
  /* Fauna terrestre (los pájaros van encima de todo, tras los muros). */
  for (const cr of S.critters) {
    if (cr.kind === "pajaro" || cr.kind === "murcielago") continue;
    if (Math.abs(cr.x - S.camX) > VIEW_W / 2 + 80 || Math.abs(cr.y - S.camY) > viewH / 2 + 80) continue;
    drawCritter(ctx, cr, X, Y, scale, S.time);
  }

  /* Luces dinámicas aditivas sobre suelo y muros (disparos, impactos,
     explosiones, muertes, recogidas). Máx. 24 en calidad alta. */
  if (S.lights.length) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const li of S.lights) {
      const lx = X(li.x), ly = Y(li.y), lr = li.r * scale;
      if (lx < -lr || lx > W + lr || ly < -lr || ly > H + lr) continue;
      const k = clamp(li.life / li.maxLife, 0, 1);
      const grad = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
      grad.addColorStop(0, li.color + Math.round(li.alpha * k * 255).toString(16).padStart(2, "0"));
      grad.addColorStop(1, li.color + "00");
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(lx, ly, lr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const p of S.powerups) {
    if (Math.abs(p.x - S.camX) > VIEW_W / 2 + 70 || Math.abs(p.y - S.camY) > viewH / 2 + 70) continue;
    const pu = POWERUPS[p.type];
    const bobY = Math.sin(p.bob) * 5;
    const px2 = X(p.x), py2 = Y(p.y) + bobY * scale;
    const pulse = 1 + Math.sin(p.bob * 2.2) * 0.1;
    /* Halo y anillo giratorio: se ven de lejos y se leen como premio. */
    const halo = ctx.createRadialGradient(px2, py2, 0, px2, py2, 40 * scale);
    halo.addColorStop(0, pu.color + "55");
    halo.addColorStop(1, pu.color + "00");
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(px2, py2, 40 * scale, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(10,6,20,0.35)";
    ctx.beginPath(); ctx.ellipse(px2, Y(p.y) + 15 * scale, 16 * scale, 5 * scale, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = pu.color; ctx.lineWidth = 3 * scale;
    ctx.setLineDash([8 * scale, 6 * scale]);
    ctx.lineDashOffset = -S.time * 26 * scale;
    ctx.beginPath(); ctx.arc(px2, py2, 22 * scale * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(16,10,30,0.88)";
    ctx.beginPath(); ctx.arc(px2, py2, 17 * scale * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#fff8e0"; ctx.lineWidth = 1.6 * scale;
    ctx.beginPath(); ctx.arc(px2, py2, 17 * scale * pulse, 0, Math.PI * 2); ctx.stroke();
    /* Columna de luz tenue + rayos giratorios: destaca sin tapar. */
    ctx.fillStyle = pu.color + "22";
    ctx.fillRect(px2 - 7 * scale, py2 - 52 * scale, 14 * scale, 52 * scale);
    ctx.strokeStyle = pu.color + "88"; ctx.lineWidth = 2 * scale;
    for (let i = 0; i < 4; i++) {
      const a = S.time * 1.7 + i * Math.PI / 2 + p.bob;
      ctx.beginPath();
      ctx.moveTo(px2 + Math.cos(a) * 19 * scale, py2 + Math.sin(a) * 19 * scale);
      ctx.lineTo(px2 + Math.cos(a) * 27 * scale, py2 + Math.sin(a) * 27 * scale);
      ctx.stroke();
    }
    drawPowerupIcon(ctx, p.type, px2, py2, 27 * scale * pulse, S.time + p.bob);
    for (let i = 0; i < 3; i++) {
      const a = S.time * 2.4 + i * 2.1 + p.bob;
      ctx.fillStyle = pu.color;
      ctx.fillRect(px2 + Math.cos(a) * 27 * scale - 2 * scale,
        py2 + Math.sin(a) * 27 * scale - 2 * scale, 4 * scale, 4 * scale);
    }
  }

  drawAimLine(X, Y, scale);
  const viewer = sim.spectateTarget();
  for (const e of S.entities) {
    if ((e.prevZ || 0) > 0.25 && (e.z || 0) < 0.05) e.landT = 0.18;
    e.prevZ = e.z || 0;
  }
  const sorted = S.entities.filter(e => e.alive && !e.hidden).sort((a, b) => a.y - b.y);
  for (const e of sorted) {
    const sameTeam = e.team === S.player.team;
    if (!sameTeam && !spectatorAll()) {
      if (!hasLineOfSight(viewer.x, viewer.y, e.x, e.y, S.map, S.terrain)) continue;
    }
    const sx = X(e.x), sy = Y(e.y) - (e.z || 0) * 95 * scale;
    if (sx < -70 || sx > W + 70 || sy < -140 || sy > H + 70) continue;
    if ((e.z || 0) > 0.03) { /* sombra en el suelo mientras vuela */
      ctx.fillStyle = "rgba(10,6,20,0.35)";
      ctx.beginPath();
      ctx.ellipse(X(e.x), Y(e.y) + 6 * scale, 17 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (sameTeam) {
      const ringCol = e.isPlayer && S.profile
        ? cosmeticById(S.profile.settings.cosmetic).ring : "#8be9c9";
      ctx.strokeStyle = ringCol; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(sx, sy, 23 * scale, 0, Math.PI * 2); ctx.stroke();
    }
    drawMonigote(ctx, e, sx, sy, scale);
    ctx.font = "bold " + Math.max(10, Math.round(12 * scale)) + "px 'Courier New', monospace";
    ctx.fillStyle = e.isPlayer ? "#ffd23f" : sameTeam ? "#8be9c9" : "#fff";
    ctx.fillText(e.name, sx, sy - 52 * scale);
    const bw = 44 * scale;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(sx - bw / 2, sy - 46 * scale, bw, 6 * scale);
    ctx.fillStyle = e.hp > e.maxHp * 0.3 ? "#57d977" : "#ff5d5d";
    ctx.fillRect(sx - bw / 2, sy - 46 * scale, bw * (e.hp / e.maxHp), 6 * scale);
    /* Munición del jugador bajo su barra de vida. */
    if (e.isPlayer) {
      const pipW = 7 * scale;
      const totalW = e.char.mag * (pipW + 2 * scale);
      const reloadFrac = e.reloadT > 0 ? 1 - e.reloadT / Math.max(0.01, e.reloadTotal) : null;
      for (let i = 0; i < e.char.mag; i++) {
        const fillFrac = reloadFrac !== null
          ? clamp(reloadFrac * e.char.mag - i, 0, 1) : clamp(e.ammo - i, 0, 1);
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillRect(sx - totalW / 2 + i * (pipW + 2 * scale), sy - 38 * scale, pipW, 4 * scale);
        if (fillFrac > 0) {
          ctx.fillStyle = reloadFrac !== null ? "#ff5d5d" : fillFrac >= 1 ? "#ffd23f" : "#ffb84d";
          ctx.fillRect(sx - totalW / 2 + i * (pipW + 2 * scale), sy - 38 * scale, pipW * fillFrac, 4 * scale);
        }
      }
    }
  }

  for (const b of S.bullets) {
    const sp = Math.hypot(b.vx, b.vy) || 1;
    const bx = X(b.x), by = Y(b.y);
    /* Aura translúcida + estela + núcleo blanco: contraste total.
       En calidad baja se omite el degradado (rendimiento). */
    if (S.quality.level > 0.45) {
      const aura = ctx.createRadialGradient(bx, by, 0, bx, by, 24 * scale);
      aura.addColorStop(0, b.color + "aa");
      aura.addColorStop(0.45, b.color + "44");
      aura.addColorStop(1, b.color + "00");
      ctx.fillStyle = aura;
      ctx.beginPath(); ctx.arc(bx, by, 24 * scale, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = b.color; ctx.globalAlpha = 0.75; ctx.lineWidth = 5 * scale; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(X(b.x - b.vx / sp * 34), Y(b.y - b.vy / sp * 34));
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(20,14,34,0.85)"; ctx.lineWidth = 1.6 * scale;
    const bs = (b.size + 2) * scale;
    ctx.fillStyle = b.color;
    ctx.fillRect(bx - bs / 2, by - bs / 2, bs, bs);
    ctx.strokeRect(bx - bs / 2, by - bs / 2, bs, bs);
    ctx.fillStyle = "#ffffff";
    const core = Math.max(2.4, b.size * 0.45) * scale;
    ctx.fillRect(bx - core / 2, by - core / 2, core, core);
  }
  for (const p of S.particles) {
    if (p.kind === "spark") continue;
    ctx.globalAlpha = clamp(p.life / Math.max(0.01, p.maxLife || p.life), 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(X(p.x), Y(p.y), p.size * scale, p.size * scale);
  }
  ctx.globalAlpha = 1;
  /* Chispas aditivas con estela corta. */
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (const p of S.particles) {
    if (p.kind !== "spark") continue;
    ctx.globalAlpha = clamp(p.life / Math.max(0.01, p.maxLife || p.life), 0, 1);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = Math.max(1.2, p.size * 0.55 * scale);
    ctx.beginPath();
    ctx.moveTo(X(p.x - p.vx * 0.028), Y(p.y - p.vy * 0.028));
    ctx.lineTo(X(p.x), Y(p.y));
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  /* Muertes: sombra que queda, onda y píxeles hacia la cámara
     (crecen con z y se separan del centro de pantalla: parallax). */
  for (const fx of S.deathFx) {
    if (!fx.visible) continue;
    const k = 1 - fx.life / fx.maxLife;
    const cx = X(fx.x), cy = Y(fx.y);
    ctx.fillStyle = "rgba(10,6,20," + (0.38 * (1 - k)).toFixed(3) + ")";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6 * scale, 20 * scale * (1 + k * 0.5), 7 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = clamp(1 - k * 1.15, 0, 1);
    ctx.strokeStyle = fx.ringColor;
    ctx.lineWidth = (fx.kind === "player" ? 5 : 3.5) * scale;
    ctx.beginPath();
    ctx.arc(cx, cy - 12 * scale, (16 + k * (fx.kind === "player" ? 120 : 85)) * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (const px of fx.pixels) {
      if (px.life <= 0) continue;
      const grow = 1 + px.z * 1.9;
      const par = 1 + px.z * 0.38;
      const sxp = W / 2 + (X(px.x) - W / 2) * par;
      const syp = H / 2 + (Y(px.y) - H / 2) * par;
      const sz = px.size * scale * grow;
      ctx.globalAlpha = clamp(px.life * 1.7, 0, 1);
      ctx.fillStyle = "rgba(16,10,30,0.85)";
      ctx.fillRect(sxp - sz / 2 - 1.2, syp - sz / 2 - 1.2, sz + 2.4, sz + 2.4);
      ctx.fillStyle = px.color;
      ctx.save();
      ctx.translate(sxp, syp);
      ctx.rotate(px.rot);
      ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawFog(X, Y, scale);
  drawWeather(X, Y, scale);
  /* Números de daño sobre la niebla: feedback claro. */
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const n of S.dmgNumbers) {
    ctx.globalAlpha = clamp(n.life / 0.8, 0, 1);
    ctx.font = "bold " + Math.round(19 * scale) + "px 'Courier New', monospace";
    ctx.fillStyle = "rgba(16,10,30,0.85)";
    ctx.fillText(n.text, X(n.x) + 1.5, Y(n.y) + 1.5);
    ctx.fillStyle = n.color;
    ctx.fillText(n.text, X(n.x), Y(n.y));
  }
  ctx.globalAlpha = 1;
  for (const cr of S.critters) {
    if (cr.kind !== "pajaro" && cr.kind !== "murcielago") continue;
    if (Math.abs(cr.x - S.camX) > VIEW_W / 2 + 120 || Math.abs(cr.y - S.camY) > viewH / 2 + 140) continue;
    drawCritter(ctx, cr, X, Y, scale, S.time);
  }
  for (const fx of S.pickupFx) {
    const k = 1 - fx.life / 0.9;
    const fxX = X(fx.x), fxY = Y(fx.y) - k * 54 * scale;
    ctx.globalAlpha = clamp(fx.life * 1.6, 0, 1);
    ctx.strokeStyle = fx.color; ctx.lineWidth = 3.5 * scale;
    ctx.beginPath(); ctx.arc(X(fx.x), Y(fx.y) - 14 * scale, (18 + k * 46) * scale, 0, Math.PI * 2); ctx.stroke();
    ctx.font = "bold " + Math.round(17 * scale) + "px 'Courier New', monospace";
    ctx.fillStyle = "#fff8e0";
    const labelW = ctx.measureText(fx.label).width;
    drawPowerupIcon(ctx, fx.type, fxX - labelW / 2 - 16 * scale, fxY - 34 * scale, 24 * scale, S.time);
    ctx.fillText(fx.label, fxX + 8 * scale, fxY - 34 * scale);
    ctx.globalAlpha = 1;
  }
  if (S.screenFlash) {
    const a = clamp(S.screenFlash.life / 0.35, 0, 1);
    ctx.fillStyle = S.screenFlash.color + Math.round(a * 52).toString(16).padStart(2, "0");
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = a;
    ctx.font = "bold " + Math.round(Math.min(34, W * 0.045)) + "px 'Courier New', monospace";
    ctx.fillStyle = "#fff8e0";
    const sfW = ctx.measureText(S.screenFlash.label).width;
    drawPowerupIcon(ctx, S.screenFlash.type, W / 2 - sfW / 2 - 26, H * 0.24, 40, S.time);
    ctx.fillText(S.screenFlash.label, W / 2 + 14, H * 0.24);
    ctx.globalAlpha = 1;
  }
  /* Viñeta final. */
  const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
  vig.addColorStop(0, "rgba(8,4,20,0)");
  vig.addColorStop(1, "rgba(8,4,20,0.42)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  /* Lista de eliminaciones discreta. */
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  S.killFeed.forEach((k, i) => {
    ctx.globalAlpha = clamp(k.t, 0, 1) * 0.92;
    ctx.font = "bold 14px 'Courier New', monospace";
    const wText = ctx.measureText(k.text).width + 18;
    ctx.fillStyle = "rgba(16,10,30,0.62)";
    ctx.fillRect(10, 58 + i * 24, wText, 20);
    ctx.fillStyle = k.mine ? "#ffd23f" : k.mate ? "#8be9c9" : "#e8e2f4";
    ctx.fillText(k.text, 19, 69 + i * 24);
  });
  ctx.globalAlpha = 1;
  ctx.textAlign = "center";
  if (S.banner) {
    ctx.globalAlpha = clamp(S.banner.t, 0, 1) * 0.55;
    const maxW = Math.min(W * 0.92, 640);
    let fs = Math.round(Math.min(30, W * 0.04));
    ctx.font = "bold " + fs + "px 'Courier New', monospace";
    while (fs > 13 && ctx.measureText(S.banner.text).width + 36 > maxW) {
      fs -= 2;
      ctx.font = "bold " + fs + "px 'Courier New', monospace";
    }
    const tw = ctx.measureText(S.banner.text).width;
    const bw2 = Math.min(maxW, tw + 36);
    ctx.fillStyle = "rgba(16,10,30,0.35)";
    ctx.fillRect(W / 2 - bw2 / 2, H * 0.13 - 20, bw2, 40);
    ctx.fillStyle = "#ffd23f";
    ctx.fillText(S.banner.text, W / 2, H * 0.13, bw2 - 24);
    ctx.globalAlpha = 1;
  }
  /* Indicador direccional de daño + viñeta de vida baja. */
  if (S.hurtDir && S.player.alive) {
    const a = S.hurtDir.angle;
    const hx = W / 2 + Math.cos(a) * Math.min(W, H) * 0.34;
    const hy = H / 2 + Math.sin(a) * Math.min(W, H) * 0.34;
    ctx.save();
    ctx.globalAlpha = clamp(S.hurtDir.t, 0, 1);
    ctx.translate(hx, hy); ctx.rotate(a);
    ctx.fillStyle = "#ff5d5d";
    ctx.beginPath();
    ctx.moveTo(20, 0); ctx.lineTo(-10, -13); ctx.lineTo(-4, 0); ctx.lineTo(-10, 13);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  if (S.player && S.player.alive && S.player.hp <= S.player.maxHp * 0.3) {
    const pulse = 0.32 + Math.sin(S.time * 6) * 0.12;
    const low = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.34,
      W / 2, H / 2, Math.max(W, H) * 0.72);
    low.addColorStop(0, "rgba(200,20,30,0)");
    low.addColorStop(1, "rgba(200,20,30," + pulse.toFixed(3) + ")");
    ctx.fillStyle = low;
    ctx.fillRect(0, 0, W, H);
  }
  if (S.killFlashT > 0) {
    ctx.fillStyle = "rgba(255,210,63," + (S.killFlashT * 0.32).toFixed(3) + ")";
    ctx.fillRect(0, 0, W, H);
  }
  unroll(); // HUD/joysticks sin inclinar
  drawJoystick(input.joyMove, "#ffd23f");
  if (input.pendingAim && !input.joyAim) {
    ctx.strokeStyle = "rgba(255,93,93,0.65)"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(input.pendingAim.ox, input.pendingAim.oy, 20, 0, Math.PI * 2); ctx.stroke();
  }
  drawJoystick(input.joyAim, "#ff5d5d");
  drawMinimap();
}

function drawJoystick(joy, color) {
  if (!joy) return;
  ctx.strokeStyle = color; ctx.lineWidth = 3;
  ctx.fillStyle = "rgba(16,10,30,0.35)";
  ctx.beginPath(); ctx.arc(joy.ox, joy.oy, 52, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const dx = joy.x - joy.ox, dy = joy.y - joy.oy;
  const len = Math.hypot(dx, dy), max = 44;
  const kx = joy.ox + (len > max ? dx / len * max : dx);
  const ky = joy.oy + (len > max ? dy / len * max : dy);
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(kx, ky, 24, 0, Math.PI * 2); ctx.fill();
}

function drawMinimap() {
  if (!mmCtx || !S.map) return;
  const size = minimap.width, c = size / 2, k = (size / 2 - 4) / ARENA_R;
  mmCtx.clearRect(0, 0, size, size);
  mmCtx.fillStyle = S.map.groundB;
  mmCtx.beginPath(); mmCtx.arc(c, c, ARENA_R * k, 0, Math.PI * 2); mmCtx.fill();
  /* El terreno real, con su destrucción, en miniatura. */
  if (S.terrain && S.terrain.canvas) {
    mmCtx.save();
    mmCtx.beginPath(); mmCtx.arc(c, c, ARENA_R * k, 0, Math.PI * 2); mmCtx.clip();
    mmCtx.imageSmoothingEnabled = false;
    mmCtx.globalAlpha = 0.85;
    mmCtx.drawImage(S.terrain.canvas, c - ARENA_R * k, c - ARENA_R * k, ARENA_R * 2 * k, ARENA_R * 2 * k);
    mmCtx.restore();
    mmCtx.globalAlpha = 1;
  }
  mmCtx.strokeStyle = "#57e6ff"; mmCtx.lineWidth = 1.5;
  mmCtx.beginPath(); mmCtx.arc(c, c, S.circleR * k, 0, Math.PI * 2); mmCtx.stroke();
  for (const f of S.flashes) {
    if (f.team === S.player.team) continue;
    mmCtx.globalAlpha = clamp(f.life, 0, 1);
    mmCtx.fillStyle = "#ff5d5d";
    mmCtx.beginPath(); mmCtx.arc(c + f.x * k, c + f.y * k, 3.5, 0, Math.PI * 2); mmCtx.fill();
  }
  mmCtx.globalAlpha = 1;
  if (S.features) {
    for (const p of S.features.portals) {
      mmCtx.fillStyle = "#c9b8ff";
      mmCtx.beginPath(); mmCtx.arc(c + p.x * k, c + p.y * k, 3.2, 0, Math.PI * 2); mmCtx.fill();
    }
    for (const m of S.features.mobility) {
      mmCtx.fillStyle = "#57e6ff";
      mmCtx.fillRect(c + m.x * k - 2.4, c + m.y * k - 2.4, 4.8, 4.8);
    }
  }
  if (S.crate && (S.crate.state === "falling" || S.crate.state === "landed")) {
    const pulse = 3.4 + Math.sin(S.time * 7) * 1.4;
    mmCtx.fillStyle = "#ffd23f";
    mmCtx.fillRect(c + S.crate.x * k - pulse, c + S.crate.y * k - pulse, pulse * 2, pulse * 2);
  }
  for (const e of S.entities) {
    if (e.alive && e.team !== S.player.team && e.noiseT > 0 && S.player.alive &&
        Math.hypot(e.x - S.player.x, e.y - S.player.y) < 700) {
      mmCtx.globalAlpha = clamp(e.noiseT, 0, 1) * 0.9;
      mmCtx.fillStyle = "#ffb84d";
      mmCtx.beginPath(); mmCtx.arc(c + e.x * k, c + e.y * k, 3.2, 0, Math.PI * 2); mmCtx.fill();
      mmCtx.globalAlpha = 1;
    }
    if (!e.alive || e.team !== S.player.team) continue;
    mmCtx.fillStyle = e.isPlayer ? "#ffd23f" : "#8be9c9";
    mmCtx.beginPath(); mmCtx.arc(c + e.x * k, c + e.y * k, e.isPlayer ? 4 : 3.5, 0, Math.PI * 2); mmCtx.fill();
  }
}

/* ---------- Interfaz (menú, HUD, fin) ---------- */
const $ = id => document.getElementById(id);

/* Menú v1.3 animado: monigotes vivos en su tarjeta (el elegido gira
   y salta), arenas en carrusel con vista previa viva (terreno real,
   círculo pulsante, pájaros, su monigote) y leyenda de power-ups. */
let menuCharAnims = [], menuMapAnims = [], menuLegendAnims = [];
const menuTerrainCache = {};
function menuTerrain(m) {
  if (!menuTerrainCache[m.id]) menuTerrainCache[m.id] = buildTerrain(m);
  return menuTerrainCache[m.id];
}
function buildMenuPixels() {
  const wrap = document.querySelector(".menu-pixels");
  if (!wrap || wrap.children.length) return;
  const colors = ["#ffd23f", "#ff5d5d", "#57e6ff", "#8be9c9", "#c9b8ff"];
  for (let i = 0; i < 26; i++) {
    const el = document.createElement("i");
    const size = 4 + Math.random() * 8;
    el.style.left = Math.random() * 100 + "%";
    el.style.top = "100%";
    el.style.width = el.style.height = size + "px";
    el.style.background = el.style.color = colors[i % colors.length];
    el.style.animationDuration = 9 + Math.random() * 14 + "s";
    el.style.animationDelay = -Math.random() * 16 + "s";
    wrap.appendChild(el);
  }
}
function centerInCarousel(el, card) {
  if (!el || !card) return;
  el.scrollLeft = Math.max(0, card.offsetLeft - el.clientWidth / 2 + card.clientWidth / 2);
}

function charCard(i, onPick) {
  const ch = CHARACTERS[i];
  const locked = !charUnlocked(ch, S.profile);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "card" + (i === S.selChar ? " selected" : "") + (locked ? " locked" : "");
  btn.setAttribute("aria-label", ch.name + (locked ? " bloqueado" : ""));
  const cv = document.createElement("canvas");
  cv.width = 104; cv.height = 96;
  btn.appendChild(cv);
  const fake = sim.makeEntity(i, 0, false, ch.name, 0, 0);
  fake.ammo = ch.mag; fake.sinceShot = 9; fake.reloadT = 0; fake.muzzleT = 0;
  menuCharAnims.push({ cv, ctx: cv.getContext("2d"), e: fake, idx: i, locked });
  const info = document.createElement("div");
  info.innerHTML = "<div class='name'>" + ch.name + "</div>" +
    "<div class='weapon'>" + ch.weapon + " · 🔫" + ch.mag + "</div>" +
    "<div class='desc'>" + ch.desc + "<br>❤️ " + ch.hp + " · 🏃 " + Math.round(ch.speed / 10) + "</div>" +
    (locked ? "<div class='lock'>" + charLockText(ch, S.profile) + "</div>"
            : "<div class='arena-tag'>🏟️ " + mapById(ch.arena).name + "</div>");
  btn.appendChild(info);
  btn.onclick = () => { if (!locked) onPick(i); };
  return btn;
}
function mapCard(i, onPick) {
  const m = MAPS[i];
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "card" + (i === S.selMap ? " selected" : "");
  btn.setAttribute("aria-label", m.name);
  const cv = document.createElement("canvas");
  cv.width = 176; cv.height = 104;
  btn.appendChild(cv);
  menuMapAnims.push({ cv, ctx: cv.getContext("2d"), map: m, idx: i });
  const owner = charById(m.charId);
  const wonHere = (S.profile.winsByMap[m.id] || 0) >= 1;
  const info = document.createElement("div");
  info.innerHTML = "<div class='name'>" + m.name + "</div><div class='desc'>" + m.desc + "</div>" +
    "<div class='arena-tag'>" + (wonHere ? "✅ Ganada · " : "🏆 Gana aquí para ") +
    (wonHere ? owner.name : "desbloquear a " + owner.name) + "</div>";
  btn.appendChild(info);
  btn.onclick = () => onPick(i);
  return btn;
}
function openPicker(kind) {
  const picker = $("picker"), grid = $("picker-grid");
  if (!picker || !grid) return;
  $("picker-title").textContent = kind === "char" ? "Elige tu monigote" : "Elige escenario";
  grid.innerHTML = "";
  const animsBefore = { c: menuCharAnims.length, m: menuMapAnims.length };
  const pick = (i) => {
    if (kind === "char") S.selChar = i; else S.selMap = i;
    closePicker();
    refreshMenu();
  };
  const items = kind === "char" ? CHARACTERS : MAPS;
  items.forEach((_, i) => grid.appendChild(kind === "char" ? charCard(i, pick) : mapCard(i, pick)));
  picker.classList.remove("hidden");
  picker.dataset.animsBefore = JSON.stringify(animsBefore);
  try { drawMenuAnimations(performance.now() / 1000); } catch (e) { /* animación opcional */ }
}
function closePicker() {
  const picker = $("picker");
  if (!picker) return;
  picker.classList.add("hidden");
  try {
    const before = JSON.parse(picker.dataset.animsBefore || "{}");
    if (typeof before.c === "number") menuCharAnims.length = before.c;
    if (typeof before.m === "number") menuMapAnims.length = before.m;
  } catch (e) { /* sin animaciones que limpiar */ }
}

function refreshMenu() {
  buildMenuPixels();
  const lvl = profileLevel(S.profile);
  $("profile-level").textContent = "⭐ Nivel " + lvl;
  const cur = XP_LEVELS[Math.min(lvl, XP_LEVELS.length) - 1];
  const next = XP_LEVELS[lvl];
  $("xp-bar").style.width = next ? clamp(Math.round((S.profile.xp - cur) / (next - cur) * 100), 0, 100) + "%" : "100%";
  $("xp-text").textContent = next ? S.profile.xp + " / " + next + " XP" : S.profile.xp + " XP (máx)";

  if (!charUnlocked(CHARACTERS[S.selChar], S.profile)) S.selChar = 0;

  const charsEl = $("chars"), mapsEl = $("maps");
  charsEl.innerHTML = ""; mapsEl.innerHTML = "";
  menuCharAnims = []; menuMapAnims = []; menuLegendAnims = [];

  const charBtn = charCard(S.selChar, () => openPicker("char"));
  charBtn.classList.add("sel-card");
  const charHint = document.createElement("div");
  charHint.className = "change-hint"; charHint.textContent = "Cambiar monigote ▸";
  charBtn.appendChild(charHint);
  charsEl.appendChild(charBtn);

  const mapBtn = mapCard(S.selMap, () => openPicker("map"));
  mapBtn.classList.add("sel-card");
  const mapHint = document.createElement("div");
  mapHint.className = "change-hint"; mapHint.textContent = "Cambiar escenario ▸";
  mapBtn.appendChild(mapHint);
  mapsEl.appendChild(mapBtn);

  const closeBtn = $("picker-close");
  if (closeBtn) closeBtn.onclick = () => { closePicker(); try { drawMenuAnimations(performance.now() / 1000); } catch (e) { /* animación opcional */ } };

  const legend = $("power-legend");
  if (legend) {
    legend.innerHTML = "";
    for (const type of Object.keys(POWERUPS)) {
      const chip = document.createElement("div");
      chip.className = "legend-chip";
      chip.style.borderColor = POWERUPS[type].color;
      const cv = document.createElement("canvas");
      cv.width = 34; cv.height = 34;
      chip.appendChild(cv);
      const label = document.createElement("span");
      label.textContent = POWERUPS[type].label;
      chip.appendChild(label);
      legend.appendChild(chip);
      menuLegendAnims.push({ cv, ctx: cv.getContext("2d"), type });
    }
  }

  refreshSettings();
  document.querySelectorAll(".mode").forEach(b => {
    b.classList.toggle("selected", b.dataset.mode === S.mode);
    b.onclick = () => { S.mode = b.dataset.mode; refreshMenu(); };
  });

  try { drawMenuAnimations(performance.now() / 1000); } catch (e) { /* animación opcional */ }
}

function refreshSettings() {
  const prof = S.profile;
  if (!prof) return;
  Sound.setMuted(!prof.settings.sound);
  const statsEl = $("profile-stats");
  if (statsEl) {
    const st = prof.stats;
    const fav = favoriteCharId(prof);
    statsEl.textContent = "🎮 " + st.matches + " partidas · 🏆 " + st.wins +
      " victorias · 💀 " + st.kills + " eliminaciones · 🔥 racha " + st.curStreak +
      " (máx. " + st.bestStreak + ")" +
      (fav ? " · favorito: " + charById(fav).name : "");
  }
  document.querySelectorAll("[data-difficulty]").forEach(b => {
    b.classList.toggle("selected", b.dataset.difficulty === prof.settings.difficulty);
    b.onclick = () => {
      prof.settings.difficulty = b.dataset.difficulty;
      saveProfile(prof); refreshMenu();
    };
  });
  const soundBtn = $("btn-sound"), vibBtn = $("btn-vibrate");
  if (soundBtn) {
    soundBtn.textContent = prof.settings.sound ? "🔊 Sonido: sí" : "🔇 Sonido: no";
    soundBtn.classList.toggle("selected", prof.settings.sound);
    soundBtn.onclick = () => {
      prof.settings.sound = !prof.settings.sound;
      Sound.ensure(); Sound.setMuted(!prof.settings.sound);
      saveProfile(prof); refreshMenu();
    };
  }
  if (vibBtn) {
    vibBtn.textContent = prof.settings.vibrate ? "📳 Vibración: sí" : "📴 Vibración: no";
    vibBtn.classList.toggle("selected", prof.settings.vibrate);
    vibBtn.onclick = () => {
      prof.settings.vibrate = !prof.settings.vibrate;
      saveProfile(prof); refreshMenu();
      if (prof.settings.vibrate) vibrate(40);
    };
  }
  const cosEl = $("cosmetics");
  if (cosEl) {
    cosEl.innerHTML = "";
    for (const cos of COSMETICS) {
      const unlocked = cosmeticUnlocked(cos, prof);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cosmetic" + (prof.settings.cosmetic === cos.id ? " selected" : "") +
        (unlocked ? "" : " locked");
      btn.innerHTML = "<span class='cos-dot' style='background:" + cos.ring + "'></span>" +
        cos.name + (unlocked ? "" : " 🔒 Nv." + cos.level);
      btn.onclick = () => {
        if (!unlocked) return;
        prof.settings.cosmetic = cos.id;
        saveProfile(prof); refreshMenu();
      };
      cosEl.appendChild(btn);
    }
  }
}
function drawMenuAnimations(t) {
  if (S.screen !== "menu") return;
  for (const a of menuCharAnims) {
    const c = a.ctx, e = a.e, selected = a.idx === S.selChar;
    c.clearRect(0, 0, a.cv.width, a.cv.height);
    /* Pedestal con resplandor; el elegido brilla más. */
    const glow = c.createRadialGradient(52, 82, 2, 52, 82, 46);
    glow.addColorStop(0, selected ? "rgba(255,210,63,0.5)" : "rgba(139,124,196,0.28)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = glow;
    c.beginPath(); c.arc(52, 82, 46, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(10,6,20,0.5)";
    c.beginPath(); c.ellipse(52, 86, 30, 7, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = selected ? "#ffd23f" : "#574b8a"; c.lineWidth = 2;
    c.beginPath(); c.ellipse(52, 86, 30, 7, 0, 0, Math.PI * 2); c.stroke();
    if (selected) {
      /* Gira sobre sí mismo, anda en el sitio y salta de alegría. */
      e.angle = t * (Math.PI * 2 / 2.6);
      e.vx = Math.cos(e.angle) * 150; e.vy = Math.sin(e.angle) * 60;
      e.stepPhase = t * 2.6; e.walkT = t;
      e.muzzleT = (t % 2.6) > 2.35 ? 0.07 : 0;
    } else {
      e.angle = Math.PI / 2 + Math.sin(t * 0.9 + a.idx * 1.7) * 0.65;
      e.vx = 0; e.vy = 0; e.muzzleT = 0;
      e.walkT = t + a.idx;
    }
    const jump = selected ? Math.abs(Math.sin(t * 4.2)) * 11 : 0;
    c.save();
    if (a.locked) c.globalAlpha = 0.55;
    drawMonigote(c, e, 52, 76 - jump, 1.5);
    c.restore();
    if (a.locked) {
      c.font = "26px serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("🔒", 52, 34 + Math.sin(t * 2 + a.idx) * 2);
    }
  }

  for (const a of menuMapAnims) {
    const c = a.ctx, m = a.map, selected = a.idx === S.selMap;
    const W2 = a.cv.width, H2 = a.cv.height, cx = W2 / 2, cy = H2 / 2, R = 48;
    c.clearRect(0, 0, W2, H2);
    const bg = c.createRadialGradient(cx, cy, 4, cx, cy, 78);
    bg.addColorStop(0, selected ? "rgba(255,210,63,0.34)" : "rgba(87,75,138,0.3)");
    bg.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = bg; c.fillRect(0, 0, W2, H2);
    /* Arena viva: suelo, terreno real y círculo que respira. */
    c.save();
    c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.clip();
    c.fillStyle = m.groundA; c.fillRect(cx - R, cy - R, R * 2, R * 2);
    c.fillStyle = m.groundB;
    for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
      if ((gx + gy) % 2) c.fillRect(cx - R + gx * R / 2, cy - R + gy * R / 2, R / 2, R / 2);
    }
    const terrain = menuTerrain(m);
    if (terrain.canvas) {
      c.imageSmoothingEnabled = false;
      c.drawImage(terrain.canvas, cx - R, cy - R, R * 2, R * 2);
    }
    const ringR = R * (0.86 + Math.sin(t * 1.4 + a.idx) * 0.07);
    c.strokeStyle = "rgba(200,30,40,0.4)"; c.lineWidth = R - ringR;
    c.beginPath(); c.arc(cx, cy, (R + ringR) / 2, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = "#57e6ff"; c.lineWidth = 2; c.setLineDash([5, 4]);
    c.lineDashOffset = -t * 14;
    c.beginPath(); c.arc(cx, cy, ringR, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]);
    /* Pájaros cruzando la vista previa. */
    c.strokeStyle = "rgba(20,14,34,0.85)"; c.lineWidth = 2; c.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const bx = cx - R + ((t * (13 + i * 4) + i * 37 + a.idx * 19) % (R * 2 + 24)) - 12;
      const by = cy - 26 + i * 13 + Math.sin(t * 3 + i * 2) * 3;
      const flap = Math.sin(t * 16 + i * 2.4) * 4;
      c.beginPath();
      c.moveTo(bx - 7, by - flap); c.quadraticCurveTo(bx, by + 3, bx, by);
      c.quadraticCurveTo(bx, by + 3, bx + 7, by - flap);
      c.stroke();
    }
    c.restore();
    c.strokeStyle = selected ? "#ffd23f" : "#f4ead5";
    c.lineWidth = selected ? 3.5 : 2;
    c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();
    /* Su monigote, botando en la esquina de su arena. */
    const owner = charById(m.charId);
    const bob = Math.abs(Math.sin(t * 3.4 + a.idx * 1.3)) * 5;
    drawSprite(c, owner, cx + R - 12, cy + R - 2 - bob, 2.6, false, 1);
  }

  for (const a of menuLegendAnims) {
    const c = a.ctx;
    c.clearRect(0, 0, a.cv.width, a.cv.height);
    const bob = Math.sin(t * 3 + a.type.length) * 2;
    const halo = c.createRadialGradient(17, 17 + bob, 1, 17, 17 + bob, 16);
    halo.addColorStop(0, POWERUPS[a.type].color + "66");
    halo.addColorStop(1, POWERUPS[a.type].color + "00");
    c.fillStyle = halo;
    c.beginPath(); c.arc(17, 17 + bob, 16, 0, Math.PI * 2); c.fill();
    drawPowerupIcon(c, a.type, 17, 17 + bob, 25, t);
  }
}

function updateHud() {
  const p = S.player;
  const alive = S.entities.filter(e => e.alive).length;
  $("hud-alive").textContent = "👥 " + alive;
  $("hud-kills").textContent = "💀 " + p.kills;
  const remain = Math.max(0, MATCH_SECONDS - S.time);
  const mm = Math.floor(remain / 60), ss = Math.floor(remain % 60);
  $("hud-timer").textContent = mm + ":" + String(ss).padStart(2, "0");
  const hpPct = clamp(p.hp / p.maxHp * 100, 0, 100);
  const hpBar = $("hp-bar");
  hpBar.style.width = hpPct + "%";
  hpBar.className = hpPct <= 30 ? "low" : "";
  $("hp-text").textContent = Math.ceil(p.hp) + " / " + p.maxHp;
  /* Munición regenerativa: pips y aviso de regeneración. */
  const ammoEl = $("ammo");
  if (ammoEl) {
    const full = Math.floor(p.ammo);
    const regen = p.ammo < p.char.mag && p.sinceShot >= p.char.regenDelay && p.reloadT <= 0;
    if (p.reloadT > 0) {
      const done = Math.round((1 - p.reloadT / Math.max(0.01, p.reloadTotal)) * p.char.mag);
      ammoEl.textContent = "↻ RECARGA COMPLETA " + "▮".repeat(done) +
        "▯".repeat(Math.max(0, p.char.mag - done)) + " " + p.reloadT.toFixed(1) + "s";
      ammoEl.className = "full-reload";
    } else {
      ammoEl.textContent = "🔫 " + "▮".repeat(full) + "▯".repeat(Math.max(0, p.char.mag - full)) +
        " " + full + "/" + p.char.mag + (regen ? "  ⟳" : p.ammo < 1 ? "  ⏳" : "");
      ammoEl.className = p.ammo < 1 ? "reloading" : p.ammo <= 1.99 ? "low-ammo" : "";
    }
  }
  const fx = [];
  if (p.speedT > 0) fx.push("⚡ " + p.speedT.toFixed(0) + "s");
  if (p.shieldT > 0) fx.push("🛡️ " + p.shieldT.toFixed(0) + "s");
  if (p.buildT > 0) fx.push("🧱 " + p.buildT.toFixed(0) + "s");
  if (p.demoT > 0) fx.push("💥 " + p.demoT.toFixed(0) + "s");
  if (p.pierceT > 0) fx.push("🏹 " + p.pierceT.toFixed(0) + "s");
  if (p.doubleT > 0) fx.push("✌️ " + p.doubleT.toFixed(0) + "s");
  if (p.bounceT > 0) fx.push("🪃 " + p.bounceT.toFixed(0) + "s");
  if (p.grenade && GRENADES[p.grenade]) fx.push(GRENADES[p.grenade].icon + " " + GRENADES[p.grenade].name + " lista");
  fx.push(p.dashCd <= 0 ? "💨 esquiva lista" : "💨 " + p.dashCd.toFixed(1) + "s");
  $("effects").textContent = fx.join("  ");
  const shrinking = CIRCLE_PHASES.some(([a, b]) => S.time >= a - 5 && S.time < b);
  $("circle-warn").classList.toggle("hidden", !shrinking || !p.alive);
  const spec = $("spectate");
  spec.classList.toggle("hidden", p.alive);
  if (!p.alive) spec.textContent = p.respawnT > 0
    ? "💀 Reapareces en " + Math.ceil(p.respawnT) + "s · vidas restantes: " + p.lives
    : S.entities.some(e => e !== p && e.team === p.team && e.alive)
      ? "👀 Espectador: la cámara sigue a tu compañero"
      : "👀 Has caído: arrastra para mover la cámara y ver la partida";
  if (p.lives !== undefined && (S.livesPerPlayer || 1) > 1) {
    $("hp-text").textContent += "  ❤️×" + (p.lives + (p.alive ? 1 : 0));
  }
}

function showEnd() {
  const r = S.lastResult;
  $("hud").classList.add("hidden");
  $("end").classList.remove("hidden");
  $("end-title").textContent = r.won ? "🏆 ¡VICTORIA!" : "💀 Puesto #" + r.placement;
  $("end-stats").innerHTML =
    "Posición: <b>#" + r.placement + "</b><br>" +
    "Eliminaciones: <b>" + r.kills + "</b><br>" +
    "Experiencia ganada: <b>+" + r.xpGain + " XP</b> (nivel " + r.level + ")";
  $("end-unlocks").innerHTML = r.unlocks.join("<br>");
}
function toMenu() {
  endTutorial();
  if (online.active && typeof MonigotesNet !== "undefined") MonigotesNet.leave();
  online.active = false;
  S.screen = "menu";
  $("hud").classList.add("hidden");
  $("end").classList.add("hidden");
  $("menu").classList.remove("hidden");
  refreshMenu();
}
function lockLandscape() {
  try {
    const el = document.documentElement;
    const fs = el.requestFullscreen ? el.requestFullscreen() : Promise.resolve();
    Promise.resolve(fs).then(() => {
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock("landscape").catch(() => { /* el aviso CSS cubre */ });
      }
    }).catch(() => { /* sin pantalla completa: aviso CSS */ });
  } catch (e) { /* no soportado */ }
}
function play() {
  endTutorial();
  lockLandscape();
  online.active = false; online.awarded = false;
  $("menu").classList.add("hidden");
  $("end").classList.add("hidden");
  const lobby = $("lobby"); if (lobby) lobby.classList.add("hidden");
  $("hud").classList.remove("hidden");
  sim.startMatch({ mode: S.mode, mapIdx: S.selMap, charIdx: S.selChar,
    difficulty: S.profile.settings.difficulty, fx: true });
}

/* ---------- Tutorial guiado (local, sin XP) ---------- */
const tutorial = { active: false, free: false, step: 0, moved: 0, fireTime: 0,
  flags: {}, lastX: 0, lastY: 0, target: null, hadGrenade: false, done: false };
const TUTORIAL_STEPS = [
  { title: "🚶 Moverse",
    text: "Pulgar izquierdo y arrastra para moverte (en PC: WASD). A medio gas vas despacio y en silencio; a tope corres. Da una vuelta corta." },
  { title: "🎯 Apuntar y disparar",
    text: "Mantén y arrastra en la mitad derecha para apuntar y disparar dirigido (en PC: mantén el clic). Ojo: quieto apuntas fino, corriendo los disparos se dispersan." },
  { title: "⚡ Disparo rápido",
    text: "Toque corto en la mitad derecha (en PC: clic corto) = disparo rápido al enemigo visible más cercano. Pruébalo." },
  { title: "💨 Esquiva",
    text: "Doble toque en el lado izquierdo y arrastra: esquivas en esa dirección (en PC: Shift o espacio). Úsala para salir de un apuro; tarda 2 s en recargar." },
  { title: "⛏️ Cavar muros",
    text: "Pégate a un muro y dispara hacia él: cavas gratis y abres un boquete. Todo el escenario se destruye píxel a píxel, también a tiros desde lejos." },
  { title: "✨ Power-ups",
    text: "Te he dejado un power-up cerca: cógelo pasando por encima. Hay velocidad, escudo, curación, disparo doble, rebote, perforante, demoledor y disparos-muro." },
  { title: "📦 Caja y granada",
    text: "Cada minuto cae una caja en un sitio aleatorio. Te dejo una cerca: ábrela y tu próximo disparo será una granada. Hay 5 tipos: 💣 explosiva, 🧊 hielo, 🔥 fuego, ⚡ eléctrica y ✨ racimo. ¡Lánzala!" },
  { title: "🌀 Portales y movilidad",
    text: "Los portales morados teletransportan al otro extremo. Según la arena hay saltos, tirolinas y tubos. Ve al punto de movilidad más cercano y úsalo." },
  { title: "⭕ Círculo, ruido y pisadas",
    text: "El círculo se encoge y fuera recibes daño: muévete hacia dentro. Disparar y correr te delata como punto naranja en el minimapa enemigo; tus pisadas quedan marcadas en el suelo y la fauna asustada delata a quien pasa tras un muro.",
    info: true },
];
function tutorialFreeSpot(dist) {
  const p = S.player;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2 + 0.4;
    const x = p.x + Math.cos(a) * dist, y = p.y + Math.sin(a) * dist;
    if (Math.hypot(x, y) < ARENA_R - 60 && !solidAt(S.terrain, x, y)) return { x, y };
  }
  return { x: p.x + dist, y: p.y };
}
function tutorialSpotWithLos(dist) {
  const p = S.player;
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI * 2 + 0.3;
    const x = p.x + Math.cos(a) * dist, y = p.y + Math.sin(a) * dist;
    if (Math.hypot(x, y) < ARENA_R - 60 && !solidAt(S.terrain, x, y) &&
        hasLineOfSight(p.x, p.y, x, y, S.map, S.terrain)) return { x, y };
  }
  return tutorialFreeSpot(dist);
}
function tutorialEnterStep() {
  const p = S.player;
  tutorial.moved = 0; tutorial.fireTime = 0; tutorial.flags = {};
  tutorial.target = null; tutorial.hadGrenade = false;
  tutorial.lastX = p.x; tutorial.lastY = p.y;
  const step = tutorial.step;
  if (step === 2) { // bot diana visible y quieto para el toque rápido
    const bot = S.entities.find(e => e !== p && e.alive);
    if (bot) {
      const spot = tutorialSpotWithLos(260);
      bot.x = spot.x; bot.y = spot.y; bot.vx = 0; bot.vy = 0;
      bot.hp = bot.maxHp; bot.tutorialDummy = true;
      tutorial.target = { x: bot.x, y: bot.y, label: "enemigo diana 🎯" };
    }
  } else if (step === 5) { // power-up cerca
    const spot = tutorialFreeSpot(150);
    const pu = { type: "escudo", x: spot.x, y: spot.y, bob: 0 };
    S.powerups.push(pu); tutorial.target = pu;
  } else if (step === 6) { // caja aterrizada cerca
    const spot = tutorialFreeSpot(160);
    S.crate = { state: "landed", x: spot.x, y: spot.y, z: 0, t: 0, nextAt: S.time + 9999 };
    tutorial.target = S.crate;
  } else if (step === 7) { // movilidad más cercana
    p.portalCd = 0; p.mobilityCd = 0;
    const pts = [];
    if (S.features) {
      for (const q of S.features.portals) pts.push({ x: q.x, y: q.y, label: "portal 🌀" });
      for (const m of S.features.mobility) pts.push({ x: m.x, y: m.y, label: m.kind });
    }
    pts.sort((a, b) => dist2(p.x, p.y, a.x, a.y) - dist2(p.x, p.y, b.x, b.y));
    tutorial.target = pts[0] || null; // fijo: no se recalcula en este paso
    if (tutorial.target) {
      // Acercar al jugador a ~200u del punto en hueco libre con visión.
      for (let k = 0; k < 36; k++) {
        const a = (k / 36) * Math.PI * 2;
        const x = tutorial.target.x + Math.cos(a) * 200;
        const y = tutorial.target.y + Math.sin(a) * 200;
        if (Math.hypot(x, y) < ARENA_R - 60 && !solidAt(S.terrain, x, y)) {
          p.x = x; p.y = y; p.vx = 0; p.vy = 0;
          S.camX = x; S.camY = y;
          tutorial.lastX = x; tutorial.lastY = y;
          break;
        }
      }
    }
  }
  tutorialRender();
}
function tutorialRender() {
  const panel = $("tutorial-panel");
  if (!panel) return;
  panel.classList.toggle("hidden", !tutorial.active || tutorial.free);
  if (!tutorial.active || tutorial.free) return;
  const n = TUTORIAL_STEPS.length;
  if (tutorial.done) {
    $("tutorial-progress").textContent = "🎓 Tutorial completado";
    $("tutorial-title").textContent = "🏆 ¡Enhorabuena, ya sabes jugar!";
    $("tutorial-text").textContent = "Puedes seguir practicando aquí sin prisa o salir al menú y jugar en serio: solo, o creando una sala con amigos.";
    $("btn-tutorial-next").textContent = "Seguir practicando 🎯";
    $("btn-tutorial-next").classList.remove("hidden");
    $("btn-tutorial-skip").classList.add("hidden");
    return;
  }
  const st = TUTORIAL_STEPS[tutorial.step];
  $("tutorial-progress").textContent = "Paso " + (tutorial.step + 1) + " de " + n;
  $("tutorial-title").textContent = st.title;
  let extra = "";
  if (tutorial.target && S.player) {
    const dx = tutorial.target.x - S.player.x, dy = tutorial.target.y - S.player.y;
    const d = Math.round(Math.hypot(dx, dy));
    const arrows = ["➡️","↘️","⬇️","↙️","⬅️","↖️","⬆️","↗️"];
    const idx = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
    extra = "  " + arrows[idx] + " a " + d + " pasos" +
      (tutorial.target.label ? " (" + tutorial.target.label + ")" : "");
  }
  if (tutorial.step === 6 && tutorial.hadGrenade) extra = "  ¡Granada en mano! Dispara para lanzarla 💣";
  $("tutorial-text").textContent = st.text + extra;
  $("btn-tutorial-next").textContent = "Entendido ✓";
  $("btn-tutorial-next").classList.toggle("hidden", !st.info);
  $("btn-tutorial-skip").classList.remove("hidden");
}
function tutorialAdvance() {
  if (!tutorial.active || tutorial.done) return;
  for (const e of S.entities) e.tutorialDummy = false;
  tutorial.step++;
  Sound.sfx("pickup", 0);
  if (tutorial.step >= TUTORIAL_STEPS.length) { tutorial.done = true; tutorialRender(); }
  else tutorialEnterStep();
}
function startTutorial() {
  lockLandscape();
  online.active = false; online.awarded = false;
  $("menu").classList.add("hidden");
  $("end").classList.add("hidden");
  const lobby = $("lobby"); if (lobby) lobby.classList.add("hidden");
  $("hud").classList.remove("hidden");
  sim.startMatch({ mode: "solo", mapIdx: 0, charIdx: S.selChar,
    difficulty: "facil", botCount: 3, lives: 9, fx: true, tutorial: true });
  /* Arena pequeña: todos cerca del centro. */
  S.entities.forEach((e, i) => {
    const a = (i / Math.max(1, S.entities.length)) * Math.PI * 2;
    for (let r = 0; r < 500; r += 40) {
      const x = Math.cos(a) * (120 + r), y = Math.sin(a) * (120 + r);
      if (!solidAt(S.terrain, x, y)) { e.x = x; e.y = y; break; }
    }
    e.vx = 0; e.vy = 0;
  });
  if (S.player) { S.camX = S.player.x; S.camY = S.player.y; }
  tutorial.active = true; tutorial.free = false; tutorial.done = false; tutorial.step = 0;
  tutorialEnterStep();
}
function endTutorial() {
  tutorial.active = false; tutorial.free = false; tutorial.done = false;
  const panel = $("tutorial-panel");
  if (panel) panel.classList.add("hidden");
}
function tutorialObserveEvents(events) {
  if (!tutorial.active) return;
  for (const ev of events || []) {
    if (ev.t === "wallSmash" && S.player && ev.id === S.player.id) tutorial.flags.wallSmash = true;
    if (ev.t === "grenadeThrow") tutorial.flags.grenadeThrow = true;
  }
}
function tutorialUpdate(dt) {
  if (!tutorial.active || !S.player) return;
  const p = S.player;
  p.invulnT = Math.max(p.invulnT, 0.5); // no morir aprendiendo
  if (p.hp < p.maxHp * 0.5) p.hp = p.maxHp;
  if (tutorial.free || tutorial.done) return;
  tutorial.moved += Math.hypot(p.x - tutorial.lastX, p.y - tutorial.lastY);
  tutorial.lastX = p.x; tutorial.lastY = p.y;
  if (input.firing) tutorial.fireTime += dt;
  let ok = false;
  switch (tutorial.step) {
    case 0: ok = tutorial.moved > 200; break;
    case 1: ok = tutorial.fireTime > 0.45; break;
    case 2: ok = !!tutorial.flags.quick; break;
    case 3: ok = !!tutorial.flags.dash || p.dashT > 0; break;
    case 4: ok = !!tutorial.flags.wallSmash; break;
    case 5: ok = p.shieldT > 0 || (tutorial.target && !S.powerups.includes(tutorial.target)); break;
    case 6:
      if (p.grenade) tutorial.hadGrenade = true;
      ok = tutorial.hadGrenade && (!!tutorial.flags.grenadeThrow || !p.grenade);
      break;
    case 7: ok = p.portalCd > 0 || p.mobilityCd > 0 || !!p.transit; break;
    case 8: ok = false; break; // informativo: botón Entendido
  }
  if (ok) tutorialAdvance();
  else tutorialRender(); // refresca flecha/distancia
}

/* ---------- Entrada ---------- */
function setupInput() {
  canvas.addEventListener("pointerdown", ev => {
    Sound.ensure();
    if (S.screen !== "playing") return;
    canvas.setPointerCapture(ev.pointerId);
    if (ev.pointerType === "mouse") {
      input.mouseDown = true; input.mouseX = ev.clientX; input.mouseY = ev.clientY;
      input.mouseDownT = ev.timeStamp; input.mouseStartX = ev.clientX;
      input.mouseStartY = ev.clientY; input.mouseMoved = 0;
      return;
    }
    const joy = { id: ev.pointerId, ox: ev.clientX, oy: ev.clientY, x: ev.clientX, y: ev.clientY, t0: ev.timeStamp };
    if (S.player && !S.player.alive && !(S.player.respawnT > 0) &&
        !S.entities.some(e => e !== S.player && e.team === S.player.team && e.alive)) {
      input.camDrag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
      return;
    }
    if (ev.clientX < W / 2) {
      /* Doble toque = esquiva en la dirección en que muevas el
         segundo toque; si lo sueltas sin mover, en la de avance. */
      joy.dashSwipe = ev.timeStamp - input.lastMoveTapT < 340;
      input.lastMoveTapT = ev.timeStamp;
      input.joyMove = joy;
    }
    else { input.joyAim = null; input.pendingAim = joy; }
  });
  canvas.addEventListener("pointermove", ev => {
    if (ev.pointerType === "mouse") {
      input.mouseX = ev.clientX; input.mouseY = ev.clientY;
      if (input.mouseDown && ev.buttons === 0) input.mouseDown = false;
      if (input.mouseDown) {
        input.mouseMoved = Math.max(input.mouseMoved,
          Math.hypot(ev.clientX - input.mouseStartX, ev.clientY - input.mouseStartY));
      }
      return;
    }
    for (const joy of [input.joyMove, input.joyAim]) {
      if (joy && joy.id === ev.pointerId) { joy.x = ev.clientX; joy.y = ev.clientY; }
    }
    if (input.joyMove && input.joyMove.dashSwipe && input.joyMove.id === ev.pointerId) {
      const dx = ev.clientX - input.joyMove.ox, dy = ev.clientY - input.joyMove.oy;
      if (Math.hypot(dx, dy) > 24) {
        input.dashQueued = true; input.dashX = dx; input.dashY = dy;
        input.joyMove.dashSwipe = false;
      }
    }
    if (input.camDrag && input.camDrag.id === ev.pointerId) {
      const scale = W / VIEW_W;
      S.camX -= (ev.clientX - input.camDrag.x) / scale;
      S.camY -= (ev.clientY - input.camDrag.y) / scale;
      const cd = Math.hypot(S.camX, S.camY);
      if (cd > ARENA_R) { S.camX *= ARENA_R / cd; S.camY *= ARENA_R / cd; }
      input.camDrag.x = ev.clientX; input.camDrag.y = ev.clientY;
    }
    /* Arrastrar en la mitad derecha = joystick de apuntado al instante. */
    if (input.pendingAim && input.pendingAim.id === ev.pointerId) {
      const pa = input.pendingAim;
      pa.x = ev.clientX; pa.y = ev.clientY;
      if (Math.hypot(pa.x - pa.ox, pa.y - pa.oy) > TAP_MAX_PX) {
        input.joyAim = pa; input.pendingAim = null;
      }
    }
  });
  const release = ev => {
    if (ev.pointerType === "mouse") {
      if (input.mouseDown &&
          classifyTap(ev.timeStamp - input.mouseDownT, input.mouseMoved) === "tap") {
        input.quickShot = true; // clic corto = disparo rápido asistido
      }
      input.mouseDown = false;
      return;
    }
    if (input.camDrag && input.camDrag.id === ev.pointerId) input.camDrag = null;
    if (input.joyMove && input.joyMove.id === ev.pointerId) {
      if (input.joyMove.dashSwipe) { input.dashQueued = true; input.dashX = 0; input.dashY = 0; }
      input.joyMove = null;
    }
    if (input.joyAim && input.joyAim.id === ev.pointerId) input.joyAim = null;
    if (input.pendingAim && input.pendingAim.id === ev.pointerId) {
      const pa = input.pendingAim;
      const dist = Math.hypot(pa.x - pa.ox, pa.y - pa.oy);
      if (classifyTap(ev.timeStamp - pa.t0, dist) === "tap") input.quickShot = true;
      input.pendingAim = null;
    }
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("lostpointercapture", release);
  window.addEventListener("pointerup", release);
  window.addEventListener("mouseup", release);
  document.addEventListener("visibilitychange", () => { input.mouseDown = false; });
  window.addEventListener("pointercancel", release);
  window.addEventListener("blur", () => {
    input.joyMove = null; input.joyAim = null; input.pendingAim = null;
    input.mouseDown = false; input.keys = {};
  });

  window.addEventListener("keydown", ev => {
    Sound.ensure();
    const k = ev.key.toLowerCase();
    if ((k === "shift" || k === " ") && !input.keys[k] && S.screen === "playing") {
      input.dashQueued = true;
      if (k === " ") ev.preventDefault();
    }
    input.keys[k] = true;
  });
  window.addEventListener("keyup", ev => { input.keys[ev.key.toLowerCase()] = false; });

  $("btn-quit").onclick = toMenu;
  $("btn-play").onclick = () => { Sound.ensure(); play(); };
  const btnTut = $("btn-tutorial");
  if (btnTut) btnTut.onclick = () => { Sound.ensure(); startTutorial(); };
  const btnTutSkip = $("btn-tutorial-skip");
  if (btnTutSkip) btnTutSkip.onclick = () => tutorialAdvance();
  const btnTutExit = $("btn-tutorial-exit");
  if (btnTutExit) btnTutExit.onclick = () => toMenu();
  const btnTutNext = $("btn-tutorial-next");
  if (btnTutNext) btnTutNext.onclick = () => {
    if (tutorial.done) { tutorial.free = true; tutorialRender(); }
    else tutorialAdvance();
  };
  $("btn-again").onclick = () => {
    Sound.ensure();
    if (online.active && typeof MonigotesNet !== "undefined") MonigotesNet.rematch();
    else play();
  };
  $("btn-menu").onclick = toMenu;
}
function pollInput() {
  input.moveX = 0; input.moveY = 0; input.firing = false;
  input.aiming = false;
  if (input.joyMove) {
    const dx = input.joyMove.x - input.joyMove.ox, dy = input.joyMove.y - input.joyMove.oy;
    const len = Math.hypot(dx, dy);
    if (len > 10) {
      const k = Math.min(1, len / 48);
      input.moveX = dx / len * k; input.moveY = dy / len * k;
    }
  }
  if (input.joyAim) {
    const dx = input.joyAim.x - input.joyAim.ox, dy = input.joyAim.y - input.joyAim.oy;
    if (Math.hypot(dx, dy) > 16) {
      input.aimX = dx; input.aimY = dy; input.firing = true;
    }
    if (Math.hypot(dx, dy) > 8) {
      input.aimAngle = Math.atan2(dy, dx); input.aiming = true;
    }
  }
  if (input.pendingAim && performance.now() - input.pendingAim.t0 > TAP_MAX_MS) {
    input.joyAim = input.pendingAim; input.pendingAim = null;
  }
  if (input.pendingAim) {
    const dx = input.pendingAim.x - input.pendingAim.ox;
    const dy = input.pendingAim.y - input.pendingAim.oy;
    if (Math.hypot(dx, dy) > 8) {
      input.aimAngle = Math.atan2(dy, dx); input.aiming = true;
    }
  }
  /* Mantener el clic (o moverlo) = disparo dirigido; clic corto al
     soltar = disparo rápido. Sin retraso si arrastras. */
  if (input.mouseDown && S.player &&
      (performance.now() - input.mouseDownT > TAP_MAX_MS || input.mouseMoved > TAP_MAX_PX)) {
    input.aimX = input.mouseX - W / 2;
    input.aimY = input.mouseY - H / 2;
    input.firing = true;
  }
  if (input.mouseDown && S.player) {
    input.aimAngle = Math.atan2(input.mouseY - H / 2, input.mouseX - W / 2);
    input.aiming = true;
  }
  /* Teclado de movimiento. */
  let kx = 0, ky = 0;
  if (input.keys["a"] || input.keys["arrowleft"]) kx -= 1;
  if (input.keys["d"] || input.keys["arrowright"]) kx += 1;
  if (input.keys["w"] || input.keys["arrowup"]) ky -= 1;
  if (input.keys["s"] || input.keys["arrowdown"]) ky += 1;
  if (kx || ky) { input.moveX += kx; input.moveY += ky; }
  const len = Math.hypot(input.moveX, input.moveY);
  if (len > 1) { input.moveX /= len; input.moveY /= len; }
  const inp = {
    mx: input.moveX, my: input.moveY,
    aim: input.aiming ? input.aimAngle : null,
    firing: input.firing,
    quick: input.quickShot, dash: input.dashQueued, dashX: input.dashX, dashY: input.dashY,
  };
  if (tutorial.active && inp.quick) tutorial.flags.quick = true;
  if (tutorial.active && inp.dash) tutorial.flags.dash = true;
  input.quickShot = false; input.dashQueued = false; input.dashX = 0; input.dashY = 0;
  if (online.active) {
    if (typeof MonigotesNet !== "undefined") MonigotesNet.sendInput(inp);
    /* Predicción local mínima de la mirada para la línea de apuntado. */
    if (S.player && inp.aim !== null) S.player.angle = inp.aim;
  } else if (S.player) {
    sim.setInput(S.player.id, inp);
  }
}

/* ---------- Arranque ---------- */
/* ---------- Eventos de la simulación -> sonido/vibración ---------- */
function playEvents(events) {
  const focus = S.player ? sim.spectateTarget() : null;
  for (const ev of events || []) {
    if (ev.t === "sfx") {
      const dist = ev.x === null || !focus ? 0
        : Math.hypot(ev.x - focus.x, ev.y - focus.y);
      Sound.sfx(ev.name, dist, ev.charId);
    } else if (ev.t === "vibrate") {
      if (!online.active) vibrate(ev.pattern);
    } else if (ev.t === "death" && online.active) {
      const target = sim.entityById(ev.id);
      if (target) sim.spawnDeathFx(target, null);
    } else if (ev.t === "hit" && online.active) {
      sim.burst(ev.x, ev.y, "#ff5d5d", 14, 340);
      sim.burst(ev.x, ev.y, "#ffffff", 8, 260);
      if (ev.mine) sim.addLight(ev.x, ev.y, "#ffd23f", 90, 0.12, 0.5);
    } else if (ev.t === "grenadeBoom" && online.active) {
      sim.burst(ev.x, ev.y, ev.color || "#ff9d5c", 30, 420);
      sim.addLight(ev.x, ev.y, ev.color || "#ff9d5c", 240, 0.3, 0.7);
    } else if (ev.t === "wallSmash" && online.active) {
      sim.burst(ev.x, ev.y, "#ffd23f", 16, 280);
      sim.addLight(ev.x, ev.y, "#ffd23f", 150, 0.2, 0.6);
    }
  }
}
/* ---------- XP y resultados (perfil local) ---------- */
function awardResult(result, mapId, charIdx) {
  if (!result || S.xpAwarded) return;
  S.xpAwarded = true;
  const won = result.won, placement = result.placement, kills = result.kills;
  const xpGain = 20 + kills * 15 + Math.max(0, 16 - placement) * 4 + (won ? 60 : 0);
  const unlockedBefore = CHARACTERS.filter(c => charUnlocked(c, S.profile)).map(c => c.id);
  const levelBefore = profileLevel(S.profile);
  S.profile.xp += xpGain;
  S.profile.matches++;
  S.profile.kills += kills;
  const st = S.profile.stats;
  st.matches++; st.kills += kills;
  const charId = CHARACTERS[charIdx].id;
  st.charPlays[charId] = (st.charPlays[charId] || 0) + 1;
  if (won) {
    S.profile.wins++; st.wins++; st.curStreak++;
    st.bestStreak = Math.max(st.bestStreak, st.curStreak);
    S.profile.winsByMap[mapId] = (S.profile.winsByMap[mapId] || 0) + 1;
  } else st.curStreak = 0;
  Sound.sfx(won ? "win" : "lose", 0);
  saveProfile(S.profile);
  const levelAfter = profileLevel(S.profile);
  const unlocks = [];
  for (const c of CHARACTERS) {
    if (!unlockedBefore.includes(c.id) && charUnlocked(c, S.profile)) {
      unlocks.push("🧍 ¡Nuevo monigote desbloqueado: " + c.name + "!");
    }
  }
  if (won) {
    const arenaChar = charById(mapById(mapId).charId);
    if (arenaChar && !charUnlocked(arenaChar, S.profile)) {
      unlocks.push("🏆 Victoria en " + mapById(mapId).name +
        ": ya cumples ese requisito para " + arenaChar.name +
        " (falta nivel " + arenaChar.unlockLevel + ").");
    }
  }
  if (levelAfter > levelBefore && !unlocks.length) {
    unlocks.push("⭐ ¡Nivel " + levelAfter + "! Recuerda: cada monigote pide nivel + ganar en su arena.");
  }
  S.lastResult = { won, placement, kills, xpGain, unlocks, level: levelAfter };
  S.screen = "end";
  if (typeof document !== "undefined") showEnd();
}
/* ---------- Cliente multijugador (lo usa net.js) ---------- */
function startOnlineMatch(config, youId, players) {
  endTutorial();
  online.active = true; online.youId = youId; online.awarded = false;
  sim.startMatch({
    mode: config.mode, mapIdx: config.mapIdx, difficulty: config.difficulty,
    players: (players || []).map(p => ({ id: p.id, name: p.name, charIdx: p.charIdx, team: p.team })),
    botCount: config.botCount, lives: config.lives,
    viewerId: youId, online: true, fx: true,
  });
  $("menu").classList.add("hidden");
  $("end").classList.add("hidden");
  const lobby = $("lobby"); if (lobby) lobby.classList.add("hidden");
  $("hud").classList.remove("hidden");
}
function applySnapshot(snap) {
  if (!online.active || !snap) return;
  online.lastSnapAt = performance.now();
  S.time = snap.time; S.circleR = snap.circleR;
  const snapIds = new Set((snap.entities || []).map(se => se.id));
  S.entities = S.entities.filter(e => snapIds.has(e.id) || e.id === online.youId);
  for (const se of snap.entities || []) {
    let e = sim.entityById(se.id);
    if (!e) {
      e = sim.makeEntity(se.charIdx, se.team, se.id === online.youId, se.name, se.x, se.y, se.id, se.human);
      S.entities.push(e);
      if (se.id === online.youId) S.player = e;
    }
    const jump = Math.hypot(se.x - e.x, se.y - e.y) > 320;
    e.tx = se.x; e.ty = se.y;
    if (jump || !e.alive && se.alive) { e.x = se.x; e.y = se.y; }
    e.vx = se.vx; e.vy = se.vy; e.angle = se.angle;
    e.hp = se.hp; e.maxHp = se.maxHp; e.ammo = se.ammo; e.kills = se.kills;
    e.alive = se.alive; e.hidden = se.hidden; e.human = se.human;
    e.connected = se.connected; e.team = se.team; e.name = se.name;
    e.shieldT = se.shieldT; e.speedT = se.speedT; e.buildT = se.buildT;
    e.demoT = se.demoT; e.pierceT = se.pierceT; e.doubleT = se.doubleT;
    e.bounceT = se.bounceT; e.reloadT = se.reloadT; e.reloadTotal = se.reloadTotal;
    e.dashCd = se.dashCd; e.wallSmashCd = se.wallSmashCd; e.smashT = se.smashT;
    e.noiseT = se.noiseT || 0; e.lives = se.lives; e.respawnT = se.respawnT; e.invulnT = se.invulnT; e.grenade = se.grenade;
    e.muzzleT = se.muzzleT; e.hurtT = se.hurtT; e.z = se.z;
    e.transit = se.transit ? { kind: se.transit.kind } : null;
    if (e.charIdx !== se.charIdx) { e.charIdx = se.charIdx; e.char = CHARACTERS[se.charIdx]; }
  }
  S.bullets = (snap.bullets || []).map(b => ({ ...b, owner: null }));
  S.powerups = snap.powerups || [];
  if (snap.crate) S.crate = snap.crate;
  if (snap.critters) {
    S.critters = snap.critters.map(c => ({ ...c, vx: 0, vy: 0, hx: c.x, hy: c.y, t: 0 }));
  }
  if (snap.killFeed) S.killFeed = snap.killFeed.map(k => ({ ...k, mine: false, mate: false }));
  S.banner = snap.banner || null;
  for (const c of snap.terrainChanges || []) applyTerrainChange(S.terrain, c[0], c[1], c[2]);
  playEvents(snap.events);
  if (snap.ended && !online.awarded) {
    online.awarded = true;
    const mine = (snap.results || []).find(r => r.id === online.youId);
    if (mine) awardResult(mine, S.map.id, S.player.charIdx);
  }
}
/* FX locales cuando el servidor manda (online): partículas, luces,
   cámara, niebla e interpolación de entidades. */
function clientFxUpdate(dt) {
  for (const e of S.entities) {
    if ((e.prevZ || 0) > 0.25 && (e.z || 0) < 0.05) e.landT = 0.18;
    e.prevZ = e.z || 0;
    e.landT = Math.max(0, (e.landT || 0) - dt);
    if (e.tx !== undefined && e.alive) {
      const k = Math.min(1, dt * 14);
      e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k;
      e.walkT += Math.hypot(e.vx, e.vy) * dt * 0.055;
    }
  }
  for (const b of S.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
  for (let i = S.particles.length - 1; i >= 0; i--) {
    const p = S.particles[i];
    p.life -= dt; p.vy += (p.grav || 0) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.life <= 0) S.particles.splice(i, 1);
  }
  for (let i = S.lights.length - 1; i >= 0; i--) {
    S.lights[i].life -= dt;
    if (S.lights[i].life <= 0) S.lights.splice(i, 1);
  }
  sim.updateDeathFx(dt);
  for (let i = S.flashes.length - 1; i >= 0; i--) {
    S.flashes[i].life -= dt;
    if (S.flashes[i].life <= 0) S.flashes.splice(i, 1);
  }
  for (let i = S.pickupFx.length - 1; i >= 0; i--) {
    S.pickupFx[i].life -= dt;
    if (S.pickupFx[i].life <= 0) S.pickupFx.splice(i, 1);
  }
  if (S.screenFlash) {
    S.screenFlash.life -= dt;
    if (S.screenFlash.life <= 0) S.screenFlash = null;
  }
  S.fogTimer -= dt;
  if (S.fogTimer <= 0 && S.player) {
    S.fogTimer = 0.55;
    const viewer = sim.spectateTarget();
    S.fogMemory.push({ x: viewer.x, y: viewer.y, t: 1.6 });
    if (S.fogMemory.length > 3) S.fogMemory.shift();
  }
  for (let i = S.fogMemory.length - 1; i >= 0; i--) {
    S.fogMemory[i].t -= dt;
    if (S.fogMemory[i].t <= 0) S.fogMemory.splice(i, 1);
  }
  const freeCam = S.player && !S.player.alive && !(S.player.respawnT > 0) &&
    !S.entities.some(e => e !== S.player && e.team === S.player.team && e.alive);
  if (!freeCam) {
    const focus = S.focusHold || sim.spectateTarget();
    S.camX += (focus.x - S.camX) * Math.min(1, dt * 6);
    S.camY += (focus.y - S.camY) * Math.min(1, dt * 6);
  }
  S.shake = Math.max(0, S.shake - dt * 26);
  Sound.updateMusic(S.screen === "playing" && S.map ? S.map.id : "menu");
}
const MonigotesGame = {
  getSelection() {
    return { charIdx: S.selChar, mapIdx: S.selMap, mode: S.mode,
      difficulty: S.profile ? S.profile.settings.difficulty : "normal" };
  },
  isCharUnlocked(i) { return S.profile && charUnlocked(CHARACTERS[i], S.profile); },
  startOnlineMatch, applySnapshot,
  onOnlineEnd(results) {
    if (!online.awarded) {
      online.awarded = true;
      const mine = (results || []).find(r => r.id === online.youId);
      if (mine) awardResult(mine, S.map.id, S.player.charIdx);
    }
  },
  backToLobby() {
    S.screen = "menu";
    $("hud").classList.add("hidden");
    $("end").classList.add("hidden");
    $("menu").classList.remove("hidden");
    const lobby = $("lobby"); if (lobby) lobby.classList.remove("hidden");
  },
  showMenu: toMenu,
  setOnlineStatus(msg) {
    const el = typeof document !== "undefined" && document.getElementById("net-status");
    if (el) el.textContent = msg || "";
  },
};
if (typeof window !== "undefined") window.MonigotesGame = MonigotesGame;

/* ---------- Arranque ---------- */
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.imageSmoothingEnabled = false;
}
function init() {
  canvas = $("game"); ctx = canvas.getContext("2d");
  minimap = $("minimap"); mmCtx = minimap.getContext("2d");
  S.profile = loadProfile();
  Sound.setMuted(!S.profile.settings.sound);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* sin offline */ });
  }
  resize();
  window.addEventListener("resize", resize);
  setupInput();
  document.addEventListener("pointerdown", () => Sound.ensure(), { passive: true });
  refreshMenu();
  if (typeof MonigotesNet !== "undefined") MonigotesNet.init();
  let last = performance.now();
  const frame = now => {
    sim.noteFrameTime(now - last);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (S.screen === "playing") {
      pollInput();
      if (online.active) clientFxUpdate(dt);
      else {
        sim.update(dt);
        const evs = sim.drainEvents();
        tutorialObserveEvents(evs);
        playEvents(evs);
        tutorialUpdate(dt);
        if (S.ended && S.lastResult && !tutorial.active) awardResult(S.lastResult, S.map.id, S.selChar);
      }
      updateHud();
    }
    Sound.updateMusic(S.screen === "playing" && S.map ? S.map.id : "menu");
    if (S.screen === "menu") drawMenuAnimations(now / 1000);
    else render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = Object.assign({}, Sim, {
    normalizeProfile, profileLevel, charUnlocked, charLockText, charById, mapById,
    favoriteCharId, Sound, WEAPON_SOUND_IDS, vibrate, aimLineColors,
    S, sim, MonigotesGame, awardResult, tutorial, TUTORIAL_STEPS, startTutorial, tutorialUpdate, tutorialAdvance, tutorialObserveEvents, endTutorial,
    makeEntity: sim.makeEntity, updateAmmo: sim.updateAmmo, shoot: sim.shoot,
    tryWallSmash: sim.tryWallSmash, tryDash: sim.tryDash, damage: sim.damage,
    applyPowerup: sim.applyPowerup, burstDps: sim.burstDps,
    sustainedDps: sim.sustainedDps, emptySustainedDps: sim.emptySustainedDps,
    fullReloadTime: sim.fullReloadTime, firstBulletWait: sim.firstBulletWait,
    spreadFor: sim.spreadFor, classifyTap: sim.classifyTap,
    stepVelocity: sim.stepVelocity, critterFleeRadius: sim.critterFleeRadius,
    updateCritters: sim.updateCritters, particleBudget: sim.particleBudget,
    lightBudget: sim.lightBudget, noteFrameTime: sim.noteFrameTime,
    addParticle: sim.addParticle, addLight: sim.addLight, addSparks: sim.addSparks,
    burst: sim.burst, spawnDeathFx: sim.spawnDeathFx, updateDeathFx: sim.updateDeathFx,
    startTransit: sim.startTransit, updateTransit: sim.updateTransit,
    checkFeatures: sim.checkFeatures, updateCrate: sim.updateCrate,
    startMatch: cfg => sim.startMatch(cfg), update: dt => sim.update(dt),
    cosmeticById, cosmeticUnlocked,
  });
}
