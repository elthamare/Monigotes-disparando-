"use strict";
/* ============================================================
   MONIGOTES DISPARANDO — v1 web (solo/dúos contra bots)
   HTML/CSS/JS vanilla, sin dependencias. Pensado para GitHub Pages.
   Roadmap: salas online con amigos, dúos online, app Android.
   La lógica pura (geometría) se exporta para tests en Node.
   ============================================================ */

/* ---------- Constantes de partida ---------- */
const ARENA_R = 900;              // radio inicial del escenario circular
const MATCH_SECONDS = 180;        // partidas frenéticas de ~3 minutos
const PLAYER_R = 18;              // radio de colisión de cada monigote
const VIEW_W = 980;               // ancho de mundo visible (cámara)
const AUTO_FIRE_FACTOR = 0.65;    // fuego asistido: cadencia menor que a mano
const XP_LEVELS = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500]; // XP acumulada por nivel

/* Fases del círculo: [segundo en que empieza a encoger, segundo en que para, radio final] */
const CIRCLE_PHASES = [
  [35, 60, 0.68],
  [85, 110, 0.42],
  [130, 155, 0.20],
  [165, 178, 0.07],
];

/* ---------- Personajes (pixel art dibujado por código) ----------
   Cada sprite: filas de píxeles, letra = color de la paleta, '.' = transparente. */
const CHARACTERS = [
  {
    id: "vaquero", name: "El Vaquero", weapon: "Revólver", unlockLevel: 1,
    desc: "Equilibrado en todo. El clásico del oeste.",
    hp: 100, speed: 215, fireRate: 3.2, dmg: 13, bulletSpeed: 640, spread: 0.035, pellets: 1, range: 560,
    bulletColor: "#ffd23f",
    palette: { H: "#8a5a2b", S: "#f2c184", C: "#b33a3a", P: "#3a4a8a", B: "#4a2f18", G: "#d9d9d9" },
    sprite: [
      "...HHHHHH...",
      "..HHHHHHHH..",
      ".HHHHHHHHHH.",
      "...SSSSSS...",
      "...S.SS.S...",
      "...SSSSSS...",
      "..CCCCCCCC..",
      ".SCCCCCCCCS.",
      ".S.CCCCCC.G.",
      "...PPPPPP...",
      "...PP..PP...",
      "...PP..PP...",
      "..BBB..BBB..",
    ],
  },
  {
    id: "robot", name: "Robo-Tanque", weapon: "Escopeta de chatarra", unlockLevel: 1,
    desc: "Lento y duro de pelar. De cerca, devastador.",
    hp: 165, speed: 165, fireRate: 1.15, dmg: 9, bulletSpeed: 560, spread: 0.16, pellets: 5, range: 380,
    bulletColor: "#ff9d5c",
    palette: { M: "#9aa7b8", D: "#4c5a6e", E: "#57e6ff", R: "#ff5d5d", B: "#2e3745" },
    sprite: [
      ".....RR.....",
      ".....MM.....",
      "..MMMMMMMM..",
      "..MEE..EEM..",
      "..MMMMMMMM..",
      "...DDDDDD...",
      ".MMMMMMMMMM.",
      ".MDMDDDDMDM.",
      ".M.MDDDDM.M.",
      "...DDDDDD...",
      "...DD..DD...",
      "...DD..DD...",
      "..BBB..BBB..",
    ],
  },
  {
    id: "ninja", name: "Ninja Veloz", weapon: "Shurikens", unlockLevel: 2,
    desc: "Rapidísimo y frágil. Entra, pincha y desaparece.",
    hp: 75, speed: 285, fireRate: 5.2, dmg: 8, bulletSpeed: 720, spread: 0.05, pellets: 1, range: 500,
    bulletColor: "#c9f2ff",
    palette: { N: "#23233a", S: "#f2c184", R: "#ff5d5d", W: "#e8e8f2" },
    sprite: [
      "...NNNNNN...",
      "..NNNNNNNN.R",
      "..NSSSSSSN..",
      "..NS.NN.SN..",
      "..NNNNNNNN..",
      "...NNNNNN...",
      "..NNNNNNNN..",
      ".SNNRRRRNNS.",
      ".S.NNNNNN...",
      "...NN..NN...",
      "...NN..NN...",
      "..NN....NN..",
      ".WWW....WWW.",
    ],
  },
  {
    id: "astronauta", name: "La Astronauta", weapon: "Rifle de plasma", unlockLevel: 3,
    desc: "Disparo lento y potente. Un impacto se nota.",
    hp: 110, speed: 195, fireRate: 1.5, dmg: 30, bulletSpeed: 820, spread: 0.012, pellets: 1, range: 680,
    bulletColor: "#8be9c9",
    palette: { W: "#eef1f6", V: "#2b6cb0", O: "#ff8c42", D: "#8a97a8" },
    sprite: [
      "...WWWWWW...",
      "..WWVVVVWW..",
      "..WVWWWWVW..",
      "..WWVVVVWW..",
      "...WWWWWW...",
      "..WWOOOO WW.".replace(" ", "W"),
      ".WWWWWWWWWW.",
      ".WW.WWWW.WW.",
      "....WWWW....",
      "...WW..WW...",
      "...WW..WW...",
      "...WW..WW...",
      "..DDD..DDD..",
    ],
  },
];

/* ---------- Escenarios circulares ----------
   Muros: rects {x,y,w,h} y círculos {x,y,r}. Coordenadas relativas al centro (0,0). */
const MAPS = [
  {
    id: "desierto", name: "Cañón del Desierto", unlockLevel: 1,
    desc: "Rocas y muros de adobe. Emboscadas entre cañones.",
    groundA: "#d9a45c", groundB: "#cf9750", wall: "#9c5b33", wallTop: "#b87244", rock: "#8a6a4a", deco: "#b57f45",
    rects: [
      { x: -420, y: -90, w: 240, h: 44 }, { x: 180, y: -90, w: 240, h: 44 },
      { x: -90, y: -460, w: 44, h: 220 }, { x: 46, y: 240, w: 44, h: 220 },
      { x: -560, y: 300, w: 180, h: 40 }, { x: 380, y: -420, w: 180, h: 40 },
      { x: -180, y: 60, w: 40, h: 160 }, { x: 140, y: -220, w: 40, h: 160 },
    ],
    circles: [
      { x: 0, y: 0, r: 62 }, { x: -330, y: -330, r: 48 }, { x: 340, y: 330, r: 48 },
      { x: -340, y: 350, r: 42 }, { x: 350, y: -350, r: 42 }, { x: 0, y: 520, r: 40 }, { x: 0, y: -560, r: 40 },
    ],
  },
  {
    id: "estacion", name: "Estación Orbital", unlockLevel: 1,
    desc: "Pasillos y mamparos de metal. Cuidado con las esquinas.",
    groundA: "#3d4a63", groundB: "#36435a", wall: "#6e7f9e", wallTop: "#93a7c9", rock: "#55677f", deco: "#2e3a4f",
    rects: [
      { x: -300, y: -300, w: 200, h: 40 }, { x: 100, y: -300, w: 200, h: 40 },
      { x: -300, y: 260, w: 200, h: 40 }, { x: 100, y: 260, w: 200, h: 40 },
      { x: -300, y: -260, w: 40, h: 200 }, { x: 260, y: -260, w: 40, h: 200 },
      { x: -300, y: 60, w: 40, h: 200 }, { x: 260, y: 60, w: 40, h: 200 },
      { x: -70, y: -70, w: 140, h: 36 }, { x: -70, y: 34, w: 140, h: 36 },
      { x: -620, y: -20, w: 160, h: 40 }, { x: 460, y: -20, w: 160, h: 40 },
    ],
    circles: [
      { x: -480, y: -480, r: 44 }, { x: 480, y: 480, r: 44 },
      { x: -480, y: 480, r: 44 }, { x: 480, y: -480, r: 44 },
    ],
  },
  {
    id: "bosque", name: "Bosque Encantado", unlockLevel: 2,
    desc: "Árboles por todas partes. La invisibilidad brilla aquí.",
    groundA: "#3f7a3a", groundB: "#386e34", wall: "#6b4a2a", wallTop: "#8a6238", rock: "#2e5c2a", deco: "#2f612c",
    rects: [
      { x: -200, y: -40, w: 400, h: 34 }, { x: -17, y: -420, w: 34, h: 200 },
      { x: -17, y: 220, w: 34, h: 200 }, { x: -560, y: -360, w: 150, h: 34 },
      { x: 410, y: 330, w: 150, h: 34 },
    ],
    circles: [
      { x: -140, y: -180, r: 46 }, { x: 150, y: 170, r: 46 }, { x: -150, y: 180, r: 40 },
      { x: 160, y: -170, r: 40 }, { x: -430, y: 60, r: 52 }, { x: 440, y: -70, r: 52 },
      { x: -60, y: -560, r: 44 }, { x: 70, y: 560, r: 44 }, { x: -600, y: -160, r: 40 },
      { x: 610, y: 180, r: 40 }, { x: -330, y: 470, r: 42 }, { x: 340, y: -480, r: 42 },
    ],
  },
];

const POWERUPS = {
  velocidad:    { icon: "⚡", color: "#ffd23f", label: "Velocidad" },
  escudo:       { icon: "🛡️", color: "#57e6ff", label: "Escudo" },
  curacion:     { icon: "❤️", color: "#ff5d5d", label: "Curación" },
  invisibilidad:{ icon: "👻", color: "#c9b8ff", label: "Invisibilidad" },
};
const BOT_NAMES = ["Paco", "Lola", "Tito", "Nora", "Berto", "Mila", "Rulo", "Susi",
  "Coco", "Fina", "Gus", "Tina", "Bolo", "Rita", "Nico", "Pepa"];

/* ---------- Geometría pura (con tests en Node) ---------- */
function dist2(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function pointInRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}
function segmentIntersectsCircle(x1, y1, x2, y2, cx, cy, cr) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((cx - x1) * dx + (cy - y1) * dy) / len2;
  t = clamp(t, 0, 1);
  return dist2(x1 + t * dx, y1 + t * dy, cx, cy) <= cr * cr;
}
function segmentsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}
function segmentIntersectsRect(x1, y1, x2, y2, r) {
  if (pointInRect(x1, y1, r) || pointInRect(x2, y2, r)) return true;
  const x3 = r.x + r.w, y3 = r.y + r.h;
  return segmentsCross(x1, y1, x2, y2, r.x, r.y, x3, r.y) ||
         segmentsCross(x1, y1, x2, y2, x3, r.y, x3, y3) ||
         segmentsCross(x1, y1, x2, y2, x3, y3, r.x, y3) ||
         segmentsCross(x1, y1, x2, y2, r.x, y3, r.x, r.y);
}
/* Línea de visión real: true si ningún muro corta el segmento a-b. */
function hasLineOfSight(ax, ay, bx, by, map) {
  for (const r of map.rects) if (segmentIntersectsRect(ax, ay, bx, by, r)) return false;
  for (const c of map.circles) if (segmentIntersectsCircle(ax, ay, bx, by, c.x, c.y, c.r)) return false;
  return true;
}
/* Radio del círculo seguro en el segundo t de partida. */
function circleRadiusAt(t) {
  let r = ARENA_R;
  for (const [start, end, frac] of CIRCLE_PHASES) {
    const target = ARENA_R * frac;
    if (t <= start) break;
    if (t >= end) { r = target; continue; }
    const k = (t - start) / (end - start);
    return r + (target - r) * k;
  }
  return r;
}
function levelForXp(xp) {
  let lvl = 1;
  for (let i = 0; i < XP_LEVELS.length; i++) if (xp >= XP_LEVELS[i]) lvl = i + 1;
  return lvl;
}

/* ---------- Perfil y progresión (localStorage) ---------- */
const PROFILE_KEY = "monigotes-disparando-perfil";
function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return Object.assign({ xp: 0, wins: 0, matches: 0, kills: 0 }, JSON.parse(raw));
  } catch (e) { /* almacenamiento no disponible: se juega sin guardar */ }
  return { xp: 0, wins: 0, matches: 0, kills: 0 };
}
function saveProfile(p) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) { /* sin guardar */ }
}

/* ---------- Estado del juego ---------- */
const S = {
  screen: "menu",            // menu | playing | end
  profile: null,
  selChar: 0, selMap: 0, mode: "solo",
  map: null, entities: [], bullets: [], powerups: [], particles: [], flashes: [],
  player: null, time: 0, circleR: ARENA_R, powerTimer: 0, endTimer: -1, xpAwarded: false,
  camX: 0, camY: 0, shake: 0,
};
const input = {
  moveX: 0, moveY: 0, aimX: 0, aimY: 0, firing: false, auto: false,
  keys: {}, mouseX: 0, mouseY: 0, mouseDown: false,
  joyMove: null, joyAim: null, // {id, ox, oy, x, y} joysticks flotantes
};

function rand(a, b) { return a + Math.random() * (b - a); }
function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function makeEntity(charIdx, team, isPlayer, name, x, y) {
  const c = CHARACTERS[charIdx];
  return {
    char: c, charIdx, team, isPlayer, name, x, y, vx: 0, vy: 0, r: PLAYER_R,
    hp: c.hp, maxHp: c.hp, angle: rand(0, Math.PI * 2), fireCd: rand(0.2, 0.8),
    alive: true, kills: 0, speedT: 0, shieldT: 0, invisT: 0, hurtT: 0, walkT: rand(0, 9),
    ai: { tx: x, ty: y, retarget: 0, strafeDir: 1, strafeT: 0, react: rand(0.25, 0.6), seenX: null, seenY: null, seenT: 0 },
  };
}

function insideWall(x, y, map, pad) {
  for (const r of map.rects) {
    if (x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad) return true;
  }
  for (const c of map.circles) if (dist2(x, y, c.x, c.y) < (c.r + pad) * (c.r + pad)) return true;
  return false;
}
function freePoint(map, maxR) {
  for (let i = 0; i < 60; i++) {
    const a = rand(0, Math.PI * 2), d = Math.sqrt(Math.random()) * maxR;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (!insideWall(x, y, map, 30)) return { x, y };
  }
  return { x: 0, y: -maxR * 0.5 };
}

function startMatch() {
  S.map = MAPS[S.selMap];
  S.entities = []; S.bullets = []; S.powerups = []; S.particles = []; S.flashes = [];
  S.time = 0; S.circleR = ARENA_R; S.powerTimer = 0; S.endTimer = -1; S.xpAwarded = false;

  const total = S.mode === "duos" ? 16 : 15; // dúos: 8 parejas
  const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
  for (let i = 0; i < total; i++) {
    const a = (i / total) * Math.PI * 2 + rand(-0.08, 0.08);
    const d = ARENA_R * rand(0.62, 0.8);
    let x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (insideWall(x, y, S.map, PLAYER_R + 6)) { const p = freePoint(S.map, ARENA_R * 0.8); x = p.x; y = p.y; }
    const team = S.mode === "duos" ? Math.floor(i / 2) : i;
    const isPlayer = i === 0;
    const charIdx = isPlayer ? S.selChar : Math.floor(Math.random() * CHARACTERS.length);
    const e = makeEntity(charIdx, team, isPlayer, isPlayer ? "TÚ" : names[i - 1] || "Bot", x, y);
    S.entities.push(e);
    if (isPlayer) S.player = e;
  }
  for (let i = 0; i < 8; i++) spawnPowerup();
  S.camX = S.player.x; S.camY = S.player.y;
  S.screen = "playing";
}

function spawnPowerup() {
  const types = Object.keys(POWERUPS);
  const p = freePoint(S.map, Math.max(120, S.circleR * 0.92));
  S.powerups.push({ type: choice(types), x: p.x, y: p.y, bob: rand(0, 9) });
}

function applyPowerup(e, type) {
  if (type === "velocidad") e.speedT = 6;
  else if (type === "escudo") e.shieldT = 8;
  else if (type === "invisibilidad") e.invisT = 4;
  else if (type === "curacion") e.hp = Math.min(e.maxHp, e.hp + 45);
  burst(e.x, e.y, POWERUPS[type].color, 10);
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), v = rand(40, 190);
    S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.25, 0.6), color, size: rand(3, 6) });
  }
}

/* ---------- Combate ---------- */
function visibleEnemies(e, maxDist) {
  const out = [];
  for (const o of S.entities) {
    if (!o.alive || o.team === e.team || o.invisT > 0) continue;
    const d2 = dist2(e.x, e.y, o.x, o.y);
    if (d2 > maxDist * maxDist) continue;
    if (hasLineOfSight(e.x, e.y, o.x, o.y, S.map)) out.push({ e: o, d: Math.sqrt(d2) });
  }
  return out.sort((a, b) => a.d - b.d);
}

function shoot(e, angle, rateFactor) {
  const c = e.char;
  if (e.fireCd > 0) return;
  e.fireCd = 1 / (c.fireRate * (rateFactor || 1));
  e.angle = angle;
  e.invisT = 0; // disparar rompe la invisibilidad
  for (let i = 0; i < c.pellets; i++) {
    const a = angle + rand(-c.spread, c.spread) + (c.pellets > 1 ? (i - (c.pellets - 1) / 2) * 0.07 : 0);
    S.bullets.push({
      x: e.x + Math.cos(angle) * (e.r + 6), y: e.y + Math.sin(angle) * (e.r + 6),
      vx: Math.cos(a) * c.bulletSpeed, vy: Math.sin(a) * c.bulletSpeed,
      dmg: c.dmg, team: e.team, owner: e, life: c.range / c.bulletSpeed, color: c.bulletColor,
    });
  }
  /* Destello en el minimapa: disparar delata tu posición aproximada. */
  S.flashes.push({ x: e.x, y: e.y, team: e.team, life: 1.2 });
}

function damage(target, amount, attacker) {
  if (!target.alive) return;
  if (target.shieldT > 0) { burst(target.x, target.y, "#57e6ff", 4); return; }
  target.hp -= amount;
  target.hurtT = 0.15;
  burst(target.x, target.y, "#ff5d5d", 5);
  if (target.isPlayer) S.shake = Math.min(8, S.shake + 4);
  if (target.hp <= 0) {
    target.hp = 0; target.alive = false;
    burst(target.x, target.y, target.char.bulletColor, 26);
    if (attacker && attacker !== target) attacker.kills++;
    /* Botín: el caído deja una curación. */
    S.powerups.push({ type: "curacion", x: target.x, y: target.y, bob: 0 });
  }
}

/* ---------- IA de los bots ----------
   Solo saben lo que ven: sin línea de visión no conocen tu posición.
   Recuerdan unos segundos la última posición vista y van a mirar. */
function botThink(e, dt) {
  const ai = e.ai;
  ai.retarget -= dt; ai.strafeT -= dt; ai.seenT -= dt;
  const seen = visibleEnemies(e, 620);
  const target = seen.length ? seen[0] : null;
  if (target) { ai.seenX = target.e.x; ai.seenY = target.e.y; ai.seenT = 3; }

  let mx = 0, my = 0;
  const distCenter = Math.hypot(e.x, e.y);
  const inDanger = distCenter > S.circleR - 90;

  if (target) {
    const t = target.e;
    const ang = Math.atan2(t.y - e.y, t.x - e.x);
    e.angle = ang;
    /* Mantener distancia según arma y strafear. */
    const ideal = e.char.range * 0.55;
    if (ai.strafeT <= 0) { ai.strafeDir = Math.random() < 0.5 ? -1 : 1; ai.strafeT = rand(0.6, 1.6); }
    const radial = target.d > ideal + 40 ? 1 : target.d < ideal - 70 ? -0.8 : 0;
    mx = Math.cos(ang) * radial + Math.cos(ang + Math.PI / 2) * ai.strafeDir * 0.75;
    my = Math.sin(ang) * radial + Math.sin(ang + Math.PI / 2) * ai.strafeDir * 0.75;
    if (inDanger) { mx += -e.x / (distCenter || 1); my += -e.y / (distCenter || 1); }
    /* Dispara con reacción e imprecisión humanas; nunca a través de muros
       porque el objetivo viene de visibleEnemies (línea de visión real). */
    ai.react -= dt;
    if (ai.react <= 0 && target.d < e.char.range) {
      const lead = 0.35;
      const aim = Math.atan2(t.y + t.vy * lead - e.y, t.x + t.vx * lead - e.x) + rand(-0.09, 0.09);
      shoot(e, aim, 0.85);
    }
  } else {
    ai.react = rand(0.3, 0.65);
    /* Prioridades: salir del círculo, curarse, buscar power-up, deambular. */
    let goal = null;
    if (inDanger) goal = { x: e.x * 0.35, y: e.y * 0.35 };
    else if (e.hp < e.maxHp * 0.45) {
      const heal = S.powerups.filter(p => p.type === "curacion")
        .sort((a, b) => dist2(e.x, e.y, a.x, a.y) - dist2(e.x, e.y, b.x, b.y))[0];
      if (heal) goal = heal;
    }
    if (!goal && ai.seenT > 0 && ai.seenX !== null) goal = { x: ai.seenX, y: ai.seenY };
    if (!goal) {
      const near = S.powerups
        .filter(p => dist2(e.x, e.y, p.x, p.y) < 420 * 420)
        .sort((a, b) => dist2(e.x, e.y, a.x, a.y) - dist2(e.x, e.y, b.x, b.y))[0];
      if (near && Math.random() < 0.7) goal = near;
    }
    if (!goal) {
      if (ai.retarget <= 0 || dist2(e.x, e.y, ai.tx, ai.ty) < 60 * 60) {
        const p = freePoint(S.map, Math.max(100, S.circleR * 0.85));
        ai.tx = p.x; ai.ty = p.y; ai.retarget = rand(3, 6);
      }
      goal = { x: ai.tx, y: ai.ty };
    }
    const ang = Math.atan2(goal.y - e.y, goal.x - e.x);
    mx = Math.cos(ang); my = Math.sin(ang);
    e.angle = ang;
  }
  const len = Math.hypot(mx, my) || 1;
  return { x: mx / len, y: my / len };
}

/* ---------- Movimiento y colisiones ---------- */
function moveEntity(e, mx, my, dt) {
  const speed = e.char.speed * (e.speedT > 0 ? 1.45 : 1);
  e.vx = mx * speed; e.vy = my * speed;
  e.x += e.vx * dt; e.y += e.vy * dt;
  if (mx || my) e.walkT += dt * 9;
  /* No salir del escenario completo. */
  const d = Math.hypot(e.x, e.y);
  if (d > ARENA_R - e.r) { e.x *= (ARENA_R - e.r) / d; e.y *= (ARENA_R - e.r) / d; }
  /* Empuje fuera de muros rectangulares. */
  for (const r of S.map.rects) {
    const cx = clamp(e.x, r.x, r.x + r.w), cy = clamp(e.y, r.y, r.y + r.h);
    const d2 = dist2(e.x, e.y, cx, cy);
    if (d2 < e.r * e.r) {
      if (d2 > 0.01) {
        const dd = Math.sqrt(d2);
        e.x = cx + (e.x - cx) / dd * e.r; e.y = cy + (e.y - cy) / dd * e.r;
      } else { e.y = r.y - e.r; }
    }
  }
  /* Empuje fuera de obstáculos circulares. */
  for (const c of S.map.circles) {
    const d2 = dist2(e.x, e.y, c.x, c.y), min = e.r + c.r;
    if (d2 < min * min && d2 > 0.01) {
      const dd = Math.sqrt(d2);
      e.x = c.x + (e.x - c.x) / dd * min; e.y = c.y + (e.y - c.y) / dd * min;
    }
  }
}

/* ---------- Actualización de la partida ---------- */
function aliveTeams() {
  const teams = new Set();
  for (const e of S.entities) if (e.alive) teams.add(e.team);
  return teams;
}
function spectateTarget() {
  if (S.player.alive) return S.player;
  const mate = S.entities.find(e => e.team === S.player.team && e.alive);
  return mate || S.player;
}

function update(dt) {
  S.time += dt;
  S.circleR = circleRadiusAt(S.time);
  const zoneDps = 5 + S.time / 18; // fuera del círculo duele, y cada vez más

  for (const e of S.entities) {
    if (!e.alive) continue;
    e.fireCd -= dt;
    e.speedT = Math.max(0, e.speedT - dt);
    e.shieldT = Math.max(0, e.shieldT - dt);
    e.invisT = Math.max(0, e.invisT - dt);
    e.hurtT = Math.max(0, e.hurtT - dt);

    if (e.isPlayer) {
      let mx = input.moveX, my = input.moveY;
      if (input.keys["a"] || input.keys["arrowleft"]) mx -= 1;
      if (input.keys["d"] || input.keys["arrowright"]) mx += 1;
      if (input.keys["w"] || input.keys["arrowup"]) my -= 1;
      if (input.keys["s"] || input.keys["arrowdown"]) my += 1;
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; }
      moveEntity(e, mx, my, dt);
      if (input.firing) {
        shoot(e, Math.atan2(input.aimY, input.aimX), 1);
      } else if (input.auto) {
        const near = visibleEnemies(e, e.char.range)[0];
        if (near) shoot(e, Math.atan2(near.e.y - e.y, near.e.x - e.x), AUTO_FIRE_FACTOR);
      } else if (mx || my) {
        e.angle = Math.atan2(my, mx);
      }
    } else {
      const mv = botThink(e, dt);
      moveEntity(e, mv.x, mv.y, dt);
    }

    /* Daño fuera del círculo seguro. */
    if (Math.hypot(e.x, e.y) > S.circleR) damage(e, zoneDps * dt, null);

    /* Recoger power-ups. */
    for (let i = S.powerups.length - 1; i >= 0; i--) {
      const p = S.powerups[i];
      if (dist2(e.x, e.y, p.x, p.y) < (e.r + 16) * (e.r + 16)) {
        if (p.type === "curacion" && e.hp >= e.maxHp) continue;
        applyPowerup(e, p.type);
        S.powerups.splice(i, 1);
      }
    }
  }

  /* Balas: muros y monigotes bloquean. */
  for (let i = S.bullets.length - 1; i >= 0; i--) {
    const b = S.bullets[i];
    b.life -= dt;
    const steps = 3;
    let dead = b.life <= 0;
    for (let s = 0; s < steps && !dead; s++) {
      b.x += b.vx * dt / steps; b.y += b.vy * dt / steps;
      if (insideWall(b.x, b.y, S.map, 0)) { burst(b.x, b.y, "#e8dcc0", 3); dead = true; break; }
      for (const e of S.entities) {
        if (!e.alive || e.team === b.team) continue;
        if (dist2(b.x, b.y, e.x, e.y) < e.r * e.r) { damage(e, b.dmg, b.owner); dead = true; break; }
      }
    }
    if (dead) S.bullets.splice(i, 1);
  }

  /* Reaparición de power-ups dentro del círculo. */
  S.powerTimer -= dt;
  if (S.powerTimer <= 0) {
    S.powerTimer = 4;
    if (S.powerups.length < 7) spawnPowerup();
  }
  for (const p of S.powerups) p.bob += dt * 3;
  for (let i = S.particles.length - 1; i >= 0; i--) {
    const p = S.particles[i];
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy *= 0.9;
    if (p.life <= 0) S.particles.splice(i, 1);
  }
  for (let i = S.flashes.length - 1; i >= 0; i--) {
    S.flashes[i].life -= dt;
    if (S.flashes[i].life <= 0) S.flashes.splice(i, 1);
  }

  /* Cámara sigue al jugador (o al compañero si eres espectador). */
  const focus = spectateTarget();
  S.camX += (focus.x - S.camX) * Math.min(1, dt * 6);
  S.camY += (focus.y - S.camY) * Math.min(1, dt * 6);
  S.shake = Math.max(0, S.shake - dt * 26);

  /* Fin de partida. */
  const teams = aliveTeams();
  const playerTeamAlive = teams.has(S.player.team);
  if ((teams.size <= 1 && playerTeamAlive) || !playerTeamAlive) {
    if (S.endTimer < 0) S.endTimer = 1.1;
    S.endTimer -= dt;
    if (S.endTimer <= 0) finishMatch(teams.size <= 1 && playerTeamAlive);
  }
}

function finishMatch(won) {
  if (S.xpAwarded) return;
  S.xpAwarded = true;
  const alive = S.entities.filter(e => e.alive).length;
  const placement = won ? 1 : alive + 1;
  const xpGain = 20 + S.player.kills * 15 + Math.max(0, 16 - placement) * 4 + (won ? 60 : 0);
  const before = levelForXp(S.profile.xp);
  S.profile.xp += xpGain;
  S.profile.matches++;
  S.profile.kills += S.player.kills;
  if (won) S.profile.wins++;
  saveProfile(S.profile);
  const after = levelForXp(S.profile.xp);

  const unlocks = [];
  if (after > before) {
    for (const c of CHARACTERS) if (c.unlockLevel > before && c.unlockLevel <= after) unlocks.push("🧍 Nuevo monigote: " + c.name);
    for (const m of MAPS) if (m.unlockLevel > before && m.unlockLevel <= after) unlocks.push("🗺️ Nuevo escenario: " + m.name);
    if (!unlocks.length) unlocks.push("⭐ ¡Nivel " + after + "! Sigue subiendo para desbloquear monigotes y escenarios.");
  }
  S.lastResult = { won, placement, kills: S.player.kills, xpGain, unlocks, level: after };
  S.screen = "end";
  if (typeof document !== "undefined") showEnd();
}

/* ---------- Dibujo (canvas, pixel art por código) ---------- */
let canvas, ctx, minimap, mmCtx, W = 0, H = 0, DPR = 1;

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

  /* Suelo a cuadros dentro de la arena. */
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
  /* Decoración determinista por casilla. */
  ctx.fillStyle = S.map.deco;
  for (let ty = y0; ty < S.camY + viewH / 2 + tile; ty += tile) {
    for (let tx = x0; tx < S.camX + VIEW_W / 2 + tile; tx += tile) {
      const h = Math.abs(Math.sin(tx * 12.9898 + ty * 78.233) * 43758.5453) % 1;
      if (h > 0.55) ctx.fillRect(X(tx + h * 60), Y(ty + h * 40), 10 * scale, 6 * scale);
    }
  }
  /* Zona fuera del círculo seguro: velo rojo. */
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.arc(X(0), Y(0), S.circleR * scale, 0, Math.PI * 2, true);
  ctx.fillStyle = "rgba(200,30,40,0.38)";
  ctx.fill("evenodd");
  ctx.restore();

  /* Borde de la arena y del círculo seguro. */
  ctx.strokeStyle = "#f4ead5"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(X(0), Y(0), ARENA_R * scale, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = "#57e6ff"; ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  ctx.beginPath(); ctx.arc(X(0), Y(0), S.circleR * scale, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  /* Power-ups. */
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const p of S.powerups) {
    const bobY = Math.sin(p.bob) * 4;
    ctx.fillStyle = "rgba(16,10,30,0.75)";
    ctx.strokeStyle = POWERUPS[p.type].color; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(X(p.x), Y(p.y) + bobY * scale, 17 * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.font = Math.round(20 * scale) + "px serif";
    ctx.fillText(POWERUPS[p.type].icon, X(p.x), Y(p.y) + bobY * scale + 1);
  }

  /* Muros y obstáculos. */
  for (const r of S.map.rects) {
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(X(r.x) + 5 * scale, Y(r.y) + 7 * scale, r.w * scale, r.h * scale);
    ctx.fillStyle = S.map.wall;
    ctx.fillRect(X(r.x), Y(r.y), r.w * scale, r.h * scale);
    ctx.fillStyle = S.map.wallTop;
    ctx.fillRect(X(r.x), Y(r.y), r.w * scale, Math.min(12, r.h) * scale);
  }
  for (const c of S.map.circles) {
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.arc(X(c.x) + 5 * scale, Y(c.y) + 7 * scale, c.r * scale, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = S.map.rock;
    ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), c.r * scale, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = S.map.wallTop;
    ctx.beginPath(); ctx.arc(X(c.x) - c.r * 0.3 * scale, Y(c.y) - c.r * 0.3 * scale, c.r * 0.55 * scale, 0, Math.PI * 2); ctx.fill();
  }

  /* Monigotes: solo se ven si hay línea de visión desde el jugador
     (o si son de tu equipo). Esconderse tras un muro funciona. */
  const viewer = spectateTarget();
  const sorted = S.entities.filter(e => e.alive).sort((a, b) => a.y - b.y);
  for (const e of sorted) {
    const sameTeam = e.team === S.player.team;
    if (!sameTeam) {
      if (e.invisT > 0) continue;
      if (!hasLineOfSight(viewer.x, viewer.y, e.x, e.y, S.map)) continue;
    }
    const sx = X(e.x), sy = Y(e.y);
    if (sx < -70 || sx > W + 70 || sy < -90 || sy > H + 70) continue;
    /* Sombra y anillo de equipo. */
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath(); ctx.ellipse(sx, sy + 4 * scale, 17 * scale, 6 * scale, 0, 0, Math.PI * 2); ctx.fill();
    if (sameTeam) {
      ctx.strokeStyle = e.isPlayer ? "#ffd23f" : "#8be9c9"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(sx, sy, 23 * scale, 0, Math.PI * 2); ctx.stroke();
    }
    const bob = (e.vx || e.vy) ? Math.abs(Math.sin(e.walkT)) * 3 : 0;
    const alpha = e.invisT > 0 ? 0.35 : 1;
    drawSprite(ctx, e.char, sx, sy + 16 * scale - bob * scale, 3.1 * scale, Math.cos(e.angle) < 0, alpha);
    if (e.hurtT > 0) {
      ctx.fillStyle = "rgba(255,60,60,0.35)";
      ctx.beginPath(); ctx.arc(sx, sy - 14 * scale, 20 * scale, 0, Math.PI * 2); ctx.fill();
    }
    if (e.shieldT > 0) {
      ctx.strokeStyle = "rgba(87,230,255,0.85)"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(sx, sy - 14 * scale, 27 * scale, 0, Math.PI * 2); ctx.stroke();
    }
    /* Arma apuntando. */
    ctx.strokeStyle = "#23233a"; ctx.lineWidth = 5 * scale; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(sx, sy - 16 * scale);
    ctx.lineTo(sx + Math.cos(e.angle) * 30 * scale, sy - 16 * scale + Math.sin(e.angle) * 30 * scale);
    ctx.stroke();
    /* Nombre y vida. */
    ctx.font = "bold " + Math.max(10, Math.round(12 * scale)) + "px 'Courier New', monospace";
    ctx.fillStyle = e.isPlayer ? "#ffd23f" : sameTeam ? "#8be9c9" : "#fff";
    ctx.fillText(e.name, sx, sy - 52 * scale);
    const bw = 44 * scale;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(sx - bw / 2, sy - 46 * scale, bw, 6 * scale);
    ctx.fillStyle = e.hp > e.maxHp * 0.3 ? "#57d977" : "#ff5d5d";
    ctx.fillRect(sx - bw / 2, sy - 46 * scale, bw * (e.hp / e.maxHp), 6 * scale);
  }

  /* Balas y partículas. */
  for (const b of S.bullets) {
    ctx.fillStyle = b.color;
    ctx.fillRect(X(b.x) - 3 * scale, Y(b.y) - 3 * scale, 6 * scale, 6 * scale);
  }
  for (const p of S.particles) {
    ctx.globalAlpha = clamp(p.life * 2, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(X(p.x), Y(p.y), p.size * scale, p.size * scale);
  }
  ctx.globalAlpha = 1;

  /* Joysticks flotantes. */
  drawJoystick(input.joyMove, "#ffd23f");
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
  mmCtx.strokeStyle = "#57e6ff"; mmCtx.lineWidth = 1.5;
  mmCtx.beginPath(); mmCtx.arc(c, c, S.circleR * k, 0, Math.PI * 2); mmCtx.stroke();
  mmCtx.fillStyle = "rgba(0,0,0,0.45)";
  for (const r of S.map.rects) mmCtx.fillRect(c + r.x * k, c + r.y * k, r.w * k, r.h * k);
  for (const o of S.map.circles) { mmCtx.beginPath(); mmCtx.arc(c + o.x * k, c + o.y * k, o.r * k, 0, Math.PI * 2); mmCtx.fill(); }
  /* Destellos de disparos enemigos: delatan posición aproximada. */
  for (const f of S.flashes) {
    if (f.team === S.player.team) continue;
    mmCtx.globalAlpha = clamp(f.life, 0, 1);
    mmCtx.fillStyle = "#ff5d5d";
    mmCtx.beginPath(); mmCtx.arc(c + f.x * k, c + f.y * k, 3.5, 0, Math.PI * 2); mmCtx.fill();
  }
  mmCtx.globalAlpha = 1;
  for (const e of S.entities) {
    if (!e.alive || e.team !== S.player.team) continue;
    mmCtx.fillStyle = e.isPlayer ? "#ffd23f" : "#8be9c9";
    mmCtx.beginPath(); mmCtx.arc(c + e.x * k, c + e.y * k, e.isPlayer ? 4 : 3.5, 0, Math.PI * 2); mmCtx.fill();
  }
}

/* ---------- Interfaz (menú, HUD, fin) ---------- */
const $ = id => document.getElementById(id);

function refreshMenu() {
  const lvl = levelForXp(S.profile.xp);
  $("profile-level").textContent = "⭐ Nivel " + lvl;
  const cur = XP_LEVELS[lvl - 1], next = XP_LEVELS[lvl];
  $("xp-bar").style.width = next ? Math.round((S.profile.xp - cur) / (next - cur) * 100) + "%" : "100%";
  $("xp-text").textContent = next ? S.profile.xp + " / " + next + " XP" : S.profile.xp + " XP (máx)";

  const charsEl = $("chars"); charsEl.innerHTML = "";
  CHARACTERS.forEach((ch, i) => {
    const locked = lvl < ch.unlockLevel;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card" + (i === S.selChar ? " selected" : "") + (locked ? " locked" : "");
    const cv = document.createElement("canvas");
    cv.width = 72; cv.height = 84;
    drawSprite(cv.getContext("2d"), ch, 36, 80, 5, false, locked ? 0.35 : 1);
    btn.appendChild(cv);
    const info = document.createElement("div");
    info.innerHTML = "<div class='name'>" + ch.name + "</div>" +
      "<div class='weapon'>" + ch.weapon + "</div>" +
      "<div class='desc'>" + ch.desc + "<br>❤️ " + ch.hp + " · 🏃 " + Math.round(ch.speed / 10) + "</div>" +
      (locked ? "<div class='lock'>🔒 Nivel " + ch.unlockLevel + "</div>" : "");
    btn.appendChild(info);
    btn.onclick = () => { if (!locked) { S.selChar = i; refreshMenu(); } };
    charsEl.appendChild(btn);
  });

  const mapsEl = $("maps"); mapsEl.innerHTML = "";
  MAPS.forEach((m, i) => {
    const locked = lvl < m.unlockLevel;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card" + (i === S.selMap ? " selected" : "") + (locked ? " locked" : "");
    const cv = document.createElement("canvas");
    cv.width = 84; cv.height = 84;
    const c2 = cv.getContext("2d"), k = 40 / ARENA_R;
    c2.fillStyle = m.groundA;
    c2.beginPath(); c2.arc(42, 42, 40, 0, Math.PI * 2); c2.fill();
    c2.fillStyle = m.wall;
    for (const r of m.rects) c2.fillRect(42 + r.x * k, 42 + r.y * k, r.w * k, Math.max(2, r.h * k));
    for (const o of m.circles) { c2.beginPath(); c2.arc(42 + o.x * k, 42 + o.y * k, o.r * k, 0, Math.PI * 2); c2.fill(); }
    btn.appendChild(cv);
    const info = document.createElement("div");
    info.innerHTML = "<div class='name'>" + m.name + "</div><div class='desc'>" + m.desc + "</div>" +
      (locked ? "<div class='lock'>🔒 Nivel " + m.unlockLevel + "</div>" : "");
    btn.appendChild(info);
    btn.onclick = () => { if (!locked) { S.selMap = i; refreshMenu(); } };
    mapsEl.appendChild(btn);
  });

  document.querySelectorAll(".mode").forEach(b => {
    b.classList.toggle("selected", b.dataset.mode === S.mode);
    b.onclick = () => { S.mode = b.dataset.mode; refreshMenu(); };
  });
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
  $("hp-bar").style.width = hpPct + "%";
  $("hp-bar").className = hpPct <= 30 ? "low" : "";
  $("hp-bar").id = "hp-bar";
  $("hp-text").textContent = Math.ceil(p.hp) + " / " + p.maxHp;
  const fx = [];
  if (p.speedT > 0) fx.push("⚡ " + p.speedT.toFixed(0) + "s");
  if (p.shieldT > 0) fx.push("🛡️ " + p.shieldT.toFixed(0) + "s");
  if (p.invisT > 0) fx.push("👻 " + p.invisT.toFixed(0) + "s");
  $("effects").textContent = fx.join("  ");
  const shrinking = CIRCLE_PHASES.some(([a, b]) => S.time >= a - 5 && S.time < b);
  $("circle-warn").classList.toggle("hidden", !shrinking || !p.alive);
  $("spectate").classList.toggle("hidden", p.alive);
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
  S.screen = "menu";
  $("hud").classList.add("hidden");
  $("end").classList.add("hidden");
  $("menu").classList.remove("hidden");
  refreshMenu();
}
function play() {
  $("menu").classList.add("hidden");
  $("end").classList.add("hidden");
  $("hud").classList.remove("hidden");
  startMatch();
}

/* ---------- Entrada: joysticks flotantes, teclado y ratón ---------- */
function setupInput() {
  canvas.addEventListener("pointerdown", ev => {
    if (S.screen !== "playing") return;
    canvas.setPointerCapture(ev.pointerId);
    if (ev.pointerType === "mouse") {
      input.mouseDown = true; input.mouseX = ev.clientX; input.mouseY = ev.clientY;
      return;
    }
    const joy = { id: ev.pointerId, ox: ev.clientX, oy: ev.clientY, x: ev.clientX, y: ev.clientY };
    if (ev.clientX < W / 2 && !input.joyMove) input.joyMove = joy;
    else if (!input.joyAim) input.joyAim = joy;
  });
  canvas.addEventListener("pointermove", ev => {
    if (ev.pointerType === "mouse") { input.mouseX = ev.clientX; input.mouseY = ev.clientY; return; }
    for (const joy of [input.joyMove, input.joyAim]) {
      if (joy && joy.id === ev.pointerId) { joy.x = ev.clientX; joy.y = ev.clientY; }
    }
  });
  const release = ev => {
    if (ev.pointerType === "mouse") { input.mouseDown = false; return; }
    if (input.joyMove && input.joyMove.id === ev.pointerId) input.joyMove = null;
    if (input.joyAim && input.joyAim.id === ev.pointerId) input.joyAim = null;
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  window.addEventListener("keydown", ev => { input.keys[ev.key.toLowerCase()] = true; });
  window.addEventListener("keyup", ev => { input.keys[ev.key.toLowerCase()] = false; });

  const autoBtn = $("btn-auto");
  const autoOn = ev => { ev.preventDefault(); input.auto = true; autoBtn.classList.add("active"); };
  const autoOff = ev => { ev.preventDefault(); input.auto = false; autoBtn.classList.remove("active"); };
  autoBtn.addEventListener("pointerdown", autoOn);
  autoBtn.addEventListener("pointerup", autoOff);
  autoBtn.addEventListener("pointerleave", autoOff);
  autoBtn.addEventListener("pointercancel", autoOff);
  $("btn-quit").onclick = toMenu;
  $("btn-play").onclick = play;
  $("btn-again").onclick = play;
  $("btn-menu").onclick = toMenu;
}

function pollInput() {
  input.moveX = 0; input.moveY = 0; input.firing = false;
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
  }
  if (input.mouseDown && S.player) {
    input.aimX = input.mouseX - W / 2;
    input.aimY = input.mouseY - H / 2;
    input.firing = true;
  }
}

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
  resize();
  window.addEventListener("resize", resize);
  setupInput();
  refreshMenu();
  let last = performance.now();
  const frame = now => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (S.screen === "playing") {
      pollInput();
      update(dt);
      updateHud();
    }
    if (S.screen !== "menu") render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
/* Exportación para tests de lógica en Node (sin efecto en el navegador). */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    CHARACTERS, MAPS, CIRCLE_PHASES, ARENA_R,
    pointInRect, segmentIntersectsCircle, segmentIntersectsRect,
    hasLineOfSight, circleRadiusAt, levelForXp,
    S, startMatch, update,
  };
}
