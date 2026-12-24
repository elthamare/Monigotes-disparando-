"use strict";
/* ============================================================
   MONIGOTES DISPARANDO — v1.1 web (solo/dúos contra bots)
   Novedades v1.1: escenario destructible pixel a pixel (rejilla),
   recarga por cargador, 8 monigotes y 8 arenas asociadas
   (desbloqueo = nivel + ganar en su arena), power-ups de terreno
   (crear muros / demoledor / perforante) y sprites con 16
   orientaciones. Vanilla sin dependencias; GitHub Pages.
   La lógica pura se exporta para tests en Node.
   ============================================================ */

/* ---------- Constantes de partida ---------- */
const ARENA_R = 900;
const MATCH_SECONDS = 180;
const PLAYER_R = 18;
const VIEW_W = 980;
const AUTO_FIRE_FACTOR = 0.65;
const CELL = 15;                       // tamaño de cada "píxel" destructible del mundo
const GRID_N = Math.ceil((ARENA_R * 2) / CELL); // 120 x 120 celdas
/* Curva de XP v1.1, mucho más exigente: desbloquear monigotes cuesta. */
const XP_LEVELS = [0, 150, 400, 800, 1400, 2200, 3300, 4700, 6500, 8800];
const XP_LEVELS_V1 = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500]; // para migrar perfiles
const CIRCLE_PHASES = [
  [35, 60, 0.68],
  [85, 110, 0.42],
  [130, 155, 0.20],
  [165, 178, 0.07],
];

/* ---------- Personajes ----------
   sprite: filas de píxeles, letra = color de paleta, '.' transparente.
   mag = balas por cargador, reload = segundos de recarga,
   wallDmg = daño al escenario por impacto. */
const CHARACTERS = [
  {
    id: "vaquero", name: "El Vaquero", weapon: "Revólver", unlockLevel: 1, arena: "desierto",
    desc: "Equilibrado en todo. El clásico del oeste.",
    hp: 100, speed: 215, fireRate: 3.2, dmg: 13, bulletSpeed: 640, spread: 0.035, pellets: 1, range: 560,
    mag: 6, reload: 1.1, wallDmg: 16, bulletColor: "#ffd23f",
    palette: { H: "#8a5a2b", S: "#f2c184", C: "#b33a3a", P: "#3a4a8a", B: "#4a2f18", G: "#d9d9d9" },
    sprite: ["...HHHHHH...","..HHHHHHHH..",".HHHHHHHHHH.","...SSSSSS...","...S.SS.S...","...SSSSSS...","..CCCCCCCC..",".SCCCCCCCCS.",".S.CCCCCC.G.","...PPPPPP...","...PP..PP...","...PP..PP...","..BBB..BBB.."],
  },
  {
    id: "robot", name: "Robo-Tanque", weapon: "Escopeta de chatarra", unlockLevel: 1, arena: "estacion",
    desc: "Lento y duro de pelar. De cerca, devastador… y demuele muros.",
    hp: 165, speed: 165, fireRate: 1.15, dmg: 9, bulletSpeed: 560, spread: 0.16, pellets: 5, range: 380,
    mag: 4, reload: 1.9, wallDmg: 9, bulletColor: "#ff9d5c",
    palette: { M: "#9aa7b8", D: "#4c5a6e", E: "#57e6ff", R: "#ff5d5d", B: "#2e3745" },
    sprite: [".....RR.....",".....MM.....","..MMMMMMMM..","..MEE..EEM..","..MMMMMMMM..","...DDDDDD...",".MMMMMMMMMM.",".MDMDDDDMDM.",".M.MDDDDM.M.","...DDDDDD...","...DD..DD...","...DD..DD...","..BBB..BBB.."],
  },
  {
    id: "ninja", name: "Ninja Veloz", weapon: "Shurikens", unlockLevel: 3, arena: "templo",
    desc: "Rapidísimo y frágil. Entra, pincha y desaparece.",
    hp: 75, speed: 285, fireRate: 5.2, dmg: 8, bulletSpeed: 720, spread: 0.05, pellets: 1, range: 500,
    mag: 10, reload: 0.9, wallDmg: 7, bulletColor: "#c9f2ff",
    palette: { N: "#23233a", S: "#f2c184", R: "#ff5d5d", W: "#e8e8f2" },
    sprite: ["...NNNNNN...","..NNNNNNNN.R","..NSSSSSSN..","..NS.NN.SN..","..NNNNNNNN..","...NNNNNN...","..NNNNNNNN..",".SNNRRRRNNS.",".S.NNNNNN...","...NN..NN...","...NN..NN...","..NN....NN..",".WWW....WWW."],
  },
  {
    id: "astronauta", name: "La Astronauta", weapon: "Rifle de plasma", unlockLevel: 4, arena: "luna",
    desc: "Disparo lento y potente. Un impacto se nota, también en el muro.",
    hp: 110, speed: 195, fireRate: 1.5, dmg: 30, bulletSpeed: 820, spread: 0.012, pellets: 1, range: 680,
    mag: 5, reload: 1.6, wallDmg: 34, bulletColor: "#8be9c9",
    palette: { W: "#eef1f6", V: "#2b6cb0", O: "#ff8c42", D: "#8a97a8" },
    sprite: ["...WWWWWW...","..WWVVVVWW..","..WVWWWWVW..","..WWVVVVWW..","...WWWWWW...","..WWOOOOWWW.",".WWWWWWWWWW.",".WW.WWWW.WW.","....WWWW....","...WW..WW...","...WW..WW...","...WW..WW...","..DDD..DDD.."],
  },
  {
    id: "pirata", name: "La Pirata", weapon: "Trabucazo", unlockLevel: 5, arena: "isla",
    desc: "Un trabucazo de metralla y a recargar tras un barril.",
    hp: 120, speed: 200, fireRate: 0.95, dmg: 7, bulletSpeed: 600, spread: 0.22, pellets: 7, range: 420,
    mag: 3, reload: 2.2, wallDmg: 8, bulletColor: "#ffe08a",
    palette: { K: "#2b2b3a", S: "#e8a878", R: "#c22f4e", W: "#f4ead5", G: "#ffd23f", B: "#4a2f18" },
    sprite: ["..KKKKKKKK..",".KKKKKKKKKK.","..KSSSSSSK..","..KS.KK.SKG.","...SSSSSS...","..RRRRRRRR..",".SRRWWWW RRS".replace(" ","R"),".S.RRRRRR...","...BBBBBB...","...KK..KK...","...KK..KK...","...KK..KK...","..BBB..BBB.."],
  },
  {
    id: "mago", name: "El Mago", weapon: "Orbe arcano", unlockLevel: 6, arena: "bosque",
    desc: "Orbes lentos que explotan: daño en área y boquetes en el muro.",
    hp: 90, speed: 205, fireRate: 1.3, dmg: 22, bulletSpeed: 470, spread: 0.02, pellets: 1, range: 560,
    mag: 4, reload: 1.8, wallDmg: 26, splash: 62, bulletSize: 9, bulletColor: "#c9b8ff",
    palette: { P: "#5b3a9e", S: "#f2c184", W: "#e8e8f2", G: "#ffd23f", D: "#3a2566" },
    sprite: [".....PP.....","....PPPP....","...PPPPPP...","..PPPPPPPP.G","...SSSSSS...","...S.SS.S...","...WWWWWW...","..PPPPPPPP..",".SPPGGGGPPS.",".S.PPPPPP...","...PPPPPP...","...PP..PP...","..DDD..DDD.."],
  },
  {
    id: "caballera", name: "La Caballera", weapon: "Ballesta pesada", unlockLevel: 7, arena: "castillo",
    desc: "Virotes que atraviesan monigotes y muros blandos.",
    hp: 135, speed: 185, fireRate: 1.7, dmg: 24, bulletSpeed: 900, spread: 0.008, pellets: 1, range: 720,
    mag: 4, reload: 2.0, wallDmg: 20, pierce: true, bulletColor: "#f4ead5",
    palette: { M: "#c7d0dd", D: "#6e7f9e", R: "#b33a3a", G: "#ffd23f", B: "#2e3745" },
    sprite: [".....RR.....","...MMMMMM...","..MMMMMMMM..","..MMDDDDMM..","..MMMMMMMM..","...MMMMMM...","..MMMMMMMM..",".MMMMGGMMMM.",".MM.MMMM.MM.","...DDDDDD...","...DD..DD...","...DD..DD...","..BBB..BBB.."],
  },
  {
    id: "cavernicola", name: "El Cavernícola", weapon: "Pedradas", unlockLevel: 8, arena: "cueva",
    desc: "Piedras enormes que aplastan y abren paso a golpes.",
    hp: 150, speed: 190, fireRate: 1.1, dmg: 26, bulletSpeed: 520, spread: 0.06, pellets: 1, range: 480,
    mag: 4, reload: 1.5, wallDmg: 40, splash: 48, bulletSize: 10, bulletColor: "#d9c9a8",
    palette: { H: "#3a2a1a", S: "#d99a68", L: "#8a5a2b", W: "#f4ead5" },
    sprite: ["...HHHHHH...","..HHHHHHHH..","..HSSSSSSH..","...S.SS.S...","...SSSSSS...","..HHHHHHHH..",".SLLLLLLLLS.",".S.LLLLLL...","....LLLL....","...SS..SS...","...SS..SS...","...SS..SS...","..SSS..SSS.."],
  },
];

/* ---------- Escenarios: uno por monigote ----------
   Cada arena está asociada a un personaje: ganar en ella (y tener el
   nivel) lo desbloquea. Todas las arenas se pueden jugar siempre.
   Muros rects {x,y,w,h} y círculos {x,y,r} relativos al centro; se
   rasterizan a la rejilla destructible y se añaden obstáculos extra
   deterministas por semilla. hardness = vida de cada celda. */
const MAPS = [
  {
    id: "desierto", name: "Cañón del Desierto", charId: "vaquero", seed: 11, hardness: 42,
    desc: "Rocas y muros de adobe. Arena de El Vaquero.",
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
    id: "estacion", name: "Estación Orbital", charId: "robot", seed: 22, hardness: 58,
    desc: "Mamparos de metal duro. Arena de Robo-Tanque.",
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
    id: "templo", name: "Templo de Bambú", charId: "ninja", seed: 33, hardness: 34,
    desc: "Biombos y bambú frágil: todo se rompe. Arena del Ninja Veloz.",
    groundA: "#7a9e57", groundB: "#6f9250", wall: "#a8894f", wallTop: "#c9a85f", rock: "#4a7a3a", deco: "#5c8445",
    rects: [
      { x: -360, y: -30, w: 220, h: 30 }, { x: 140, y: -30, w: 220, h: 30 },
      { x: -15, y: -430, w: 30, h: 210 }, { x: -15, y: 220, w: 30, h: 210 },
      { x: -520, y: -420, w: 170, h: 30 }, { x: 350, y: 390, w: 170, h: 30 },
      { x: -520, y: 390, w: 30, h: 170 }, { x: 490, y: -560, w: 30, h: 170 },
      { x: -190, y: 150, w: 150, h: 28 }, { x: 40, y: -180, w: 150, h: 28 },
    ],
    circles: [
      { x: 0, y: 0, r: 50 }, { x: -300, y: -300, r: 42 }, { x: 310, y: 300, r: 42 },
      { x: -310, y: 310, r: 38 }, { x: 300, y: -310, r: 38 }, { x: -620, y: 60, r: 40 },
      { x: 620, y: -60, r: 40 },
    ],
  },
  {
    id: "luna", name: "Base Lunar", charId: "astronauta", seed: 44, hardness: 48,
    desc: "Cráters y módulos lunares. Arena de La Astronauta.",
    groundA: "#8a8f9e", groundB: "#7d8291", wall: "#c7d0dd", wallTop: "#eef1f6", rock: "#5f6575", deco: "#6e7484",
    rects: [
      { x: -120, y: -60, w: 240, h: 44 }, { x: -22, y: -300, w: 44, h: 180 },
      { x: -22, y: 140, w: 44, h: 180 }, { x: -560, y: -160, w: 190, h: 42 },
      { x: 370, y: 120, w: 190, h: 42 }, { x: -470, y: 330, w: 42, h: 180 },
      { x: 428, y: -510, w: 42, h: 180 },
    ],
    circles: [
      { x: -280, y: -280, r: 58 }, { x: 290, y: 280, r: 58 }, { x: -290, y: 290, r: 48 },
      { x: 280, y: -290, r: 48 }, { x: 0, y: 560, r: 46 }, { x: 0, y: -580, r: 46 },
      { x: -640, y: -420, r: 42 }, { x: 640, y: 420, r: 42 },
    ],
  },
  {
    id: "isla", name: "Isla del Tesoro", charId: "pirata", seed: 55, hardness: 38,
    desc: "Palmeras, barriles y la popa de un galeón. Arena de La Pirata.",
    groundA: "#e3c98a", groundB: "#dabd7c", wall: "#7a5230", wallTop: "#9c6b3f", rock: "#3f8a5c", deco: "#c9a85f",
    rects: [
      { x: -260, y: -46, w: 520, h: 46 }, { x: -46, y: -380, w: 46, h: 220 },
      { x: 0, y: 170, w: 46, h: 220 }, { x: -600, y: 260, w: 200, h: 40 },
      { x: 400, y: -380, w: 200, h: 40 }, { x: -560, y: -480, w: 40, h: 180 },
      { x: 520, y: 300, w: 40, h: 180 },
    ],
    circles: [
      { x: -170, y: -200, r: 46 }, { x: 180, y: 200, r: 46 }, { x: -180, y: 210, r: 40 },
      { x: 170, y: -210, r: 40 }, { x: -450, y: -60, r: 52 }, { x: 460, y: 60, r: 52 },
      { x: 0, y: 580, r: 42 }, { x: -60, y: -600, r: 42 },
    ],
  },
  {
    id: "bosque", name: "Bosque Encantado", charId: "mago", seed: 66, hardness: 40,
    desc: "Árboles y setos mágicos. Arena de El Mago.",
    groundA: "#3f7a3a", groundB: "#386e34", wall: "#6b4a2a", wallTop: "#8a6238", rock: "#2e5c2a", deco: "#2f612c",
    rects: [
      { x: -200, y: -40, w: 400, h: 34 }, { x: -17, y: -420, w: 34, h: 200 },
      { x: -17, y: 220, w: 34, h: 200 }, { x: -560, y: -360, w: 150, h: 34 },
      { x: 410, y: 330, w: 150, h: 34 }, { x: -480, y: 180, w: 34, h: 170 },
      { x: 446, y: -350, w: 34, h: 170 },
    ],
    circles: [
      { x: -140, y: -180, r: 46 }, { x: 150, y: 170, r: 46 }, { x: -150, y: 180, r: 40 },
      { x: 160, y: -170, r: 40 }, { x: -430, y: 60, r: 52 }, { x: 440, y: -70, r: 52 },
      { x: -60, y: -560, r: 44 }, { x: 70, y: 560, r: 44 }, { x: -600, y: -160, r: 40 },
      { x: 610, y: 180, r: 40 }, { x: -330, y: 470, r: 42 }, { x: 340, y: -480, r: 42 },
    ],
  },
  {
    id: "castillo", name: "Castillo del Reino", charId: "caballera", seed: 77, hardness: 64,
    desc: "Murallas de piedra dura y torres. Arena de La Caballera.",
    groundA: "#7d7466", groundB: "#716857", wall: "#9aa0ab", wallTop: "#c2c9d4", rock: "#6e7484", deco: "#5f5748",
    rects: [
      { x: -330, y: -330, w: 660, h: 42 }, { x: -330, y: 288, w: 660, h: 42 },
      { x: -330, y: -288, w: 42, h: 220 }, { x: 288, y: -288, w: 42, h: 220 },
      { x: -330, y: 68, w: 42, h: 220 }, { x: 288, y: 68, w: 42, h: 220 },
      { x: -80, y: -21, w: 160, h: 42 }, { x: -640, y: -21, w: 180, h: 42 },
      { x: 460, y: -21, w: 180, h: 42 },
    ],
    circles: [
      { x: -330, y: -330, r: 54 }, { x: 330, y: -330, r: 54 },
      { x: -330, y: 330, r: 54 }, { x: 330, y: 330, r: 54 },
      { x: 0, y: -600, r: 44 }, { x: 0, y: 600, r: 44 },
    ],
  },
  {
    id: "cueva", name: "Cueva Volcánica", charId: "cavernicola", seed: 88, hardness: 52,
    desc: "Roca volcánica y columnas de basalto. Arena de El Cavernícola.",
    groundA: "#4a3a36", groundB: "#423330", wall: "#6e4a3a", wallTop: "#96604a", rock: "#33261f", deco: "#ff7a3a",
    rects: [
      { x: -420, y: -70, w: 250, h: 48 }, { x: 170, y: -70, w: 250, h: 48 },
      { x: -24, y: -480, w: 48, h: 230 }, { x: -24, y: 250, w: 48, h: 230 },
      { x: -580, y: 320, w: 190, h: 44 }, { x: 390, y: -440, w: 190, h: 44 },
      { x: -210, y: 110, w: 44, h: 170 }, { x: 166, y: -280, w: 44, h: 170 },
    ],
    circles: [
      { x: 0, y: 0, r: 66 }, { x: -350, y: -350, r: 52 }, { x: 360, y: 350, r: 52 },
      { x: -360, y: 360, r: 46 }, { x: 350, y: -360, r: 46 }, { x: -650, y: -120, r: 44 },
      { x: 650, y: 120, r: 44 }, { x: 0, y: 620, r: 42 },
    ],
  },
];

const POWERUPS = {
  velocidad:    { icon: "⚡", color: "#ffd23f", label: "Velocidad" },
  escudo:       { icon: "🛡️", color: "#57e6ff", label: "Escudo" },
  curacion:     { icon: "❤️", color: "#ff5d5d", label: "Curación" },
  invisibilidad:{ icon: "👻", color: "#c9b8ff", label: "Invisibilidad" },
  muro:         { icon: "🧱", color: "#e8a878", label: "Disparos-muro" },
  demoledor:    { icon: "💥", color: "#ff7a3a", label: "Demoledor" },
  perforante:   { icon: "🏹", color: "#8be9c9", label: "Perforante" },
};
const BOT_NAMES = ["Paco", "Lola", "Tito", "Nora", "Berto", "Mila", "Rulo", "Susi",
  "Coco", "Fina", "Gus", "Tina", "Bolo", "Rita", "Nico", "Pepa"];

/* ---------- Geometría pura (con tests en Node) ---------- */
function dist2(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function pointInRect(px, py, r) { return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h; }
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
/* 16 orientaciones: 0 = este, crece en sentido horario (pantalla). */
function orientationIndex(angle) {
  const step = Math.PI / 8;
  let a = angle % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return Math.round(a / step) % 16;
}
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
function levelForXp(xp, table) {
  const levels = table || XP_LEVELS;
  let lvl = 1;
  for (let i = 0; i < levels.length; i++) if (xp >= levels[i]) lvl = i + 1;
  return lvl;
}

/* ---------- Terreno destructible pixel a pixel ----------
   Rejilla de celdas de CELL unidades con vida por celda (typed arrays).
   Se dibuja en un canvas offscreen de GRID_N x GRID_N píxeles que se
   actualiza solo en las celdas que cambian y se escala pixelado. */
function seededRng(seed) {
  let s = seed >>> 0 || 1;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
/* Obstáculos extra deterministas: más cobertura en cada arena. */
function extraObstacles(map) {
  if (!map.seed) return { rects: [], circles: [] };
  const rnd = seededRng(map.seed * 7919);
  const rects = [], circles = [];
  for (let i = 0; i < 22; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 240 + rnd() * 560;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (rnd() < 0.5) circles.push({ x, y, r: 26 + rnd() * 26 });
    else if (rnd() < 0.5) rects.push({ x: x - 60 - rnd() * 50, y: y - 16, w: 120 + rnd() * 100, h: 32 });
    else rects.push({ x: x - 16, y: y - 60 - rnd() * 50, w: 32, h: 120 + rnd() * 100 });
  }
  return { rects, circles };
}
function cellIndex(gx, gy) { return gy * GRID_N + gx; }
function worldToCell(v) { return Math.floor((v + ARENA_R) / CELL); }
function buildTerrain(map) {
  const terrain = {
    map,
    hp: new Uint8Array(GRID_N * GRID_N),
    max: new Uint8Array(GRID_N * GRID_N),
    type: new Uint8Array(GRID_N * GRID_N), // 0 vacío, 1 muro, 2 roca/árbol, 3 muro creado
    canvas: null, ctx: null, img: null, solidCount: 0,
  };
  const extra = extraObstacles(map);
  const rects = map.rects.concat(extra.rects);
  const circles = map.circles.concat(extra.circles);
  const hardness = map.hardness || 42;
  for (let gy = 0; gy < GRID_N; gy++) {
    for (let gx = 0; gx < GRID_N; gx++) {
      const cx = -ARENA_R + (gx + 0.5) * CELL;
      const cy = -ARENA_R + (gy + 0.5) * CELL;
      if (cx * cx + cy * cy > ARENA_R * ARENA_R) continue;
      let type = 0;
      for (const r of rects) if (pointInRect(cx, cy, r)) { type = 1; break; }
      if (!type) for (const c of circles) if (dist2(cx, cy, c.x, c.y) <= c.r * c.r) { type = 2; break; }
      if (type) {
        const idx = cellIndex(gx, gy);
        const hp = type === 2 ? Math.round(hardness * 1.35) : hardness;
        terrain.type[idx] = type;
        terrain.hp[idx] = Math.min(255, hp);
        terrain.max[idx] = Math.min(255, hp);
        terrain.solidCount++;
      }
    }
  }
  if (typeof document !== "undefined") {
    terrain.canvas = document.createElement("canvas");
    terrain.canvas.width = GRID_N; terrain.canvas.height = GRID_N;
    terrain.ctx = terrain.canvas.getContext("2d");
    terrain.img = terrain.ctx.createImageData(GRID_N, GRID_N);
    for (let i = 0; i < GRID_N * GRID_N; i++) paintCell(terrain, i % GRID_N, Math.floor(i / GRID_N));
    terrain.ctx.putImageData(terrain.img, 0, 0);
  }
  return terrain;
}
function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function paintCell(terrain, gx, gy) {
  if (!terrain.img) return;
  const idx = cellIndex(gx, gy);
  const o = idx * 4;
  const d = terrain.img.data;
  if (!terrain.type[idx] || terrain.hp[idx] <= 0) { d[o + 3] = 0; return; }
  const map = terrain.map;
  let hex = terrain.type[idx] === 2 ? map.rock : terrain.type[idx] === 3 ? "#c98a5a" : map.wall;
  /* Borde superior iluminado si la celda de encima está vacía. */
  const above = gy > 0 ? terrain.type[cellIndex(gx, gy - 1)] : 0;
  if (!above && terrain.type[idx] !== 3) hex = map.wallTop;
  let [r, g, b] = hexRgb(hex);
  /* Grietas: oscurecer según daño acumulado. */
  const frac = terrain.hp[idx] / Math.max(1, terrain.max[idx]);
  const shade = 0.55 + 0.45 * frac;
  /* Variación pixel retro determinista por celda. */
  const noise = 0.92 + ((gx * 31 + gy * 17) % 5) * 0.04;
  d[o] = Math.min(255, r * shade * noise);
  d[o + 1] = Math.min(255, g * shade * noise);
  d[o + 2] = Math.min(255, b * shade * noise);
  d[o + 3] = 255;
}
function refreshCell(terrain, gx, gy) {
  if (!terrain.ctx) return;
  paintCell(terrain, gx, gy);
  /* Repintar también la de abajo: su borde iluminado puede cambiar. */
  if (gy + 1 < GRID_N) paintCell(terrain, gx, gy + 1);
  terrain.ctx.putImageData(terrain.img, 0, 0, gx, gy, 1, Math.min(2, GRID_N - gy));
}
function solidCell(terrain, gx, gy) {
  if (gx < 0 || gy < 0 || gx >= GRID_N || gy >= GRID_N) return false;
  const idx = cellIndex(gx, gy);
  return terrain.type[idx] !== 0 && terrain.hp[idx] > 0;
}
function solidAt(terrain, x, y) {
  return solidCell(terrain, worldToCell(x), worldToCell(y));
}
/* Daña una celda; devuelve true si se destruyó con este impacto. */
function damageCell(terrain, gx, gy, amount) {
  if (!solidCell(terrain, gx, gy)) return false;
  const idx = cellIndex(gx, gy);
  terrain.hp[idx] = Math.max(0, terrain.hp[idx] - Math.round(amount));
  if (terrain.hp[idx] <= 0) {
    terrain.type[idx] = 0;
    terrain.solidCount--;
    refreshCell(terrain, gx, gy);
    return true;
  }
  refreshCell(terrain, gx, gy);
  return false;
}
/* Daña el terreno en un punto (con radio en celdas opcional).
   Devuelve cuántas celdas se destruyeron. */
function damageTerrainAt(terrain, x, y, amount, radiusCells) {
  const gx = worldToCell(x), gy = worldToCell(y);
  const r = radiusCells || 0;
  let destroyed = 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const falloff = (dx === 0 && dy === 0) ? 1 : 0.55;
      if (damageCell(terrain, gx + dx, gy + dy, amount * falloff)) destroyed++;
    }
  }
  return destroyed;
}
/* Crea celdas de muro (power-up 🧱). No tapa a ningún monigote. */
function createWallAt(terrain, x, y, entities) {
  const gx = worldToCell(x), gy = worldToCell(y);
  let created = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 1) continue; // cruz de 5 celdas
      const cx = gx + dx, cy = gy + dy;
      if (cx < 0 || cy < 0 || cx >= GRID_N || cy >= GRID_N) continue;
      const wx = -ARENA_R + (cx + 0.5) * CELL, wy = -ARENA_R + (cy + 0.5) * CELL;
      if (wx * wx + wy * wy > (ARENA_R - 10) * (ARENA_R - 10)) continue;
      const idx = cellIndex(cx, cy);
      if (terrain.type[idx]) continue;
      let blocked = false;
      for (const e of entities || []) {
        if (e.alive && dist2(wx, wy, e.x, e.y) < (e.r + CELL) * (e.r + CELL)) { blocked = true; break; }
      }
      if (blocked) continue;
      terrain.type[idx] = 3;
      terrain.hp[idx] = 46; terrain.max[idx] = 46;
      terrain.solidCount++;
      refreshCell(terrain, cx, cy);
      created++;
    }
  }
  return created;
}
/* Línea de visión real sobre la rejilla destructible: un hueco abierto
   a disparos deja ver (y pasar). Sin terreno, usa las formas del mapa. */
function hasLineOfSight(ax, ay, bx, by, map, terrain) {
  if (terrain) {
    const d = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(d / (CELL * 0.7)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (solidAt(terrain, ax + (bx - ax) * t, ay + (by - ay) * t)) return false;
    }
    return true;
  }
  for (const r of map.rects) if (segmentIntersectsRect(ax, ay, bx, by, r)) return false;
  for (const c of map.circles) if (segmentIntersectsCircle(ax, ay, bx, by, c.x, c.y, c.r)) return false;
  return true;
}

/* ---------- Perfil, progresión y desbloqueos ---------- */
const PROFILE_KEY = "monigotes-disparando-perfil";
function normalizeProfile(raw) {
  const p = Object.assign({ xp: 0, wins: 0, matches: 0, kills: 0 }, raw || {});
  if (!p.winsByMap || typeof p.winsByMap !== "object") p.winsByMap = {};
  /* Migración v1 -> v1.1: se conserva XP y el nivel ya alcanzado,
     aunque la curva nueva sea más exigente (minLevel). */
  if (p.version !== 2) {
    p.minLevel = Math.max(p.minLevel || 1, levelForXp(p.xp || 0, XP_LEVELS_V1));
    p.version = 2;
  }
  return p;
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

/* ---------- Estado del juego ---------- */
const S = {
  screen: "menu",
  profile: null,
  selChar: 0, selMap: 0, mode: "solo",
  map: null, terrain: null, entities: [], bullets: [], powerups: [], particles: [], flashes: [],
  player: null, time: 0, circleR: ARENA_R, powerTimer: 0, endTimer: -1, xpAwarded: false,
  camX: 0, camY: 0, shake: 0, lastResult: null,
};
const input = {
  moveX: 0, moveY: 0, aimX: 0, aimY: 0, firing: false, auto: false, reload: false,
  keys: {}, mouseX: 0, mouseY: 0, mouseDown: false,
  joyMove: null, joyAim: null,
};
function rand(a, b) { return a + Math.random() * (b - a); }
function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function makeEntity(charIdx, team, isPlayer, name, x, y) {
  const c = CHARACTERS[charIdx];
  return {
    char: c, charIdx, team, isPlayer, name, x, y, vx: 0, vy: 0, r: PLAYER_R,
    hp: c.hp, maxHp: c.hp, angle: rand(0, Math.PI * 2), fireCd: rand(0.2, 0.8),
    ammo: c.mag, reloading: 0,
    alive: true, kills: 0, speedT: 0, shieldT: 0, invisT: 0, hurtT: 0, walkT: rand(0, 9),
    buildT: 0, demoT: 0, pierceT: 0, muzzleT: 0,
    ai: { tx: x, ty: y, retarget: 0, strafeDir: 1, strafeT: 0, react: rand(0.25, 0.6),
          seenX: null, seenY: null, seenT: 0, unstuckT: 0, unstuckDir: 1, lastX: x, lastY: y },
  };
}
function insideWall(x, y, pad) {
  if (!S.terrain) return false;
  if (solidAt(S.terrain, x, y)) return true;
  if (pad > 0) {
    return solidAt(S.terrain, x - pad, y) || solidAt(S.terrain, x + pad, y) ||
           solidAt(S.terrain, x, y - pad) || solidAt(S.terrain, x, y + pad);
  }
  return false;
}
function freePoint(maxR) {
  for (let i = 0; i < 80; i++) {
    const a = rand(0, Math.PI * 2), d = Math.sqrt(Math.random()) * maxR;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (!insideWall(x, y, 26)) return { x, y };
  }
  return { x: 0, y: -maxR * 0.5 };
}

function startMatch() {
  S.map = MAPS[S.selMap];
  S.terrain = buildTerrain(S.map);
  S.entities = []; S.bullets = []; S.powerups = []; S.particles = []; S.flashes = [];
  S.time = 0; S.circleR = ARENA_R; S.powerTimer = 0; S.endTimer = -1; S.xpAwarded = false;

  const total = S.mode === "duos" ? 16 : 15;
  const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
  for (let i = 0; i < total; i++) {
    const a = (i / total) * Math.PI * 2 + rand(-0.08, 0.08);
    const d = ARENA_R * rand(0.62, 0.8);
    let x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (insideWall(x, y, PLAYER_R + 6)) { const p = freePoint(ARENA_R * 0.8); x = p.x; y = p.y; }
    const team = S.mode === "duos" ? Math.floor(i / 2) : i;
    const isPlayer = i === 0;
    const charIdx = isPlayer ? S.selChar : Math.floor(Math.random() * CHARACTERS.length);
    const e = makeEntity(charIdx, team, isPlayer, isPlayer ? "TÚ" : names[i - 1] || "Bot", x, y);
    e.angle = Math.atan2(-y, -x);
    S.entities.push(e);
    if (isPlayer) S.player = e;
  }
  for (let i = 0; i < 9; i++) spawnPowerup();
  S.camX = S.player.x; S.camY = S.player.y;
  S.screen = "playing";
}
function spawnPowerup() {
  const types = Object.keys(POWERUPS);
  const p = freePoint(Math.max(120, S.circleR * 0.92));
  S.powerups.push({ type: choice(types), x: p.x, y: p.y, bob: rand(0, 9) });
}
function applyPowerup(e, type) {
  if (type === "velocidad") e.speedT = 6;
  else if (type === "escudo") e.shieldT = 8;
  else if (type === "invisibilidad") e.invisT = 4;
  else if (type === "curacion") e.hp = Math.min(e.maxHp, e.hp + 45);
  else if (type === "muro") e.buildT = 9;
  else if (type === "demoledor") e.demoT = 9;
  else if (type === "perforante") e.pierceT = 9;
  burst(e.x, e.y, POWERUPS[type].color, 10);
}
function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), v = rand(40, speed || 190);
    S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: rand(0.25, 0.65), color, size: rand(3, 6) });
  }
}

/* ---------- Combate y recarga ---------- */
function visibleEnemies(e, maxDist) {
  const out = [];
  for (const o of S.entities) {
    if (!o.alive || o.team === e.team || o.invisT > 0) continue;
    const d2 = dist2(e.x, e.y, o.x, o.y);
    if (d2 > maxDist * maxDist) continue;
    if (hasLineOfSight(e.x, e.y, o.x, o.y, S.map, S.terrain)) out.push({ e: o, d: Math.sqrt(d2) });
  }
  return out.sort((a, b) => a.d - b.d);
}
function startReload(e) {
  if (e.reloading > 0 || e.ammo >= e.char.mag || !e.alive) return false;
  e.reloading = e.char.reload;
  return true;
}
function updateReload(e, dt) {
  if (e.reloading > 0) {
    e.reloading -= dt;
    if (e.reloading <= 0) { e.reloading = 0; e.ammo = e.char.mag; }
  }
}
function shoot(e, angle, rateFactor) {
  const c = e.char;
  if (!e.alive || e.fireCd > 0 || e.reloading > 0) return false;
  if (e.ammo <= 0) { startReload(e); return false; }
  e.ammo--;
  e.fireCd = 1 / (c.fireRate * (rateFactor || 1));
  e.angle = angle;
  e.invisT = 0;
  e.muzzleT = 0.06;
  if (e.ammo <= 0) startReload(e); // recarga automática al vaciar
  for (let i = 0; i < c.pellets; i++) {
    const a = angle + rand(-c.spread, c.spread) + (c.pellets > 1 ? (i - (c.pellets - 1) / 2) * 0.07 : 0);
    S.bullets.push({
      x: e.x + Math.cos(angle) * (e.r + 8), y: e.y + Math.sin(angle) * (e.r + 8),
      vx: Math.cos(a) * c.bulletSpeed, vy: Math.sin(a) * c.bulletSpeed,
      dmg: c.dmg, wallDmg: c.wallDmg * (e.demoT > 0 ? 4 : 1),
      splash: c.splash || (e.demoT > 0 ? 46 : 0),
      pierce: !!(c.pierce || e.pierceT > 0),
      build: e.buildT > 0,
      size: c.bulletSize || 6,
      team: e.team, owner: e, life: c.range / c.bulletSpeed, color: c.bulletColor,
      lastCell: -1, hitIds: null,
    });
  }
  S.flashes.push({ x: e.x, y: e.y, team: e.team, life: 1.2 });
  return true;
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
    S.powerups.push({ type: "curacion", x: target.x, y: target.y, bob: 0 });
  }
}
/* Explosión: daña monigotes cercanos y abre boquete en el terreno. */
function explode(b, x, y) {
  burst(x, y, "#ff9d5c", 14, 260);
  burst(x, y, b.color, 8, 200);
  damageTerrainAt(S.terrain, x, y, b.wallDmg, 1);
  for (const e of S.entities) {
    if (!e.alive || e.team === b.team) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < b.splash + e.r) damage(e, b.dmg * (d < b.splash * 0.5 ? 1 : 0.55), b.owner);
  }
}

/* ---------- IA de los bots ---------- */
function botThink(e, dt) {
  const ai = e.ai;
  ai.retarget -= dt; ai.strafeT -= dt; ai.seenT -= dt; ai.unstuckT -= dt;
  /* Recarga anticipada si no hay nadie a la vista y queda poca munición. */
  const seen = visibleEnemies(e, 620);
  const target = seen.length ? seen[0] : null;
  if (!target && e.ammo <= Math.ceil(e.char.mag / 3)) startReload(e);
  if (target) { ai.seenX = target.e.x; ai.seenY = target.e.y; ai.seenT = 3; }

  let mx = 0, my = 0;
  const distCenter = Math.hypot(e.x, e.y);
  const inDanger = distCenter > S.circleR - 90;

  if (target) {
    const t = target.e;
    const ang = Math.atan2(t.y - e.y, t.x - e.x);
    e.angle = ang;
    const ideal = e.char.range * 0.55;
    if (ai.strafeT <= 0) { ai.strafeDir = Math.random() < 0.5 ? -1 : 1; ai.strafeT = rand(0.6, 1.6); }
    let radial = target.d > ideal + 40 ? 1 : target.d < ideal - 70 ? -0.8 : 0;
    /* Recargando: retrocede y se cubre en vez de quedarse vendido. */
    if (e.reloading > 0) radial = -1;
    mx = Math.cos(ang) * radial + Math.cos(ang + Math.PI / 2) * ai.strafeDir * 0.75;
    my = Math.sin(ang) * radial + Math.sin(ang + Math.PI / 2) * ai.strafeDir * 0.75;
    if (inDanger) { mx += -e.x / (distCenter || 1); my += -e.y / (distCenter || 1); }
    ai.react -= dt;
    if (ai.react <= 0 && target.d < e.char.range && e.reloading <= 0) {
      const lead = 0.35;
      const aim = Math.atan2(t.y + t.vy * lead - e.y, t.x + t.vx * lead - e.x) + rand(-0.09, 0.09);
      shoot(e, aim, 0.85);
    }
  } else {
    ai.react = rand(0.3, 0.65);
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
        const p = freePoint(Math.max(100, S.circleR * 0.85));
        ai.tx = p.x; ai.ty = p.y; ai.retarget = rand(3, 6);
      }
      goal = { x: ai.tx, y: ai.ty };
    }
    const ang = Math.atan2(goal.y - e.y, goal.x - e.x);
    mx = Math.cos(ang); my = Math.sin(ang);
    e.angle = ang;
  }
  /* Anti-atasco: si el camino está tapado por muro (o resto de muro
     destruido a medias), rodea perpendicularmente un rato. */
  const probeX = e.x + mx * (e.r + 22), probeY = e.y + my * (e.r + 22);
  if (solidAt(S.terrain, probeX, probeY)) {
    if (ai.unstuckT <= 0) { ai.unstuckT = rand(0.5, 1.0); ai.unstuckDir = Math.random() < 0.5 ? -1 : 1; }
  }
  if (ai.unstuckT > 0) {
    const px = -my * ai.unstuckDir, py = mx * ai.unstuckDir;
    mx = mx * 0.25 + px; my = my * 0.25 + py;
  }
  const len = Math.hypot(mx, my) || 1;
  return { x: mx / len, y: my / len };
}

/* ---------- Movimiento y colisión con la rejilla ---------- */
function moveEntity(e, mx, my, dt) {
  const speed = e.char.speed * (e.speedT > 0 ? 1.45 : 1);
  e.vx = mx * speed; e.vy = my * speed;
  e.x += e.vx * dt; e.y += e.vy * dt;
  if (mx || my) e.walkT += dt * 9;
  const d = Math.hypot(e.x, e.y);
  if (d > ARENA_R - e.r) { e.x *= (ARENA_R - e.r) / d; e.y *= (ARENA_R - e.r) / d; }
  /* Empuje fuera de las celdas sólidas cercanas (huecos = paso libre). */
  for (let iter = 0; iter < 2; iter++) {
    const gx0 = worldToCell(e.x - e.r), gx1 = worldToCell(e.x + e.r);
    const gy0 = worldToCell(e.y - e.r), gy1 = worldToCell(e.y + e.r);
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        if (!solidCell(S.terrain, gx, gy)) continue;
        const rx = -ARENA_R + gx * CELL, ry = -ARENA_R + gy * CELL;
        const cx = clamp(e.x, rx, rx + CELL), cy = clamp(e.y, ry, ry + CELL);
        const d2 = dist2(e.x, e.y, cx, cy);
        if (d2 < e.r * e.r) {
          if (d2 > 0.01) {
            const dd = Math.sqrt(d2);
            e.x = cx + (e.x - cx) / dd * e.r;
            e.y = cy + (e.y - cy) / dd * e.r;
          } else {
            e.y = ry - e.r;
          }
        }
      }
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
  const zoneDps = 5 + S.time / 18;

  for (const e of S.entities) {
    if (!e.alive) continue;
    e.fireCd -= dt;
    updateReload(e, dt);
    e.speedT = Math.max(0, e.speedT - dt);
    e.shieldT = Math.max(0, e.shieldT - dt);
    e.invisT = Math.max(0, e.invisT - dt);
    e.hurtT = Math.max(0, e.hurtT - dt);
    e.buildT = Math.max(0, e.buildT - dt);
    e.demoT = Math.max(0, e.demoT - dt);
    e.pierceT = Math.max(0, e.pierceT - dt);
    e.muzzleT = Math.max(0, e.muzzleT - dt);

    if (e.isPlayer) {
      let mx = input.moveX, my = input.moveY;
      if (input.keys["a"] || input.keys["arrowleft"]) mx -= 1;
      if (input.keys["d"] || input.keys["arrowright"]) mx += 1;
      if (input.keys["w"] || input.keys["arrowup"]) my -= 1;
      if (input.keys["s"] || input.keys["arrowdown"]) my += 1;
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; }
      moveEntity(e, mx, my, dt);
      if (input.reload) { startReload(e); input.reload = false; }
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

    if (Math.hypot(e.x, e.y) > S.circleR) damage(e, zoneDps * dt, null);

    for (let i = S.powerups.length - 1; i >= 0; i--) {
      const p = S.powerups[i];
      if (dist2(e.x, e.y, p.x, p.y) < (e.r + 16) * (e.r + 16)) {
        if (p.type === "curacion" && e.hp >= e.maxHp) continue;
        applyPowerup(e, p.type);
        S.powerups.splice(i, 1);
      }
    }
  }

  /* Balas: erosionan el terreno celda a celda; perforantes lo atraviesan
     destruyéndolo, explosivas abren boquete, las de muro levantan celdas. */
  for (let i = S.bullets.length - 1; i >= 0; i--) {
    const b = S.bullets[i];
    b.life -= dt;
    let dead = b.life <= 0;
    if (dead && b.build) createWallAt(S.terrain, b.x, b.y, S.entities);
    const steps = 4;
    for (let s = 0; s < steps && !dead; s++) {
      b.x += b.vx * dt / steps; b.y += b.vy * dt / steps;
      const gx = worldToCell(b.x), gy = worldToCell(b.y);
      const idx = (gx >= 0 && gy >= 0 && gx < GRID_N && gy < GRID_N) ? cellIndex(gx, gy) : -1;
      if (idx >= 0 && solidCell(S.terrain, gx, gy) && idx !== b.lastCell) {
        b.lastCell = idx;
        const destroyed = b.splash > 0
          ? damageTerrainAt(S.terrain, b.x, b.y, b.wallDmg, 1)
          : (damageCell(S.terrain, gx, gy, b.wallDmg) ? 1 : 0);
        burst(b.x, b.y, S.map.wallTop, destroyed ? 8 : 4, 170); // esquirlas pixel
        if (b.build) {
          const back = 26;
          const sp = Math.hypot(b.vx, b.vy) || 1;
          createWallAt(S.terrain, b.x - b.vx / sp * back, b.y - b.vy / sp * back, S.entities);
        }
        if (!b.pierce) { dead = true; break; }
        /* Perforante: sigue, pero pierde fuerza en cada celda. */
        b.wallDmg *= 0.75; b.dmg *= 0.9;
        if (b.wallDmg < 4) { dead = true; break; }
      }
      for (const e of S.entities) {
        if (!e.alive || e.team === b.team) continue;
        if (b.hitIds && b.hitIds.has(e)) continue;
        if (dist2(b.x, b.y, e.x, e.y) < e.r * e.r) {
          if (b.splash > 0) explode(b, b.x, b.y);
          else damage(e, b.dmg, b.owner);
          if (b.build) createWallAt(S.terrain, b.x, b.y, S.entities);
          if (b.pierce && b.splash <= 0) {
            if (!b.hitIds) b.hitIds = new Set();
            b.hitIds.add(e);
            b.dmg *= 0.7;
          } else { dead = true; }
          break;
        }
      }
      if (Math.hypot(b.x, b.y) > ARENA_R) dead = true;
    }
    if (dead) S.bullets.splice(i, 1);
  }

  S.powerTimer -= dt;
  if (S.powerTimer <= 0) {
    S.powerTimer = 4;
    if (S.powerups.length < 8) spawnPowerup();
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

  const focus = spectateTarget();
  S.camX += (focus.x - S.camX) * Math.min(1, dt * 6);
  S.camY += (focus.y - S.camY) * Math.min(1, dt * 6);
  S.shake = Math.max(0, S.shake - dt * 26);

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
  const unlockedBefore = CHARACTERS.filter(c => charUnlocked(c, S.profile)).map(c => c.id);
  const levelBefore = profileLevel(S.profile);
  S.profile.xp += xpGain;
  S.profile.matches++;
  S.profile.kills += S.player.kills;
  if (won) {
    S.profile.wins++;
    S.profile.winsByMap[S.map.id] = (S.profile.winsByMap[S.map.id] || 0) + 1;
  }
  saveProfile(S.profile);
  const levelAfter = profileLevel(S.profile);

  const unlocks = [];
  for (const c of CHARACTERS) {
    if (!unlockedBefore.includes(c.id) && charUnlocked(c, S.profile)) {
      unlocks.push("🧍 ¡Nuevo monigote desbloqueado: " + c.name + "!");
    }
  }
  if (won) {
    const arenaChar = charById(S.map.charId);
    if (arenaChar && !charUnlocked(arenaChar, S.profile)) {
      unlocks.push("🏆 Victoria en " + S.map.name + ": ya cumples ese requisito para " +
        arenaChar.name + " (falta nivel " + arenaChar.unlockLevel + ").");
    }
  }
  if (levelAfter > levelBefore && !unlocks.length) {
    unlocks.push("⭐ ¡Nivel " + levelAfter + "! Recuerda: cada monigote pide nivel + ganar en su arena.");
  }
  S.lastResult = { won, placement, kills: S.player.kills, xpGain, unlocks, level: levelAfter };
  S.screen = "end";
  if (typeof document !== "undefined") showEnd();
}

/* ---------- Dibujo (canvas, pixel art por código) ---------- */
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
  const back = dirY < -0.55;          // de espaldas: mirando hacia arriba
  const side = Math.abs(dirX) > 0.82; // de perfil
  const bob = (e.vx || e.vy) ? Math.abs(Math.sin(e.walkT)) * 3 : 0;
  const px = 3.1 * scale;
  const baseY = sy + 16 * scale - bob * scale;
  const alpha = e.invisT > 0 ? 0.35 : 1;
  /* Sombra suave. */
  c.fillStyle = "rgba(0,0,0,0.32)";
  c.beginPath(); c.ellipse(sx, sy + 5 * scale, 18 * scale, 6.5 * scale, 0, 0, Math.PI * 2); c.fill();
  /* Pies alternos al caminar, desplazados según orientación. */
  if (e.vx || e.vy) {
    const step = Math.sin(e.walkT) * 5 * scale;
    c.fillStyle = "rgba(0,0,0,0.45)";
    c.fillRect(sx - 12 * scale + step * dirX, sy + 3 * scale + step * dirY * 0.4, 8 * scale, 4 * scale);
    c.fillRect(sx + 5 * scale - step * dirX, sy + 3 * scale - step * dirY * 0.4, 8 * scale, 4 * scale);
  }
  /* Cuerpo: de perfil se estrecha un poco; de espaldas, sin cara. */
  c.save();
  c.translate(sx, baseY);
  if (side) c.scale(0.86, 1);
  c.translate(-sx, -baseY);
  drawSprite(c, e.char, sx, baseY, px, flip, alpha);
  c.restore();
  const headY = baseY - 10.5 * px;
  if (back) {
    /* Nuca: tapa la cara con el color dominante del sombrero/casco. */
    const cover = e.char.palette.H || e.char.palette.M || e.char.palette.N ||
                  e.char.palette.W || e.char.palette.K || e.char.palette.P || "#333";
    c.globalAlpha = alpha;
    c.fillStyle = cover;
    c.fillRect(sx - 3.2 * px, headY - 1.6 * px, 6.4 * px, 4.4 * px);
    c.globalAlpha = 1;
  } else if (dirY > -0.2) {
    /* Ojos mirando hacia la orientación (16 posiciones). */
    c.globalAlpha = alpha;
    c.fillStyle = "#1c1428";
    const ex = dirX * 2.2 * px, ey = dirY * 1.1 * px;
    const spread = side ? 0.9 * px : 1.8 * px;
    c.fillRect(sx - spread + ex - px * 0.45, headY + ey, px * 0.9, px * 1.1);
    if (!side) c.fillRect(sx + spread + ex - px * 0.45, headY + ey, px * 0.9, px * 1.1);
    c.globalAlpha = 1;
  }
  /* Brazo y arma en la orientación exacta, con fogonazo al disparar. */
  const handX = sx + dirX * 13 * scale;
  const handY = sy - 16 * scale + dirY * 9 * scale;
  const tipX = sx + dirX * 32 * scale;
  const tipY = sy - 16 * scale + dirY * 24 * scale;
  c.globalAlpha = alpha;
  c.strokeStyle = "#23233a"; c.lineWidth = 5 * scale; c.lineCap = "round";
  c.beginPath(); c.moveTo(handX, handY); c.lineTo(tipX, tipY); c.stroke();
  c.fillStyle = e.char.bulletColor;
  c.fillRect(tipX - 2.5 * scale, tipY - 2.5 * scale, 5 * scale, 5 * scale);
  if (e.muzzleT > 0) {
    c.fillStyle = "#fff3c4";
    const fx = tipX + dirX * 8 * scale, fy = tipY + dirY * 8 * scale;
    c.beginPath(); c.arc(fx, fy, 7 * scale, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#ffd23f";
    c.beginPath(); c.arc(fx, fy, 4 * scale, 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = 1;
  if (e.hurtT > 0) {
    c.fillStyle = "rgba(255,60,60,0.35)";
    c.beginPath(); c.arc(sx, sy - 14 * scale, 20 * scale, 0, Math.PI * 2); c.fill();
  }
  if (e.shieldT > 0) {
    c.strokeStyle = "rgba(87,230,255,0.85)"; c.lineWidth = 2.5;
    c.beginPath(); c.arc(sx, sy - 14 * scale, 27 * scale, 0, Math.PI * 2); c.stroke();
  }
  /* Recargando: arco sobre la cabeza. */
  if (e.reloading > 0) {
    const frac = 1 - e.reloading / e.char.reload;
    c.strokeStyle = "rgba(0,0,0,0.5)"; c.lineWidth = 4 * scale;
    c.beginPath(); c.arc(sx, sy - 58 * scale, 9 * scale, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = "#ffd23f";
    c.beginPath(); c.arc(sx, sy - 58 * scale, 9 * scale, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); c.stroke();
  }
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
      if (h > 0.55) ctx.fillRect(X(tx + h * 60), Y(ty + h * 40), 10 * scale, 6 * scale);
    }
  }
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
    ctx.globalAlpha = 0.3;
    ctx.drawImage(S.terrain.canvas, X(-ARENA_R) + 6 * scale, Y(-ARENA_R) + 8 * scale,
      ARENA_R * 2 * scale, ARENA_R * 2 * scale);
    ctx.globalAlpha = 1;
    ctx.drawImage(S.terrain.canvas, X(-ARENA_R), Y(-ARENA_R),
      ARENA_R * 2 * scale, ARENA_R * 2 * scale);
  }

  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const p of S.powerups) {
    const bobY = Math.sin(p.bob) * 4;
    ctx.fillStyle = "rgba(16,10,30,0.75)";
    ctx.strokeStyle = POWERUPS[p.type].color; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(X(p.x), Y(p.y) + bobY * scale, 17 * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.font = Math.round(20 * scale) + "px serif";
    ctx.fillText(POWERUPS[p.type].icon, X(p.x), Y(p.y) + bobY * scale + 1);
  }

  const viewer = spectateTarget();
  const sorted = S.entities.filter(e => e.alive).sort((a, b) => a.y - b.y);
  for (const e of sorted) {
    const sameTeam = e.team === S.player.team;
    if (!sameTeam) {
      if (e.invisT > 0) continue;
      if (!hasLineOfSight(viewer.x, viewer.y, e.x, e.y, S.map, S.terrain)) continue;
    }
    const sx = X(e.x), sy = Y(e.y);
    if (sx < -70 || sx > W + 70 || sy < -90 || sy > H + 70) continue;
    if (sameTeam) {
      ctx.strokeStyle = e.isPlayer ? "#ffd23f" : "#8be9c9"; ctx.lineWidth = 2.5;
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
      for (let i = 0; i < e.char.mag; i++) {
        ctx.fillStyle = i < e.ammo ? "#ffd23f" : "rgba(0,0,0,0.55)";
        ctx.fillRect(sx - totalW / 2 + i * (pipW + 2 * scale), sy - 38 * scale, pipW, 4 * scale);
      }
    }
  }

  for (const b of S.bullets) {
    /* Estela corta según velocidad. */
    const sp = Math.hypot(b.vx, b.vy) || 1;
    ctx.strokeStyle = b.color; ctx.globalAlpha = 0.45; ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.moveTo(X(b.x - b.vx / sp * 16), Y(b.y - b.vy / sp * 16));
    ctx.lineTo(X(b.x), Y(b.y));
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = b.color;
    const bs = b.size * scale;
    ctx.fillRect(X(b.x) - bs / 2, Y(b.y) - bs / 2, bs, bs);
  }
  for (const p of S.particles) {
    ctx.globalAlpha = clamp(p.life * 2, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(X(p.x), Y(p.y), p.size * scale, p.size * scale);
  }
  ctx.globalAlpha = 1;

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
  for (const e of S.entities) {
    if (!e.alive || e.team !== S.player.team) continue;
    mmCtx.fillStyle = e.isPlayer ? "#ffd23f" : "#8be9c9";
    mmCtx.beginPath(); mmCtx.arc(c + e.x * k, c + e.y * k, e.isPlayer ? 4 : 3.5, 0, Math.PI * 2); mmCtx.fill();
  }
}

/* ---------- Interfaz (menú, HUD, fin) ---------- */
const $ = id => document.getElementById(id);

function refreshMenu() {
  const lvl = profileLevel(S.profile);
  $("profile-level").textContent = "⭐ Nivel " + lvl;
  const cur = XP_LEVELS[Math.min(lvl, XP_LEVELS.length) - 1];
  const next = XP_LEVELS[lvl];
  $("xp-bar").style.width = next ? clamp(Math.round((S.profile.xp - cur) / (next - cur) * 100), 0, 100) + "%" : "100%";
  $("xp-text").textContent = next ? S.profile.xp + " / " + next + " XP" : S.profile.xp + " XP (máx)";

  /* Si el monigote elegido quedó bloqueado (p. ej. migración), vuelve al Vaquero. */
  if (!charUnlocked(CHARACTERS[S.selChar], S.profile)) S.selChar = 0;

  const charsEl = $("chars"); charsEl.innerHTML = "";
  CHARACTERS.forEach((ch, i) => {
    const locked = !charUnlocked(ch, S.profile);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card" + (i === S.selChar ? " selected" : "") + (locked ? " locked" : "");
    const cv = document.createElement("canvas");
    cv.width = 72; cv.height = 84;
    drawSprite(cv.getContext("2d"), ch, 36, 80, 5, false, locked ? 0.35 : 1);
    btn.appendChild(cv);
    const info = document.createElement("div");
    info.innerHTML = "<div class='name'>" + ch.name + "</div>" +
      "<div class='weapon'>" + ch.weapon + " · 🔫" + ch.mag + "</div>" +
      "<div class='desc'>" + ch.desc + "<br>❤️ " + ch.hp + " · 🏃 " + Math.round(ch.speed / 10) + "</div>" +
      (locked ? "<div class='lock'>" + charLockText(ch, S.profile) + "</div>"
              : "<div class='arena-tag'>🏟️ " + mapById(ch.arena).name + "</div>");
    btn.appendChild(info);
    btn.onclick = () => { if (!locked) { S.selChar = i; refreshMenu(); } };
    charsEl.appendChild(btn);
  });

  const mapsEl = $("maps"); mapsEl.innerHTML = "";
  MAPS.forEach((m, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card" + (i === S.selMap ? " selected" : "");
    const cv = document.createElement("canvas");
    cv.width = 84; cv.height = 84;
    const c2 = cv.getContext("2d");
    const terrain = buildTerrain(m);
    c2.fillStyle = m.groundA;
    c2.beginPath(); c2.arc(42, 42, 40, 0, Math.PI * 2); c2.fill();
    if (terrain.canvas) {
      c2.save();
      c2.beginPath(); c2.arc(42, 42, 40, 0, Math.PI * 2); c2.clip();
      c2.imageSmoothingEnabled = false;
      c2.drawImage(terrain.canvas, 2, 2, 80, 80);
      c2.restore();
    }
    btn.appendChild(cv);
    const owner = charById(m.charId);
    const wonHere = (S.profile.winsByMap[m.id] || 0) >= 1;
    const info = document.createElement("div");
    info.innerHTML = "<div class='name'>" + m.name + "</div><div class='desc'>" + m.desc + "</div>" +
      "<div class='arena-tag'>" + (wonHere ? "✅ Ganada · " : "🏆 Gana aquí para ") +
      (wonHere ? owner.name : "desbloquear a " + owner.name) + "</div>";
    btn.appendChild(info);
    btn.onclick = () => { S.selMap = i; refreshMenu(); };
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
  const hpBar = $("hp-bar");
  hpBar.style.width = hpPct + "%";
  hpBar.className = hpPct <= 30 ? "low" : "";
  $("hp-text").textContent = Math.ceil(p.hp) + " / " + p.maxHp;
  /* Munición y recarga. */
  const ammoEl = $("ammo");
  if (ammoEl) {
    if (p.reloading > 0) {
      const frac = Math.round((1 - p.reloading / p.char.reload) * 100);
      ammoEl.textContent = "🔄 Recargando… " + frac + "%";
      ammoEl.className = "reloading";
    } else {
      ammoEl.textContent = "🔫 " + "▮".repeat(p.ammo) + "▯".repeat(Math.max(0, p.char.mag - p.ammo)) +
        " " + p.ammo + "/" + p.char.mag;
      ammoEl.className = p.ammo <= 1 ? "low-ammo" : "";
    }
  }
  const fx = [];
  if (p.speedT > 0) fx.push("⚡ " + p.speedT.toFixed(0) + "s");
  if (p.shieldT > 0) fx.push("🛡️ " + p.shieldT.toFixed(0) + "s");
  if (p.invisT > 0) fx.push("👻 " + p.invisT.toFixed(0) + "s");
  if (p.buildT > 0) fx.push("🧱 " + p.buildT.toFixed(0) + "s");
  if (p.demoT > 0) fx.push("💥 " + p.demoT.toFixed(0) + "s");
  if (p.pierceT > 0) fx.push("🏹 " + p.pierceT.toFixed(0) + "s");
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

/* ---------- Entrada ---------- */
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

  window.addEventListener("keydown", ev => {
    const k = ev.key.toLowerCase();
    input.keys[k] = true;
    if (k === "r") input.reload = true;
  });
  window.addEventListener("keyup", ev => { input.keys[ev.key.toLowerCase()] = false; });

  const autoBtn = $("btn-auto");
  const autoOn = ev => { ev.preventDefault(); input.auto = true; autoBtn.classList.add("active"); };
  const autoOff = ev => { ev.preventDefault(); input.auto = false; autoBtn.classList.remove("active"); };
  autoBtn.addEventListener("pointerdown", autoOn);
  autoBtn.addEventListener("pointerup", autoOff);
  autoBtn.addEventListener("pointerleave", autoOff);
  autoBtn.addEventListener("pointercancel", autoOff);
  const reloadBtn = $("btn-reload");
  if (reloadBtn) {
    reloadBtn.addEventListener("pointerdown", ev => { ev.preventDefault(); input.reload = true; });
  }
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
    CHARACTERS, MAPS, CIRCLE_PHASES, ARENA_R, CELL, GRID_N, XP_LEVELS,
    pointInRect, segmentIntersectsCircle, segmentIntersectsRect,
    hasLineOfSight, circleRadiusAt, levelForXp, orientationIndex,
    buildTerrain, solidAt, solidCell, damageCell, damageTerrainAt, createWallAt,
    normalizeProfile, profileLevel, charUnlocked, charLockText, charById, mapById,
    makeEntity, startReload, updateReload, shoot,
    S, startMatch, update,
  };
}
