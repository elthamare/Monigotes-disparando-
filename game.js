"use strict";
/* ============================================================
   MONIGOTES DISPARANDO — v1.4 web (solo/dúos contra bots)
   Novedades v1.4: niebla de línea de visión, más coberturas,
   muro con alcance y pared en arco, disparo doble y rebote,
   teletransportes y movilidad temática fija (saltos, tirolinas,
   tubos), sonido WebAudio, feedback de combate, dash, caja de
   suministros, bots con personalidad y dificultad, estadísticas,
   cosméticos, clima/huellas/casquillos, vibración y PWA offline.
   Vanilla; GitHub Pages.
   La lógica pura se exporta para tests en Node.
   ============================================================ */

/* ---------- Constantes de partida ---------- */
const ARENA_R = 1350; // v1.2: +50% de radio = 2,25x superficie
const MATCH_SECONDS = 195;
const PLAYER_R = 18;
const VIEW_W = 1275; // v1.3: +11,8 % de vista (1140 -> 1275 u); en 16:9 se ven 717 u de alto (antes 641)
const MAX_PARTICLES = 420;  // presupuesto de partículas (calidad alta)
const MAX_LIGHTS = 24;      // luces dinámicas simultáneas (calidad alta)
const MAX_DEATH_FX = 4;     // secuencias de muerte simultáneas
const QUICK_FIRE_FACTOR = 0.9; // toque corto: un disparo asistido
const WALL_BUILD_RANGE = 260;  // alcance fijo del disparo-muro (u)
const WALL_BUILD_CELLS = 9;    // celdas de la pared en arco
const WALL_BUILD_CD = 1.4;     // enfriamiento entre muros levantados (s)
const FOG_VIEW_DIST = 820;     // radio de visión con niebla (u)
const DASH_CD = 2.6, DASH_TIME = 0.18, DASH_SPEED = 640;
const PORTAL_CD = 6;           // enfriamiento de teletransporte por jugador
const CRATE_TIME = 82;         // segundo en que cae la caja de suministros
const MAX_DECALS = 140, MAX_FOOTPRINTS = 170;
const TAP_MAX_MS = 260;
const TAP_MAX_PX = 18;
const MAP_SCALE = 1.45; // las formas v1.1 se escalan a la arena v1.2
const CELL = 15;                       // tamaño de cada "píxel" destructible del mundo
const GRID_N = Math.ceil((ARENA_R * 2) / CELL); // 180 x 180 celdas
/* Curva de XP v1.1, mucho más exigente: desbloquear monigotes cuesta. */
const XP_LEVELS = [0, 150, 400, 800, 1400, 2200, 3300, 4700, 6500, 8800];
const XP_LEVELS_V1 = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500]; // para migrar perfiles
const CIRCLE_PHASES = [
  [45, 75, 0.72],
  [100, 130, 0.45],
  [145, 168, 0.22],
  [172, 188, 0.08],
];

/* ---------- Personajes ----------
   sprite: filas de píxeles, letra = color de paleta, '.' transparente.
   mag = balas por cargador; regenDelay = segundos sin disparar
   antes de regenerar munición; regenRate = balas/segundo que
   regenera si te quedan balas; fullReload = segundos de recarga
   completa si vacías a cero (devuelve todo el cargador de golpe);
   mass = inercia; weight = peso visual del paso;
   spread = dispersión base (radianes); wallDmg = daño al terreno. */
const CHARACTERS = [
  {
    id: "vaquero", name: "El Vaquero", weapon: "Revólver", unlockLevel: 1, arena: "desierto",
    desc: "Equilibrado en todo. El clásico del oeste.",
    hp: 100, speed: 190, fireRate: 3.2, dmg: 13, bulletSpeed: 660, spread: 0.055, pellets: 1, range: 560,
    mag: 6, regenDelay: 0.65, regenRate: 2.6, fullReload: 2.35, mass: 1.0, weight: 1.0, wallDmg: 16, bulletColor: "#ffd23f",
    palette: { H: "#8a5a2b", S: "#f2c184", C: "#b33a3a", P: "#3a4a8a", B: "#4a2f18", G: "#d9d9d9" },
    sprite: ["...HHHHHH...","..HHHHHHHH..",".HHHHHHHHHH.","...SSSSSS...","...S.SS.S...","...SSSSSS...","..CCCCCCCC..",".SCCCCCCCCS.",".S.CCCCCC.G.","...PPPPPP...","...PP..PP...","...PP..PP...","..BBB..BBB.."],
  },
  {
    id: "robot", name: "Robo-Tanque", weapon: "Escopeta de chatarra", unlockLevel: 1, arena: "estacion",
    desc: "Lento y duro de pelar. De cerca, devastador… y demuele muros.",
    hp: 165, speed: 148, fireRate: 1.15, dmg: 9, bulletSpeed: 580, spread: 0.17, pellets: 5, range: 380,
    mag: 4, regenDelay: 0.8, regenRate: 1.3, fullReload: 2.8, mass: 1.7, weight: 1.8, wallDmg: 9, bulletColor: "#ff9d5c",
    palette: { M: "#9aa7b8", D: "#4c5a6e", E: "#57e6ff", R: "#ff5d5d", B: "#2e3745" },
    sprite: [".....RR.....",".....MM.....","..MMMMMMMM..","..MEE..EEM..","..MMMMMMMM..","...DDDDDD...",".MMMMMMMMMM.",".MDMDDDDMDM.",".M.MDDDDM.M.","...DDDDDD...","...DD..DD...","...DD..DD...","..BBB..BBB.."],
  },
  {
    id: "ninja", name: "Ninja Veloz", weapon: "Shurikens", unlockLevel: 3, arena: "templo",
    desc: "Rapidísimo y frágil. Entra, pincha y desaparece.",
    hp: 75, speed: 252, fireRate: 5.2, dmg: 8, bulletSpeed: 740, spread: 0.075, pellets: 1, range: 500,
    mag: 10, regenDelay: 0.5, regenRate: 4.7, fullReload: 2.2, mass: 0.65, weight: 0.55, wallDmg: 7, bulletColor: "#c9f2ff",
    palette: { N: "#23233a", S: "#f2c184", R: "#ff5d5d", W: "#e8e8f2" },
    sprite: ["...NNNNNN...","..NNNNNNNN.R","..NSSSSSSN..","..NS.NN.SN..","..NNNNNNNN..","...NNNNNN...","..NNNNNNNN..",".SNNRRRRNNS.",".S.NNNNNN...","...NN..NN...","...NN..NN...","..NN....NN..",".WWW....WWW."],
  },
  {
    id: "astronauta", name: "La Astronauta", weapon: "Rifle de plasma", unlockLevel: 4, arena: "luna",
    desc: "Disparo lento y potente. Un impacto se nota, también en el muro.",
    hp: 110, speed: 174, fireRate: 1.5, dmg: 30, bulletSpeed: 840, spread: 0.022, pellets: 1, range: 680,
    mag: 5, regenDelay: 0.75, regenRate: 1.55, fullReload: 3.0, mass: 1.15, weight: 1.2, wallDmg: 34, bulletColor: "#8be9c9",
    palette: { W: "#eef1f6", V: "#2b6cb0", O: "#ff8c42", D: "#8a97a8" },
    sprite: ["...WWWWWW...","..WWVVVVWW..","..WVWWWWVW..","..WWVVVVWW..","...WWWWWW...","..WWOOOOWWW.",".WWWWWWWWWW.",".WW.WWWW.WW.","....WWWW....","...WW..WW...","...WW..WW...","...WW..WW...","..DDD..DDD.."],
  },
  {
    id: "pirata", name: "La Pirata", weapon: "Trabucazo", unlockLevel: 5, arena: "isla",
    desc: "Un trabucazo de metralla y a recargar tras un barril.",
    hp: 120, speed: 178, fireRate: 0.95, dmg: 7, bulletSpeed: 620, spread: 0.24, pellets: 7, range: 420,
    mag: 3, regenDelay: 0.9, regenRate: 0.95, fullReload: 2.7, mass: 1.1, weight: 1.1, wallDmg: 8, bulletColor: "#ffe08a",
    palette: { K: "#2b2b3a", S: "#e8a878", R: "#c22f4e", W: "#f4ead5", G: "#ffd23f", B: "#4a2f18" },
    sprite: ["..KKKKKKKK..",".KKKKKKKKKK.","..KSSSSSSK..","..KS.KK.SKG.","...SSSSSS...","..RRRRRRRR..",".SRRWWWW RRS".replace(" ","R"),".S.RRRRRR...","...BBBBBB...","...KK..KK...","...KK..KK...","...KK..KK...","..BBB..BBB.."],
  },
  {
    id: "mago", name: "El Mago", weapon: "Orbe arcano", unlockLevel: 6, arena: "bosque",
    desc: "Orbes lentos que explotan: daño en área y boquetes en el muro.",
    hp: 90, speed: 182, fireRate: 1.3, dmg: 22, bulletSpeed: 500, spread: 0.04, pellets: 1, range: 560,
    mag: 4, regenDelay: 0.8, regenRate: 1.2, fullReload: 3.0, mass: 0.85, weight: 0.8, wallDmg: 26, splash: 62, bulletSize: 9, bulletColor: "#c9b8ff",
    palette: { P: "#5b3a9e", S: "#f2c184", W: "#e8e8f2", G: "#ffd23f", D: "#3a2566" },
    sprite: [".....PP.....","....PPPP....","...PPPPPP...","..PPPPPPPP.G","...SSSSSS...","...S.SS.S...","...WWWWWW...","..PPPPPPPP..",".SPPGGGGPPS.",".S.PPPPPP...","...PPPPPP...","...PP..PP...","..DDD..DDD.."],
  },
  {
    id: "caballera", name: "La Caballera", weapon: "Ballesta pesada", unlockLevel: 7, arena: "castillo",
    desc: "Virotes que atraviesan monigotes y muros blandos.",
    hp: 135, speed: 166, fireRate: 1.7, dmg: 24, bulletSpeed: 920, spread: 0.016, pellets: 1, range: 720,
    mag: 4, regenDelay: 0.7, regenRate: 1.4, fullReload: 2.6, mass: 1.35, weight: 1.45, wallDmg: 20, pierce: true, bulletColor: "#f4ead5",
    palette: { M: "#c7d0dd", D: "#6e7f9e", R: "#b33a3a", G: "#ffd23f", B: "#2e3745" },
    sprite: [".....RR.....","...MMMMMM...","..MMMMMMMM..","..MMDDDDMM..","..MMMMMMMM..","...MMMMMM...","..MMMMMMMM..",".MMMMGGMMMM.",".MM.MMMM.MM.","...DDDDDD...","...DD..DD...","...DD..DD...","..BBB..BBB.."],
  },
  {
    id: "cavernicola", name: "El Cavernícola", weapon: "Pedradas", unlockLevel: 8, arena: "cueva",
    desc: "Piedras enormes que aplastan y abren paso a golpes.",
    hp: 150, speed: 170, fireRate: 1.1, dmg: 26, bulletSpeed: 550, spread: 0.085, pellets: 1, range: 480,
    mag: 4, regenDelay: 0.85, regenRate: 1.15, fullReload: 3.1, mass: 1.5, weight: 1.6, wallDmg: 40, splash: 48, bulletSize: 10, bulletColor: "#d9c9a8",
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
    id: "desierto", name: "Cañón del Desierto", charId: "vaquero", seed: 11, hardness: 16,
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
    id: "estacion", name: "Estación Orbital", charId: "robot", seed: 22, hardness: 24,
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
    id: "templo", name: "Templo de Bambú", charId: "ninja", seed: 33, hardness: 12,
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
    id: "luna", name: "Base Lunar", charId: "astronauta", seed: 44, hardness: 19,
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
    id: "isla", name: "Isla del Tesoro", charId: "pirata", seed: 55, hardness: 15,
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
    id: "bosque", name: "Bosque Encantado", charId: "mago", seed: 66, hardness: 16,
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
    id: "castillo", name: "Castillo del Reino", charId: "caballera", seed: 77, hardness: 26,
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
    id: "cueva", name: "Cueva Volcánica", charId: "cavernicola", seed: 88, hardness: 21,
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

/* Sin invisibilidad desde v1.3 (rompía el juego). Su probabilidad se
   reparte con pesos: velocidad/curación algo más frecuentes, escudo
   y demoledor algo menos, para no desequilibrar. */
const POWERUPS = {
  velocidad:    { icon: "⚡", color: "#ffd23f", label: "Velocidad", weight: 1.2 },
  escudo:       { icon: "🛡️", color: "#57e6ff", label: "Escudo", weight: 0.9 },
  curacion:     { icon: "❤️", color: "#ff5d5d", label: "Curación", weight: 1.1 },
  muro:         { icon: "🧱", color: "#e8a878", label: "Disparos-muro", weight: 1.0 },
  demoledor:    { icon: "💥", color: "#ff7a3a", label: "Demoledor", weight: 0.9 },
  perforante:   { icon: "🏹", color: "#8be9c9", label: "Perforante", weight: 1.0 },
  doble:        { icon: "✌️", color: "#ff8ce6", label: "Disparo doble", weight: 0.85 },
  rebote:       { icon: "🪃", color: "#ffe08a", label: "Rebote", weight: 0.85 },
};
/* Dificultad: reacción, error de puntería y cadencia de los bots.
   Sin trampas de visión: ven lo mismo que tú. */
const DIFFICULTIES = {
  facil:   { label: "Fácil",   react: [0.75, 1.15], aimErr: 0.16, rate: 0.62, aggression: 0.75 },
  normal:  { label: "Normal",  react: [0.45, 0.85], aimErr: 0.09, rate: 0.78, aggression: 1.0 },
  dificil: { label: "Difícil", react: [0.22, 0.45], aimErr: 0.045, rate: 0.92, aggression: 1.25 },
};
/* Personalidades de bot: cómo juegan, no cuánto ven. */
const PERSONALITIES = {
  agresivo:   { label: "Agresivo",   idealMul: 0.72, chase: 1.0, powerupR: 380, strafe: 0.95 },
  camper:     { label: "Camper",     idealMul: 1.12, chase: 0.25, powerupR: 300, strafe: 0.45 },
  carronero:  { label: "Carroñero",  idealMul: 0.95, chase: 0.55, powerupR: 900, strafe: 0.7 },
  equilibrado:{ label: "Equilibrado",idealMul: 1.0,  chase: 0.7, powerupR: 560, strafe: 0.75 },
};
const PERSONALITY_IDS = Object.keys(PERSONALITIES);
/* Cosméticos por nivel: color de anillo y estela del jugador.
   Solo aspecto, cero ventaja estadística. */
const COSMETICS = [
  { id: "clasico", name: "Clásico", level: 1, ring: "#ffd23f", trail: null },
  { id: "menta",   name: "Menta",   level: 2, ring: "#8be9c9", trail: "#8be9c9" },
  { id: "neon",    name: "Neón",    level: 4, ring: "#57e6ff", trail: "#57e6ff" },
  { id: "magenta", name: "Magenta", level: 6, ring: "#ff8ce6", trail: "#ff8ce6" },
  { id: "oro",     name: "Oro",     level: 8, ring: "#ffe08a", trail: "#ffd23f" },
];
function cosmeticById(id) { return COSMETICS.find(c => c.id === id) || COSMETICS[0]; }
function cosmeticUnlocked(cos, profile) { return profileLevel(profile) >= cos.level; }
/* Movilidad temática fija por arena + clima + dirección de luz. */
const ARENA_EXTRAS = {
  desierto: { mobility: "tirolina", weather: "arena",  lightAngle: -0.7 },
  estacion: { mobility: "tubo",     weather: "chispas",lightAngle: 0.4 },
  templo:   { mobility: "salto",    weather: "hojas",  lightAngle: -1.1 },
  luna:     { mobility: "salto",    weather: "polvo",  lightAngle: 2.6 },
  isla:     { mobility: "tirolina", weather: "hojas",  lightAngle: -0.5 },
  bosque:   { mobility: "salto",    weather: "hojas",  lightAngle: -1.3 },
  castillo: { mobility: "tubo",     weather: "polvo",  lightAngle: 0.9 },
  cueva:    { mobility: "tubo",     weather: "brasas", lightAngle: 1.8 },
};
function arenaExtras(map) {
  return ARENA_EXTRAS[map.id] || { mobility: "salto", weather: "polvo", lightAngle: -0.8 };
}
/* Elementos fijos de la arena: un par de teletransportes opuestos y
   dos elementos de movilidad temática, siempre en el mismo sitio
   (deterministas por semilla del mapa). */
function arenaFeatures(map) {
  const rnd = seededRng((map.seed || 7) * 104729);
  const baseA = rnd() * Math.PI * 2;
  const portalR = 800;
  const portals = [0, 1].map(i => {
    const a = baseA + i * Math.PI;
    return { x: Math.cos(a) * portalR, y: Math.sin(a) * portalR, id: i };
  });
  const kind = arenaExtras(map).mobility;
  const mobility = [];
  for (let i = 0; i < 2; i++) {
    const a = baseA + Math.PI / 2 + i * Math.PI + (rnd() - 0.5) * 0.5;
    const d = 560 + rnd() * 160;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (kind === "tirolina") {
      const dir = a + Math.PI / 2;
      mobility.push({ kind, x, y, x2: x + Math.cos(dir) * 620, y2: y + Math.sin(dir) * 620 });
    } else if (kind === "tubo") {
      const a2 = a + Math.PI * (0.75 + rnd() * 0.2);
      mobility.push({ kind, x, y, x2: Math.cos(a2) * d, y2: Math.sin(a2) * d });
    } else {
      const dir = a + Math.PI; // salta hacia el centro, sobre los muros
      mobility.push({ kind, x, y, x2: x + Math.cos(dir) * 380, y2: y + Math.sin(dir) * 380 });
    }
  }
  return { portals, mobility };
}
function weightedPowerupType(r) {
  const types = Object.keys(POWERUPS);
  const total = types.reduce((a, t) => a + POWERUPS[t].weight, 0);
  let x = (r === undefined ? Math.random() : r) * total;
  for (const t of types) { x -= POWERUPS[t].weight; if (x < 0) return t; }
  return types[types.length - 1];
}
/* Vista vertical en unidades del mundo para una pantalla dada. */
function viewHeightFor(w, h) { return VIEW_W * h / w; }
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
/* Obstáculos extra deterministas v1.2: masas grandes y continuas
   (muros largos en L, arcos de rocas) donde abrir un paso a disparos
   crea atajos y troneras útiles, no bloquecitos sueltos. */
function extraObstacles(map) {
  if (!map.seed) return { rects: [], circles: [] };
  const rnd = seededRng(map.seed * 7919);
  const rects = [], circles = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + rnd() * 0.35;
    const d = 330 + rnd() * 760;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    const kind = rnd();
    if (kind < 0.42) {
      /* Muro largo grueso, a veces en L. */
      const len = 320 + rnd() * 300, th = 38 + rnd() * 20;
      if (rnd() < 0.5) rects.push({ x: x - len / 2, y: y - th / 2, w: len, h: th });
      else rects.push({ x: x - th / 2, y: y - len / 2, w: th, h: len });
      if (rnd() < 0.55) {
        const len2 = 180 + rnd() * 180;
        rects.push({ x: x - th / 2, y: y - th / 2, w: th, h: len2 });
      }
    } else if (kind < 0.75) {
      /* Arco/cadena continua de rocas o árboles. */
      const dir = rnd() * Math.PI * 2, n = 5 + Math.floor(rnd() * 4);
      for (let j = 0; j < n; j++) {
        const t = (j - (n - 1) / 2) * 62;
        const bend = Math.sin(j / (n - 1) * Math.PI) * 55;
        circles.push({
          x: x + Math.cos(dir) * t - Math.sin(dir) * bend,
          y: y + Math.sin(dir) * t + Math.cos(dir) * bend,
          r: 42 + rnd() * 22,
        });
      }
    } else {
      circles.push({ x, y, r: 62 + rnd() * 38 });
      circles.push({ x: x + 70, y: y + 30, r: 44 + rnd() * 20 });
    }
  }
  /* Racimos de cobertura v1.4 en tres anillos: formas en L, U y
     zigzag con huecos de disparo, para asomar-disparar-esconderse
     y flanquear. Pasillos entre racimos = rutas de rotación. */
  const rings = [430, 770, 1090];
  rings.forEach((ringR, ri) => {
    const n = 6 + ri * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ri * 0.37 + rnd() * 0.22;
      const x = Math.cos(a) * ringR, y = Math.sin(a) * ringR;
      const th = 34 + rnd() * 10, len = 190 + rnd() * 130;
      const horiz = rnd() < 0.5, shape = rnd();
      const seg = (cx, cy, l, horizontal) => rects.push(horizontal
        ? { x: cx - l / 2, y: cy - th / 2, w: l, h: th }
        : { x: cx - th / 2, y: cy - l / 2, w: th, h: l });
      seg(x, y, len, horiz);
      if (shape < 0.4) {          /* L */
        seg(x + (horiz ? len / 2 : 0), y + (horiz ? 0 : len / 2), len * 0.62, !horiz);
      } else if (shape < 0.72) {  /* U con boca */
        seg(x + (horiz ? -len / 2 : -len * 0.31), y + (horiz ? len * 0.31 : -len / 2), len * 0.62, !horiz);
        seg(x + (horiz ? len / 2 : len * 0.31), y + (horiz ? len * 0.31 : len / 2), len * 0.62, !horiz);
      } else {                    /* zigzag con hueco central */
        seg(x + (horiz ? len * 0.42 : th * 1.6), y + (horiz ? th * 1.6 : len * 0.42), len * 0.7, horiz);
      }
      if (rnd() < 0.5) circles.push({ x: x + (rnd() - 0.5) * 160, y: y + (rnd() - 0.5) * 160, r: 36 + rnd() * 18 });
    }
  });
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
  const sc = map.seed ? MAP_SCALE : 1;
  const baseRects = map.rects.map(r => ({ x: r.x * sc, y: r.y * sc, w: r.w * 1.18, h: r.h * 1.18 }));
  const baseCircles = map.circles.map(c => ({ x: c.x * sc, y: c.y * sc, r: c.r * 1.25 }));
  const rects = baseRects.concat(extra.rects);
  const circles = baseCircles.concat(extra.circles);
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
  const empty = (x, y) => x < 0 || y < 0 || x >= GRID_N || y >= GRID_N || !terrain.type[cellIndex(x, y)];
  const edgeTop = empty(gx, gy - 1), edgeBot = empty(gx, gy + 1);
  const edgeSide = empty(gx - 1, gy) || empty(gx + 1, gy);
  if (edgeTop && terrain.type[idx] !== 3) hex = map.wallTop;
  let [r, g, b] = hexRgb(hex);
  const frac = terrain.hp[idx] / Math.max(1, terrain.max[idx]);
  /* Silueta: borde inferior/lateral muy oscuro, interior texturado.
     Así lo sólido se distingue del suelo de un vistazo. */
  let shade = edgeBot ? 0.38 : edgeSide ? 0.58 : edgeTop ? 1.18 : 0.95;
  shade *= 0.62 + 0.38 * frac; // grietas al perder vida
  const hash = (gx * 374761393 + gy * 668265263) >>> 0;
  const noise = 0.86 + ((hash >> 8) % 7) * 0.045;
  const speckle = (hash % 11 === 0) ? 1.22 : (hash % 13 === 0 ? 0.72 : 1);
  d[o] = Math.min(255, r * shade * noise * speckle);
  d[o + 1] = Math.min(255, g * shade * noise * speckle);
  d[o + 2] = Math.min(255, b * shade * noise * speckle);
  d[o + 3] = 255;
}
function refreshCell(terrain, gx, gy) {
  if (!terrain.ctx) return;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = gx + dx, ny = gy + dy;
    if (nx >= 0 && ny >= 0 && nx < GRID_N && ny < GRID_N) paintCell(terrain, nx, ny);
  }
  const x0 = Math.max(0, gx - 1), y0 = Math.max(0, gy - 1);
  terrain.ctx.putImageData(terrain.img, 0, 0, x0, y0,
    Math.min(3, GRID_N - x0), Math.min(3, GRID_N - y0));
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
      terrain.hp[idx] = 18; terrain.max[idx] = 18;
      terrain.solidCount++;
      refreshCell(terrain, cx, cy);
      created++;
    }
  }
  return created;
}
/* Pared en arco del power-up de muro v1.4: 7-9 celdas perpendiculares
   al disparo con ligera curvatura hacia el tirador. Destructible,
   no tapa monigotes. Devuelve celdas creadas. */
function createWallArc(terrain, x, y, angle, entities) {
  const px = -Math.sin(angle), py = Math.cos(angle);   // perpendicular
  const fx = Math.cos(angle), fy = Math.sin(angle);    // frente
  let created = 0;
  const half = Math.floor(WALL_BUILD_CELLS / 2);
  for (let i = -half; i <= half; i++) {
    const bow = (1 - Math.abs(i) / (half + 0.5)) * CELL * 0.9; // arco
    const wx = x + px * i * CELL + fx * bow;
    const wy = y + py * i * CELL + fy * bow;
    created += createWallCell(terrain, wx, wy, entities);
    if (Math.abs(i) < half) // segunda fila parcial: pared con cuerpo
      created += createWallCell(terrain, wx - fx * CELL, wy - fy * CELL, entities);
  }
  return created;
}
function createWallCell(terrain, wx, wy, entities) {
  if (wx * wx + wy * wy > (ARENA_R - 12) * (ARENA_R - 12)) return 0;
  const gx = worldToCell(wx), gy = worldToCell(wy);
  if (gx < 0 || gy < 0 || gx >= GRID_N || gy >= GRID_N) return 0;
  const idx = cellIndex(gx, gy);
  if (terrain.type[idx]) return 0;
  const cx = -ARENA_R + (gx + 0.5) * CELL, cy = -ARENA_R + (gy + 0.5) * CELL;
  for (const e of entities || []) {
    if (e.alive && dist2(cx, cy, e.x, e.y) < (e.r + CELL * 0.8) * (e.r + CELL * 0.8)) return 0;
  }
  terrain.type[idx] = 3;
  terrain.hp[idx] = 20; terrain.max[idx] = 20;
  terrain.solidCount++;
  refreshCell(terrain, gx, gy);
  return 1;
}
/* Limpia un disco de terreno (portales, movilidad, caja): esos
   puntos fijos nunca nacen dentro de un muro. */
function clearDisc(terrain, x, y, radius) {
  const r = Math.ceil(radius / CELL);
  const gx0 = worldToCell(x), gy0 = worldToCell(y);
  let cleared = 0;
  for (let gy = gy0 - r; gy <= gy0 + r; gy++) {
    for (let gx = gx0 - r; gx <= gx0 + r; gx++) {
      if (gx < 0 || gy < 0 || gx >= GRID_N || gy >= GRID_N) continue;
      const cx = -ARENA_R + (gx + 0.5) * CELL, cy = -ARENA_R + (gy + 0.5) * CELL;
      if (dist2(cx, cy, x, y) > radius * radius) continue;
      const idx = cellIndex(gx, gy);
      if (terrain.type[idx]) {
        terrain.type[idx] = 0; terrain.hp[idx] = 0;
        terrain.solidCount--; cleared++;
        refreshCell(terrain, gx, gy);
      }
    }
  }
  return cleared;
}
/* ¿Se ve un punto desde otro? (niebla de visión y feedback) */
function pointVisible(vx, vy, x, y, terrain) {
  if (dist2(vx, vy, x, y) > FOG_VIEW_DIST * FOG_VIEW_DIST) return false;
  return hasLineOfSight(vx, vy, x, y, null, terrain);
}
/* Polígono de visibilidad: rayos en abanico que paran en el primer
   muro. Una pasada por frame; nº de rayos según calidad. */
function visibilityPolygon(vx, vy, terrain, rays) {
  const n = rays || 72;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    let d = FOG_VIEW_DIST;
    const steps = Math.ceil(FOG_VIEW_DIST / (CELL * 0.75));
    for (let st = 2; st <= steps; st++) {
      const dd = st * CELL * 0.75;
      if (terrain && solidAt(terrain, vx + dx * dd, vy + dy * dd)) { d = dd; break; }
    }
    pts.push({ x: vx + dx * d, y: vy + dy * d });
  }
  return pts;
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
        if (now - this.lastShot < 45) return; // no saturar con 15 tiradores
        this.lastShot = now;
        const base = { vaquero: 720, robot: 300, ninja: 1250, astronauta: 980,
          pirata: 260, mago: 520, caballera: 860, cavernicola: 210 }[charId] || 620;
        this.tone(base, 0.09, "square", 0.11 * v, base * 0.45);
        this.noise(0.06, 0.10 * v, 2400);
        break;
      }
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
  /* Música retro: arpegio menor sencillo + bajo, en bucle. */
  updateMusic(playing) {
    if (!this.ctx || this.muted || !playing) return;
    const now = this.ctx.currentTime;
    if (this.musicNext < now) this.musicNext = now + 0.05;
    const stepDur = 0.21;
    const arp = [220, 261.6, 329.6, 440, 329.6, 261.6, 196, 246.9,
                 220, 261.6, 329.6, 523.3, 440, 329.6, 261.6, 196];
    while (this.musicNext < now + 0.35) {
      const i = this.musicStep % arp.length;
      const when = this.musicNext;
      const mk = (freq, dur, type, vol) => {
        const o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = type; o.frequency.value = freq;
        g.gain.setValueAtTime(vol, when);
        g.gain.exponentialRampToValueAtTime(0.001, when + dur);
        o.connect(g); g.connect(this.musicGain);
        o.start(when); o.stop(when + dur + 0.02);
      };
      mk(arp[i], stepDur * 0.95, "square", 0.32);
      if (i % 4 === 0) mk(arp[i] / 2, stepDur * 3.6, "triangle", 0.5);
      if (i % 8 === 4) mk(arp[i] * 1.5, stepDur * 1.8, "sine", 0.22);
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

/* ---------- Estado del juego ---------- */
const S = {
  screen: "menu",
  profile: null,
  selChar: 0, selMap: 0, mode: "solo",
  map: null, terrain: null, entities: [], bullets: [], powerups: [], particles: [], flashes: [],
  lights: [], deathFx: [], focusHold: null,
  quality: { level: 1, emaMs: 16.7, frames: 0 },
  critters: [], flora: [], pickupFx: [], screenFlash: null, ambientT: 0,
  features: null, crate: null, dmgNumbers: [], killFeed: [], decals: [],
  footprints: [], weather: [], fogMemory: [], fogTimer: 0,
  hurtDir: null, killFlashT: 0, banner: null, difficulty: "normal",
  player: null, time: 0, circleR: ARENA_R, powerTimer: 0, endTimer: -1, xpAwarded: false,
  camX: 0, camY: 0, shake: 0, lastResult: null,
};
const input = {
  moveX: 0, moveY: 0, aimX: 0, aimY: 0, firing: false,
  keys: {}, mouseX: 0, mouseY: 0, mouseDown: false,
  joyMove: null, joyAim: null, pendingAim: null, quickShot: false,
  dashQueued: false, lastMoveTapT: -9999, lastMoveTapX: 0, lastMoveTapY: 0,
  mouseDownT: 0, mouseStartX: 0, mouseStartY: 0, mouseMoved: 0,
};
function rand(a, b) { return a + Math.random() * (b - a); }
function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function makeEntity(charIdx, team, isPlayer, name, x, y) {
  const c = CHARACTERS[charIdx];
  return {
    char: c, charIdx, team, isPlayer, name, x, y, vx: 0, vy: 0, r: PLAYER_R,
    hp: c.hp, maxHp: c.hp, angle: rand(0, Math.PI * 2), fireCd: rand(0.2, 0.8),
    ammo: c.mag, sinceShot: 9, bloom: 0, straightT: 0, stepPhase: rand(0, 9),
    alive: true, kills: 0, speedT: 0, shieldT: 0, hurtT: 0, walkT: rand(0, 9),
    reloadT: 0, reloadTotal: 0,
    buildT: 0, demoT: 0, pierceT: 0, muzzleT: 0,
    doubleT: 0, bounceT: 0, buildCd: 0,
    dashCd: 0, dashT: 0, dashDx: 0, dashDy: 0,
    portalCd: 0, mobilityCd: 0, transit: null, hidden: false, z: 0,
    personality: isPlayer ? "equilibrado" : PERSONALITY_IDS[Math.floor(Math.random() * PERSONALITY_IDS.length)],
    lastStepMark: 0,
    ai: { tx: x, ty: y, retarget: 0, strafeDir: 1, strafeT: 0, react: rand(0.45, 0.85),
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
  S.lights = []; S.deathFx = []; S.focusHold = null;
  S.critters = []; S.flora = []; S.pickupFx = []; S.screenFlash = null; S.ambientT = 0;
  S.dmgNumbers = []; S.killFeed = []; S.decals = []; S.footprints = [];
  S.weather = []; S.fogMemory = []; S.fogTimer = 0;
  S.hurtDir = null; S.killFlashT = 0; S.banner = null;
  S.difficulty = (S.profile && S.profile.settings && S.profile.settings.difficulty) || "normal";
  /* Teletransportes y movilidad fija: se limpia su sitio en el terreno. */
  S.features = arenaFeatures(S.map);
  for (const p of S.features.portals) clearDisc(S.terrain, p.x, p.y, 58);
  for (const m of S.features.mobility) {
    clearDisc(S.terrain, m.x, m.y, 52);
    clearDisc(S.terrain, m.x2, m.y2, 52);
  }
  S.crate = { state: "waiting", x: 0, y: 0, z: 1, t: 0 };
  S.time = 0; S.circleR = ARENA_R; S.powerTimer = 0; S.endTimer = -1; S.xpAwarded = false;

  const total = S.mode === "duos" ? 16 : 15;
  const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
  for (let i = 0; i < total; i++) {
    const a = (i / total) * Math.PI * 2 + rand(-0.08, 0.08);
    const d = ARENA_R * rand(0.66, 0.84);
    let x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (insideWall(x, y, PLAYER_R + 6)) {
      /* Reubicar lejos de los ya colocados para no nacer pegado a nadie. */
      let best = null, bestD = -1;
      for (let k = 0; k < 60; k++) {
        const p = freePoint(ARENA_R * 0.84);
        let md = Infinity;
        for (const o of S.entities) md = Math.min(md, Math.hypot(p.x - o.x, p.y - o.y));
        if (md > bestD) { bestD = md; best = p; }
        if (md > 340) break;
      }
      x = best.x; y = best.y;
    }
    const team = S.mode === "duos" ? Math.floor(i / 2) : i;
    const isPlayer = i === 0;
    const charIdx = isPlayer ? S.selChar : Math.floor(Math.random() * CHARACTERS.length);
    const e = makeEntity(charIdx, team, isPlayer, isPlayer ? "TÚ" : names[i - 1] || "Bot", x, y);
    e.angle = Math.atan2(-y, -x);
    S.entities.push(e);
    if (isPlayer) S.player = e;
  }
  for (let i = 0; i < 14; i++) spawnPowerup();
  spawnAmbient();
  S.camX = S.player.x; S.camY = S.player.y;
  S.screen = "playing";
}
function spawnPowerup() {
  const p = freePoint(Math.max(120, S.circleR * 0.92));
  S.powerups.push({ type: weightedPowerupType(), x: p.x, y: p.y, bob: rand(0, 9) });
}

/* ---------- Ambiente: flora y fauna que se asusta ----------
   Los animales huyen de cualquier monigote cercano; los pájaros
   levantan el vuelo y se ven por encima de los muros, así que dan
   pistas de por dónde pasa alguien sin verlo. Los bots NO usan
   esta información: solo la ve el jugador humano. */
const CRITTER_KINDS = {
  desierto: ["pajaro", "lagarto"], estacion: ["pajaro"], templo: ["pajaro", "rana"],
  luna: ["pajaro"], isla: ["pajaro", "cangrejo"], bosque: ["pajaro", "conejo"],
  castillo: ["pajaro", "raton"], cueva: ["murcielago", "lagarto"],
};
function spawnAmbient() {
  const kinds = CRITTER_KINDS[S.map.id] || ["pajaro"];
  for (let i = 0; i < 16; i++) {
    const p = freePoint(ARENA_R * 0.9);
    S.critters.push({
      kind: kinds[i % kinds.length], x: p.x, y: p.y, hx: p.x, hy: p.y,
      vx: 0, vy: 0, state: "idle", t: rand(0, 4), z: 0, seed: rand(0, 9),
    });
  }
  const rnd = seededRng((S.map.seed || 7) * 31337);
  for (let i = 0; i < 130; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * ARENA_R * 0.97;
    S.flora.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, seed: rnd() * 9, big: rnd() < 0.22 });
  }
}
function critterFleeRadius(kind) { return kind === "pajaro" || kind === "murcielago" ? 185 : 140; }
function updateCritters(dt) {
  for (const c of S.critters) {
    c.t -= dt;
    let threat = null, best = 1e12;
    for (const e of S.entities) {
      if (!e.alive) continue;
      const d2 = dist2(c.x, c.y, e.x, e.y);
      if (d2 < best) { best = d2; threat = e; }
    }
    const fleeR = critterFleeRadius(c.kind);
    const flying = c.kind === "pajaro" || c.kind === "murcielago";
    if (threat && best < fleeR * fleeR && c.state !== "flee") {
      c.state = "flee"; c.t = flying ? rand(1.6, 2.6) : rand(0.9, 1.6);
      const ang = Math.atan2(c.y - threat.y, c.x - threat.x) + rand(-0.5, 0.5);
      const sp = flying ? rand(330, 430) : rand(230, 300);
      c.vx = Math.cos(ang) * sp; c.vy = Math.sin(ang) * sp;
      if (flying) burst(c.x, c.y, "#f4ead5", 3, 70);
    }
    if (c.state === "flee") {
      c.x += c.vx * dt; c.y += c.vy * dt;
      c.z = flying ? Math.min(1, c.z + dt * 2.2) : 0;
      const d = Math.hypot(c.x, c.y);
      if (d > ARENA_R - 40) { c.x *= (ARENA_R - 40) / d; c.y *= (ARENA_R - 40) / d; }
      if (c.t <= 0) { c.state = "return"; c.hx = c.x; c.hy = c.y; }
    } else if (c.state === "return") {
      c.z = Math.max(0, c.z - dt * 1.6);
      if (c.z <= 0) { c.state = "idle"; c.t = rand(2, 6); }
    } else {
      c.z = Math.max(0, c.z - dt * 2);
      if (c.t <= 0) { // saltitos / picoteos ocasionales, sin molestar
        c.t = rand(2.5, 7);
        const p = { x: c.hx + rand(-90, 90), y: c.hy + rand(-90, 90) };
        if (!insideWall(p.x, p.y, 8)) { c.x = p.x; c.y = p.y; }
      }
    }
  }
}
/* Clima ligero por arena: partículas ambientales con presupuesto. */
function updateWeather(dt) {
  if (!S.map) return;
  const kind = arenaExtras(S.map).weather;
  const cap = Math.floor(70 * S.quality.level);
  if (S.weather.length < cap && Math.random() < dt * 26) {
    const a = rand(0, Math.PI * 2), d = rand(0, 760);
    S.weather.push({ kind, x: S.camX + Math.cos(a) * d, y: S.camY + Math.sin(a) * d * 0.7,
      vx: kind === "arena" ? rand(120, 220) : rand(-35, 35),
      vy: kind === "hojas" ? rand(28, 60) : kind === "brasas" ? rand(-70, -35) : rand(12, 42),
      life: rand(2.2, 4.2), seed: rand(0, 9) });
  }
  for (let i = S.weather.length - 1; i >= 0; i--) {
    const w = S.weather[i];
    w.life -= dt;
    w.x += (w.vx + Math.sin(S.time * 2 + w.seed) * 22) * dt;
    w.y += w.vy * dt;
    if (w.life <= 0) S.weather.splice(i, 1);
  }
}
function applyPowerup(e, type) {
  if (type === "velocidad") e.speedT = 6;
  else if (type === "escudo") e.shieldT = 8;
  else if (type === "curacion") e.hp = Math.min(e.maxHp, e.hp + 45);
  else if (type === "muro") e.buildT = 9;
  else if (type === "demoledor") e.demoT = 9;
  else if (type === "perforante") e.pierceT = 9;
  else if (type === "doble") e.doubleT = 9;
  else if (type === "rebote") e.bounceT = 9;
  Sound.sfx("pickup", distToPlayer(e.x, e.y));
  burst(e.x, e.y, POWERUPS[type].color, 16, 240);
  addLight(e.x, e.y, POWERUPS[type].color, 130, 0.3, 0.5);
  S.pickupFx.push({ x: e.x, y: e.y, type, color: POWERUPS[type].color,
    icon: POWERUPS[type].icon, label: POWERUPS[type].label, life: 0.9, isPlayer: !!e.isPlayer });
  if (e.isPlayer) S.screenFlash = { type, color: POWERUPS[type].color, life: 0.35,
    icon: POWERUPS[type].icon, label: POWERUPS[type].label };
}
/* ---------- Partículas y luces con presupuesto ----------
   Calidad adaptativa: si el frame se resiente, bajan los límites de
   partículas/luces y se recortan auras. Presupuesto en calidad alta:
   420 partículas, 24 luces, 4 muertes simultáneas (<= ~90 px cada una). */
function particleBudget() { return Math.floor(MAX_PARTICLES * S.quality.level); }
function lightBudget() { return Math.max(6, Math.floor(MAX_LIGHTS * S.quality.level)); }
function noteFrameTime(ms) {
  const q = S.quality;
  q.emaMs = q.emaMs * 0.92 + Math.min(80, ms) * 0.08;
  if (++q.frames < 45) return q.level;
  q.frames = 0;
  if (q.emaMs > 23 && q.level > 0.4) q.level = Math.max(0.4, q.level - 0.3);
  else if (q.emaMs < 13.5 && q.level < 1) q.level = Math.min(1, q.level + 0.3);
  return q.level;
}
function addParticle(pt) {
  if (S.particles.length >= particleBudget()) return false;
  pt.maxLife = pt.life;
  pt.grav = pt.grav || 0; pt.drag = pt.drag === undefined ? 0.9 : pt.drag;
  S.particles.push(pt);
  return true;
}
function burst(x, y, color, n, speed) {
  const count = Math.max(1, Math.round(n * (0.45 + 0.55 * S.quality.level)));
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2), v = rand(40, speed || 190);
    if (!addParticle({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: rand(0.25, 0.65), color, size: rand(3, 6), kind: "pixel" })) break;
  }
}
/* Chispas direccionales al impactar (cono contrario a la bala). */
function addSparks(x, y, angle, color, n) {
  const count = Math.max(2, Math.round((n || 7) * (0.45 + 0.55 * S.quality.level)));
  for (let i = 0; i < count; i++) {
    const a = angle + rand(-0.85, 0.85), v = rand(120, 340);
    if (!addParticle({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: rand(0.16, 0.42), color, size: rand(2, 4), grav: 520, drag: 0.86, kind: "spark" })) break;
  }
}
function addLight(x, y, color, radius, life, alpha) {
  if (S.lights.length >= lightBudget()) S.lights.shift();
  S.lights.push({ x, y, color, r: radius, life, maxLife: life, alpha: alpha === undefined ? 0.5 : alpha });
}
/* Muerte v1.3: los píxeles del sprite explotan y vuelan HACIA la
   cámara (crecen con z y se separan del centro con parallax), con
   sombra que se desvanece y onda de choque. Tú/compañero/enemigo
   se distinguen por tamaño, duración y color de la onda. Si un
   enemigo muere tras un muro no se ve (no delata posiciones). */
function spawnDeathFx(target, attacker) {
  const kind = target.isPlayer ? "player"
    : (S.player && target.team === S.player.team) ? "mate" : "enemy";
  let visible = kind !== "enemy";
  if (!visible && S.player) {
    const viewer = spectateTarget();
    visible = hasLineOfSight(viewer.x, viewer.y, target.x, target.y, S.map, S.terrain);
  }
  const rows = target.char.sprite, cols = rows[0].length;
  const pixels = [];
  const power = kind === "player" ? 1.35 : kind === "mate" ? 1.12 : 0.9;
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < cols; x++) {
      const col = target.char.palette[rows[y][x]];
      if (!col) continue;
      const ox = (x - cols / 2) * 3.1, oy = (y - rows.length) * 3.1;
      const ang = Math.atan2(oy + 18, ox) + rand(-0.35, 0.35);
      const v = rand(45, 175) * power;
      pixels.push({
        x: target.x + ox, y: target.y + oy,
        vx: Math.cos(ang) * v + target.vx * 0.35,
        vy: Math.sin(ang) * v * 0.8 - rand(25, 95) * power + target.vy * 0.35,
        z: 0, vz: rand(0.75, 1.65) * power,
        life: rand(0.75, 1.25) * (kind === "player" ? 1.25 : 1),
        size: rand(3.4, 6.4), color: col, spin: rand(-6, 6), rot: rand(0, 6),
      });
    }
  }
  const fx = {
    x: target.x, y: target.y, kind, visible, pixels,
    life: kind === "player" ? 1.45 : 1.15, maxLife: kind === "player" ? 1.45 : 1.15,
    ringColor: kind === "player" ? "#ffd23f" : kind === "mate" ? "#8be9c9" : "#ff5d5d",
  };
  S.deathFx.push(fx);
  while (S.deathFx.length > MAX_DEATH_FX) S.deathFx.shift();
  if (visible) addLight(target.x, target.y, fx.ringColor, kind === "player" ? 210 : 150, 0.32, 0.55);
  if (target.isPlayer) S.focusHold = { x: target.x, y: target.y, t: 0.95 };
  return fx;
}
function updateDeathFx(dt) {
  for (let i = S.deathFx.length - 1; i >= 0; i--) {
    const fx = S.deathFx[i];
    fx.life -= dt;
    for (const px of fx.pixels) {
      px.life -= dt;
      px.x += px.vx * dt; px.y += px.vy * dt;
      px.vy += 235 * dt;               // caen tras el impulso
      px.vx *= 0.94; px.vy *= 0.985;
      px.z = Math.min(1.6, px.z + px.vz * dt);  // hacia la cámara
      px.rot += px.spin * dt;
    }
    if (fx.life <= 0) S.deathFx.splice(i, 1);
  }
  if (S.focusHold) {
    S.focusHold.t -= dt;
    if (S.focusHold.t <= 0) S.focusHold = null;
  }
}

/* ---------- Combate y recarga ---------- */
function visibleEnemies(e, maxDist) {
  const out = [];
  for (const o of S.entities) {
    if (!o.alive || o.hidden || o.team === e.team) continue;
    const d2 = dist2(e.x, e.y, o.x, o.y);
    if (d2 > maxDist * maxDist) continue;
    if (hasLineOfSight(e.x, e.y, o.x, o.y, S.map, S.terrain)) out.push({ e: o, d: Math.sqrt(d2) });
  }
  return out.sort((a, b) => a.d - b.d);
}
/* Munición v1.3 (sin botón de recarga), dos vías:
   - Si te quedan balas: tras regenDelay sin disparar, regeneración
     parcial bala a bala a regenRate/s (puedes disparar en cuanto
     vuelve la primera).
   - Si vacías a CERO: recarga completa de fullReload segundos sin
     poder disparar y el cargador vuelve entero de golpe.
   Equilibrio: fullReload es más largo que esperar la primera bala
   parcial (0,7-2,0 s) y deja una ventana real sin disparar, pero
   más corto que rellenar todo el cargador gota a gota; el DPS
   sostenido vaciando queda solo ~5 % por encima del parcial, así
   que vaciar compensa tras cobertura, no en campo abierto. */
function fullReloadTime(c) { return c.fullReload; }
function firstBulletWait(c) { return c.regenDelay + 1 / c.regenRate; }
function updateAmmo(e, dt) {
  e.sinceShot += dt;
  e.bloom = Math.max(0, e.bloom - dt * 1.6);
  if (e.reloadT > 0) {
    e.reloadT -= dt;
    if (e.reloadT <= 0) { e.reloadT = 0; e.ammo = e.char.mag; }
    return;
  }
  if (e.sinceShot >= e.char.regenDelay && e.ammo < e.char.mag) {
    e.ammo = Math.min(e.char.mag, e.ammo + e.char.regenRate * dt);
  }
}
function burstDps(c) { return c.dmg * c.pellets * c.fireRate; }
/* DPS sostenido óptimo sin vaciar (parar con 1 bala y regenerar). */
function sustainedDps(c) {
  const cycle = c.mag / c.fireRate + c.regenDelay + (c.mag - 1) / c.regenRate;
  return c.dmg * c.pellets * c.mag / cycle;
}
/* DPS sostenido vaciando a cero y recargando entero. */
function emptySustainedDps(c) {
  const cycle = c.mag / c.fireRate + c.fullReload;
  return c.dmg * c.pellets * c.mag / cycle;
}
/* Dispersión: base por arma y crece con el fuego sostenido (bloom);
   disparar pausado es más certero. Devuelve semiancho en radianes. */
function spreadFor(c, bloom) {
  return c.spread * (1 + Math.min(1.1, bloom || 0));
}
/* Toque corto vs mantener: lógica pura para tests. */
function classifyTap(durationMs, distPx) {
  if (distPx > TAP_MAX_PX) return "hold";       // arrastrar = apuntar
  return durationMs <= TAP_MAX_MS ? "tap" : "hold";
}
/* Inercia sutil: velocidad con aceleración limitada por masa y
   pequeño bonus (+8 % máx.) si mantienes la línea recta. */
function stepVelocity(e, mx, my, dt, speedMul) {
  const c = e.char;
  const want = Math.hypot(mx, my);
  const cur = Math.hypot(e.vx, e.vy);
  let bonus = 1;
  if (want > 0.1 && cur > c.speed * 0.55) {
    const dot = (e.vx * mx + e.vy * my) / (cur * want);
    if (dot > 0.93) e.straightT = Math.min(1.6, e.straightT + dt);
    else e.straightT = Math.max(0, e.straightT - dt * 3);
  } else {
    e.straightT = Math.max(0, e.straightT - dt * 2);
  }
  bonus = 1 + 0.08 * Math.min(1, e.straightT / 1.6);
  const top = c.speed * (speedMul || 1) * bonus;
  const tx = want > 0 ? mx / Math.max(1, want) * top * Math.min(1, want) : 0;
  const ty = want > 0 ? my / Math.max(1, want) * top * Math.min(1, want) : 0;
  const accel = 1500 / c.mass;
  const dvx = tx - e.vx, dvy = ty - e.vy;
  const dv = Math.hypot(dvx, dvy), maxDv = accel * dt;
  if (dv <= maxDv) { e.vx = tx; e.vy = ty; }
  else { e.vx += dvx / dv * maxDv; e.vy += dvy / dv * maxDv; }
  return bonus;
}
function shoot(e, angle, rateFactor) {
  const c = e.char;
  if (!e.alive || e.fireCd > 0 || e.reloadT > 0) return false;
  if (e.ammo < 1) return false; // a esperar a que regenere
  e.ammo -= 1;
  if (e.ammo <= 0.0001) { // vaciado: recarga completa de golpe
    e.ammo = 0;
    e.reloadT = e.reloadTotal = fullReloadTime(c);
  }
  e.sinceShot = 0;
  e.fireCd = 1 / (c.fireRate * (rateFactor || 1));
  e.angle = angle;
  e.muzzleT = 0.07;
  const effSpread = spreadFor(c, e.bloom) * (e.doubleT > 0 ? 1.45 : 1);
  e.bloom = Math.min(1.1, e.bloom + 0.16);
  /* Disparo doble: dos proyectiles (o doble perdigonada) con algo más
     de dispersión y daño por proyectil reducido; mismo cargador. */
  const shots = e.doubleT > 0 ? 2 : 1;
  const dmgMul = e.doubleT > 0 ? (c.pellets > 1 ? 0.62 : 0.78) : 1;
  const canBuild = e.buildT > 0 && e.buildCd <= 0;
  for (let shot = 0; shot < shots; shot++) {
    const baseA = angle + (shots > 1 ? (shot === 0 ? -0.045 : 0.045) : 0);
    for (let i = 0; i < c.pellets; i++) {
      const a = baseA + rand(-effSpread, effSpread) + (c.pellets > 1 ? (i - (c.pellets - 1) / 2) * 0.07 : 0);
      S.bullets.push({
        x: e.x + Math.cos(angle) * (e.r + 4), y: e.y + Math.sin(angle) * (e.r + 4),
        vx: Math.cos(a) * c.bulletSpeed, vy: Math.sin(a) * c.bulletSpeed,
        dmg: c.dmg * dmgMul, wallDmg: c.wallDmg * (e.demoT > 0 ? 4 : 1),
        splash: c.splash || (e.demoT > 0 ? 46 : 0),
        pierce: !!(c.pierce || e.pierceT > 0),
        build: canBuild && shot === 0 && i === 0,
        bounces: e.bounceT > 0 ? 1 : 0,
        traveled: 0,
        size: c.bulletSize || 6,
        team: e.team, owner: e, life: c.range / c.bulletSpeed, color: c.bulletColor,
        lastCell: -1, hitIds: null,
      });
    }
  }
  if (canBuild) e.buildCd = WALL_BUILD_CD;
  /* Casquillo que salta de lado. */
  addParticle({ x: e.x, y: e.y - 8, vx: -Math.sin(angle) * rand(50, 95),
    vy: Math.cos(angle) * rand(30, 70) - 60, life: rand(0.4, 0.7),
    color: "#d9a441", size: 3.4, grav: 620, drag: 0.92, kind: "shell" });
  Sound.sfx("shoot", distToPlayer(e.x, e.y), c.id);
  S.flashes.push({ x: e.x, y: e.y, team: e.team, life: 1.2 });
  /* Flash de luz del disparo: ilumina suelo y muros cercanos. */
  addLight(e.x + Math.cos(angle) * 30, e.y + Math.sin(angle) * 30,
    c.bulletColor, 105 + c.pellets * 9, 0.1, 0.5);
  return true;
}
function damage(target, amount, attacker) {
  if (!target.alive || target.hidden) return;
  if (target.shieldT > 0) {
    burst(target.x, target.y, "#57e6ff", 4);
    addLight(target.x, target.y, "#57e6ff", 85, 0.12, 0.4);
    if (attacker && attacker.isPlayer) addDmgNumber(target, 0, "#57e6ff");
    return;
  }
  target.hp -= amount;
  target.hurtT = 0.15;
  burst(target.x, target.y, "#ff5d5d", 5);
  if (attacker && attacker.isPlayer && amount >= 1) addDmgNumber(target, amount, "#fff8e0");
  if (target.isPlayer) {
    S.shake = Math.min(8, S.shake + 4);
    if (attacker) S.hurtDir = { angle: Math.atan2(attacker.y - target.y, attacker.x - target.x), t: 0.9 };
    Sound.sfx("hurt", 0);
    vibrate(35);
  } else if (attacker && attacker.isPlayer) {
    Sound.sfx("hit", distToPlayer(target.x, target.y));
  }
  if (target.hp <= 0) {
    target.hp = 0; target.alive = false; target.transit = null; target.hidden = false;
    spawnDeathFx(target, attacker);
    Sound.sfx("death", distToPlayer(target.x, target.y));
    if (target.isPlayer) { S.shake = Math.min(11, S.shake + 6); vibrate([70, 40, 120]); }
    if (attacker && attacker !== target) {
      attacker.kills++;
      S.killFeed.unshift({ text: attacker.name + " ▸ " + target.name, t: 4,
        mine: !!attacker.isPlayer, mate: attacker.team === (S.player && S.player.team) });
      S.killFeed = S.killFeed.slice(0, 5);
      if (attacker.isPlayer) { S.killFlashT = 0.45; Sound.sfx("kill", 0); vibrate(55); }
    } else {
      S.killFeed.unshift({ text: "⭕ " + target.name, t: 4, mine: false, mate: false });
      S.killFeed = S.killFeed.slice(0, 5);
    }
    S.powerups.push({ type: "curacion", x: target.x, y: target.y, bob: 0 });
  }
}
function addDmgNumber(target, amount, color) {
  S.dmgNumbers.push({ x: target.x + rand(-12, 12), y: target.y - 34,
    text: amount > 0 ? String(Math.round(amount)) : "🛡️",
    color: color || "#fff8e0", life: 0.8, vy: -58 });
  if (S.dmgNumbers.length > 24) S.dmgNumbers.shift();
}
/* Dash/esquiva: impulso corto con enfriamiento; la colisión con la
   rejilla sigue aplicando, así que no atraviesa muros. */
function tryDash(e, dx, dy) {
  if (!e.alive || e.dashCd > 0 || e.transit) return false;
  let len = Math.hypot(dx, dy);
  if (len < 0.1) { dx = Math.cos(e.angle); dy = Math.sin(e.angle); len = 1; }
  e.dashDx = dx / len; e.dashDy = dy / len;
  e.dashT = DASH_TIME;
  e.dashCd = DASH_CD;
  e.vx = e.dashDx * DASH_SPEED; e.vy = e.dashDy * DASH_SPEED;
  burst(e.x, e.y, "#f4ead5", 7, 150);
  Sound.sfx("dash", distToPlayer(e.x, e.y));
  return true;
}
/* Tránsito por movilidad fija: salto (arco, vulnerable), tirolina
   (recta, expuesto) y tubo (oculto, con ruido al salir). */
function startTransit(e, kind, x2, y2) {
  const d = Math.hypot(x2 - e.x, y2 - e.y);
  const dur = kind === "salto" ? 0.78 : kind === "tirolina" ? Math.max(0.55, d / 640) : 1.05;
  e.transit = { kind, x0: e.x, y0: e.y, x1: x2, y1: y2, t: 0, dur };
  e.hidden = kind === "tubo";
  e.mobilityCd = 2.2;
  Sound.sfx(kind === "salto" ? "jump" : kind === "tirolina" ? "zip" : "tube",
    distToPlayer(e.x, e.y));
  burst(e.x, e.y, "#c9b8ff", 8, 160);
  return true;
}
function updateTransit(e, dt) {
  const tr = e.transit;
  if (!tr) return false;
  tr.t += dt;
  const k = clamp(tr.t / tr.dur, 0, 1);
  e.x = tr.x0 + (tr.x1 - tr.x0) * k;
  e.y = tr.y0 + (tr.y1 - tr.y0) * k;
  e.z = tr.kind === "salto" ? Math.sin(k * Math.PI) : tr.kind === "tirolina" ? 0.55 : 0;
  e.angle = Math.atan2(tr.y1 - tr.y0, tr.x1 - tr.x0);
  e.vx = (tr.x1 - tr.x0) / tr.dur; e.vy = (tr.y1 - tr.y0) / tr.dur;
  if (k >= 1) {
    e.transit = null; e.hidden = false; e.z = 0;
    e.vx *= 0.35; e.vy *= 0.35;
    burst(e.x, e.y, "#f4ead5", 9, 170);
    addLight(e.x, e.y, "#c9b8ff", 95, 0.18, 0.45);
    if (tr.kind === "tubo") Sound.sfx("tube", distToPlayer(e.x, e.y));
    /* Aterrizaje seguro: fuera de muros si el destino se tapó. */
    if (insideWall(e.x, e.y, e.r)) { const p = freePoint(ARENA_R * 0.8); e.x = p.x; e.y = p.y; }
  }
  return true;
}
/* Portales y movilidad: se activan al pisarlos (con enfriamientos
   para no entrar en bucle). Los bots los usan si pasan por encima. */
function checkFeatures(e) {
  if (!S.features || e.transit) return false;
  if (e.portalCd <= 0) {
    for (const p of S.features.portals) {
      if (dist2(e.x, e.y, p.x, p.y) < 36 * 36) {
        const other = S.features.portals[1 - p.id];
        burst(e.x, e.y, "#c9b8ff", 14, 220);
        e.x = other.x + (e.x - p.x) * 0.4;
        e.y = other.y + (e.y - p.y) * 0.4;
        e.portalCd = PORTAL_CD;
        burst(e.x, e.y, "#c9b8ff", 18, 260);
        addLight(e.x, e.y, "#c9b8ff", 150, 0.3, 0.6);
        S.flashes.push({ x: e.x, y: e.y, team: e.team, life: 1.0 }); // delata en minimapa
        Sound.sfx("portal", distToPlayer(e.x, e.y));
        return true;
      }
    }
  }
  if (e.mobilityCd <= 0) {
    for (const m of S.features.mobility) {
      if (dist2(e.x, e.y, m.x, m.y) < 38 * 38) return startTransit(e, m.kind, m.x2, m.y2);
      if ((m.kind === "tirolina" || m.kind === "tubo") &&
          dist2(e.x, e.y, m.x2, m.y2) < 38 * 38) return startTransit(e, m.kind, m.x, m.y);
    }
  }
  return false;
}
/* Caja de suministros: cae a mitad de partida cerca del centro del
   círculo, anunciada; quien la toca se cura y gana un power-up fuerte. */
function updateCrate(dt) {
  const crate = S.crate;
  if (!crate) return;
  if (crate.state === "waiting" && S.time >= CRATE_TIME) {
    const a = rand(0, Math.PI * 2), d = rand(0, Math.max(60, S.circleR * 0.32));
    crate.x = Math.cos(a) * d; crate.y = Math.sin(a) * d;
    clearDisc(S.terrain, crate.x, crate.y, 46);
    crate.state = "falling"; crate.t = 0; crate.z = 1;
    S.banner = { text: "📦 ¡Caja de suministros en el centro!", t: 3.2 };
    Sound.sfx("crate", 0);
  } else if (crate.state === "falling") {
    crate.t += dt;
    crate.z = Math.max(0, 1 - crate.t / 3.6);
    if (crate.z <= 0) {
      crate.state = "landed";
      burst(crate.x, crate.y, "#d9a441", 18, 240);
      addLight(crate.x, crate.y, "#ffd23f", 170, 0.3, 0.55);
      Sound.sfx("demolish", distToPlayer(crate.x, crate.y));
    }
  } else if (crate.state === "landed") {
    for (const e of S.entities) {
      if (!e.alive || e.hidden) continue;
      if (dist2(e.x, e.y, crate.x, crate.y) < (e.r + 26) * (e.r + 26)) {
        crate.state = "opened";
        e.hp = Math.min(e.maxHp, e.hp + 60);
        applyPowerup(e, choice(["doble", "demoledor", "escudo", "rebote"]));
        burst(crate.x, crate.y, "#ffd23f", 26, 300);
        addLight(crate.x, crate.y, "#ffd23f", 210, 0.4, 0.65);
        S.banner = { text: "📦 " + e.name + " ha abierto la caja", t: 2.6 };
        Sound.sfx("crate", distToPlayer(crate.x, crate.y));
        break;
      }
    }
  }
}
/* Explosión: daña monigotes cercanos y abre boquete en el terreno. */
function addDecal(x, y) {
  S.decals.push({ x, y, r: rand(7, 15), life: 14, seed: rand(0, 9) });
  if (S.decals.length > MAX_DECALS) S.decals.shift();
}
function explode(b, x, y) {
  Sound.sfx("explode", distToPlayer(x, y));
  addDecal(x, y);
  burst(x, y, "#ff9d5c", 14, 260);
  burst(x, y, b.color, 8, 200);
  addSparks(x, y, rand(0, Math.PI * 2), "#ffd23f", 10);
  addLight(x, y, "#ff9d5c", 190, 0.22, 0.65);
  damageTerrainAt(S.terrain, x, y, b.wallDmg, 1);
  for (const e of S.entities) {
    if (!e.alive || e.team === b.team) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (!e.hidden && d < b.splash + e.r) damage(e, b.dmg * (d < b.splash * 0.5 ? 1 : 0.55), b.owner);
  }
}

/* ---------- IA de los bots ---------- */
function botThink(e, dt) {
  const ai = e.ai;
  const pers = PERSONALITIES[e.personality] || PERSONALITIES.equilibrado;
  const diff = DIFFICULTIES[S.difficulty] || DIFFICULTIES.normal;
  ai.retarget -= dt; ai.strafeT -= dt; ai.seenT -= dt; ai.unstuckT -= dt;
  const seen = visibleEnemies(e, 720);
  const target = seen.length ? seen[0] : null;
  if (target) { ai.seenX = target.e.x; ai.seenY = target.e.y; ai.seenT = 3; }

  let mx = 0, my = 0;
  const distCenter = Math.hypot(e.x, e.y);
  const inDanger = distCenter > S.circleR - 90;

  if (target) {
    const t = target.e;
    const ang = Math.atan2(t.y - e.y, t.x - e.x);
    e.angle = ang;
    const ideal = e.char.range * 0.55 * pers.idealMul;
    if (ai.strafeT <= 0) { ai.strafeDir = Math.random() < 0.5 ? -1 : 1; ai.strafeT = rand(0.6, 1.6); }
    let radial = target.d > ideal + 40 ? 1 : target.d < ideal - 70 ? -0.8 : 0;
    /* Sin munición o en recarga completa: retrocede y se cubre. */
    if (e.ammo < 1 || e.reloadT > 0) radial = -1;
    mx = Math.cos(ang) * radial + Math.cos(ang + Math.PI / 2) * ai.strafeDir * pers.strafe;
    my = Math.sin(ang) * radial + Math.sin(ang + Math.PI / 2) * ai.strafeDir * pers.strafe;
    /* Dash ocasional para esquivar o salir de una recarga. */
    if (e.dashCd <= 0 && Math.random() < dt * 0.35 &&
        (e.reloadT > 0 || e.hp < e.maxHp * 0.35)) {
      tryDash(e, mx, my);
    }
    if (inDanger) { mx += -e.x / (distCenter || 1); my += -e.y / (distCenter || 1); }
    ai.react -= dt;
    if (ai.react <= 0 && target.d < e.char.range && e.ammo >= 1 && e.reloadT <= 0) {
      const lead = 0.35;
      const aim = Math.atan2(t.y + t.vy * lead - e.y, t.x + t.vx * lead - e.x) +
        rand(-diff.aimErr, diff.aimErr);
      shoot(e, aim, diff.rate);
    }
  } else {
    ai.react = rand(diff.react[0], diff.react[1]) / diff.aggression;
    let goal = null;
    if (inDanger) goal = { x: e.x * 0.35, y: e.y * 0.35 };
    else if (e.hp < e.maxHp * 0.45) {
      const heal = S.powerups.filter(p => p.type === "curacion")
        .sort((a, b) => dist2(e.x, e.y, a.x, a.y) - dist2(e.x, e.y, b.x, b.y))[0];
      if (heal) goal = heal;
    }
    if (!goal && ai.seenT > 0 && ai.seenX !== null && Math.random() < pers.chase + 0.3)
      goal = { x: ai.seenX, y: ai.seenY };
    /* La caja de suministros atrae, sobre todo a carroñeros. */
    if (!goal && S.crate && S.crate.state === "landed" &&
        (e.personality === "carronero" || Math.random() < 0.4)) goal = S.crate;
    /* En peligro por el círculo, un portal hacia dentro es salida. */
    if (!goal && inDanger && S.features && e.portalCd <= 0) {
      const nearPortal = S.features.portals
        .filter(pp => Math.hypot(pp.x, pp.y) < S.circleR)
        .sort((a, b) => dist2(e.x, e.y, a.x, a.y) - dist2(e.x, e.y, b.x, b.y))[0];
      if (nearPortal && dist2(e.x, e.y, nearPortal.x, nearPortal.y) < 520 * 520) goal = nearPortal;
    }
    if (!goal) {
      const near = S.powerups
        .filter(p => dist2(e.x, e.y, p.x, p.y) < pers.powerupR * pers.powerupR)
        .sort((a, b) => dist2(e.x, e.y, a.x, a.y) - dist2(e.x, e.y, b.x, b.y))[0];
      if (near && Math.random() < (e.personality === "carronero" ? 0.95 : 0.7)) goal = near;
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
  if (e.dashT > 0) {
    e.vx = e.dashDx * DASH_SPEED; e.vy = e.dashDy * DASH_SPEED;
  } else {
    stepVelocity(e, mx, my, dt, e.speedT > 0 ? 1.45 : 1);
  }
  /* Subpasos: ni el dash atraviesa muros. */
  const sub = e.dashT > 0 ? 3 : 1;
  for (let i = 0; i < sub; i++) { e.x += e.vx * dt / sub; e.y += e.vy * dt / sub; }
  const spd = Math.hypot(e.vx, e.vy);
  if (spd > 12) {
    e.walkT += dt * (4 + spd / 26) / Math.sqrt(e.char.weight);
    e.stepPhase += dt * spd / 34 / Math.sqrt(e.char.weight);
    /* Huellas/polvo al correr (con límite) y estela cosmética. */
    if (Math.floor(e.stepPhase * 2) !== e.lastStepMark) {
      e.lastStepMark = Math.floor(e.stepPhase * 2);
      S.footprints.push({ x: e.x, y: e.y + 4, angle: Math.atan2(e.vy, e.vx), life: 2.6 });
      if (S.footprints.length > MAX_FOOTPRINTS) S.footprints.shift();
      if (spd > 200) burst(e.x, e.y + 6, S.map ? S.map.deco : "#c9b8ff", 1, 60);
    }
    if (e.isPlayer && S.profile) {
      const cos = cosmeticById(S.profile.settings.cosmetic);
      if (cos.trail && Math.random() < dt * 22) {
        addParticle({ x: e.x + rand(-7, 7), y: e.y + rand(-4, 8), vx: -e.vx * 0.14,
          vy: -e.vy * 0.14 - 18, life: rand(0.3, 0.55), color: cos.trail,
          size: rand(3, 5.5), kind: "pixel" });
      }
    }
  }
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
  const prevCircleR = S.circleR;
  S.time += dt;
  S.circleR = circleRadiusAt(S.time);
  if (CIRCLE_PHASES.some(([a]) => S.time - dt < a && S.time >= a)) Sound.sfx("circle", 0);
  Sound.updateMusic(S.screen === "playing");
  updateCrate(dt);
  /* Niebla: memoria corta de lo recién visto. */
  S.fogTimer -= dt;
  if (S.fogTimer <= 0 && S.player) {
    S.fogTimer = 0.55;
    const viewer = spectateTarget();
    S.fogMemory.push({ x: viewer.x, y: viewer.y, t: 1.6 });
    if (S.fogMemory.length > 3) S.fogMemory.shift();
  }
  for (let i = S.fogMemory.length - 1; i >= 0; i--) {
    S.fogMemory[i].t -= dt;
    if (S.fogMemory[i].t <= 0) S.fogMemory.splice(i, 1);
  }
  const zoneDps = 5 + S.time / 20;

  for (const e of S.entities) {
    if (!e.alive) continue;
    e.fireCd -= dt;
    updateAmmo(e, dt);
    e.speedT = Math.max(0, e.speedT - dt);
    e.shieldT = Math.max(0, e.shieldT - dt);
    e.hurtT = Math.max(0, e.hurtT - dt);
    e.buildT = Math.max(0, e.buildT - dt);
    e.demoT = Math.max(0, e.demoT - dt);
    e.pierceT = Math.max(0, e.pierceT - dt);
    e.doubleT = Math.max(0, e.doubleT - dt);
    e.bounceT = Math.max(0, e.bounceT - dt);
    e.buildCd = Math.max(0, e.buildCd - dt);
    e.dashCd = Math.max(0, e.dashCd - dt);
    e.dashT = Math.max(0, e.dashT - dt);
    e.portalCd = Math.max(0, e.portalCd - dt);
    e.mobilityCd = Math.max(0, e.mobilityCd - dt);
    e.muzzleT = Math.max(0, e.muzzleT - dt);
    if (updateTransit(e, dt)) {
      if (Math.hypot(e.x, e.y) > S.circleR) damage(e, zoneDps * dt, null);
      continue;
    }

    if (e.isPlayer) {
      let mx = input.moveX, my = input.moveY;
      if (input.keys["a"] || input.keys["arrowleft"]) mx -= 1;
      if (input.keys["d"] || input.keys["arrowright"]) mx += 1;
      if (input.keys["w"] || input.keys["arrowup"]) my -= 1;
      if (input.keys["s"] || input.keys["arrowdown"]) my += 1;
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; }
      if (input.dashQueued) {
        input.dashQueued = false;
        tryDash(e, mx || Math.cos(e.angle), my || Math.sin(e.angle));
      }
      moveEntity(e, mx, my, dt);
      if (input.quickShot) {
        input.quickShot = false;
        const near = visibleEnemies(e, e.char.range)[0];
        if (near) shoot(e, Math.atan2(near.e.y - e.y, near.e.x - e.x), QUICK_FIRE_FACTOR);
      } else if (input.firing) {
        shoot(e, Math.atan2(input.aimY, input.aimX), 1);
      } else if (mx || my) {
        e.angle = Math.atan2(my, mx);
      }
    } else {
      const mv = botThink(e, dt);
      moveEntity(e, mv.x, mv.y, dt);
    }

    checkFeatures(e);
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
    if (dead && b.build) {
      createWallArc(S.terrain, b.x, b.y, Math.atan2(b.vy, b.vx), S.entities);
      Sound.sfx("wallBuild", distToPlayer(b.x, b.y));
    }
    const steps = 4;
    for (let s = 0; s < steps && !dead; s++) {
      const stepDist = Math.hypot(b.vx, b.vy) * dt / steps;
      b.x += b.vx * dt / steps; b.y += b.vy * dt / steps;
      b.traveled = (b.traveled || 0) + stepDist;
      /* Disparo-muro: al cumplir su alcance levanta la pared en arco
         aunque no choque con nada. */
      if (b.build && b.traveled >= WALL_BUILD_RANGE) {
        createWallArc(S.terrain, b.x, b.y, Math.atan2(b.vy, b.vx), S.entities);
        burst(b.x, b.y, "#e8a878", 10, 180);
        Sound.sfx("wallBuild", distToPlayer(b.x, b.y));
        dead = true; break;
      }
      const gx = worldToCell(b.x), gy = worldToCell(b.y);
      const idx = (gx >= 0 && gy >= 0 && gx < GRID_N && gy < GRID_N) ? cellIndex(gx, gy) : -1;
      if (idx >= 0 && solidCell(S.terrain, gx, gy) && idx !== b.lastCell) {
        b.lastCell = idx;
        const destroyed = b.splash > 0
          ? damageTerrainAt(S.terrain, b.x, b.y, b.wallDmg, 1)
          : (damageCell(S.terrain, gx, gy, b.wallDmg) ? 1 : 0);
        burst(b.x, b.y, S.map.wallTop, destroyed ? 8 : 4, 170); // esquirlas pixel
        addSparks(b.x, b.y, Math.atan2(-b.vy, -b.vx), "#ffe8a8", destroyed ? 9 : 6);
        addDecal(b.x, b.y);
        Sound.sfx(destroyed ? "demolish" : "wallHit", distToPlayer(b.x, b.y));
        if (destroyed) addLight(b.x, b.y, b.color, 95, 0.14, 0.4);
        if (b.build) {
          const back = 26;
          const sp = Math.hypot(b.vx, b.vy) || 1;
          createWallArc(S.terrain, b.x - b.vx / sp * back, b.y - b.vy / sp * back,
            Math.atan2(b.vy, b.vx), S.entities);
          Sound.sfx("wallBuild", distToPlayer(b.x, b.y));
          dead = true; break;
        }
        /* Rebote: una vez, reflejando según la cara de la celda. */
        if (b.bounces > 0 && !b.pierce && b.splash <= 0) {
          b.bounces--;
          const horizSolid = solidCell(S.terrain, gx - Math.sign(b.vx), gy);
          const vertSolid = solidCell(S.terrain, gx, gy - Math.sign(b.vy));
          if (horizSolid && !vertSolid) b.vy = -b.vy;
          else if (vertSolid && !horizSolid) b.vx = -b.vx;
          else if (Math.abs(b.vx) > Math.abs(b.vy)) b.vx = -b.vx;
          else b.vy = -b.vy;
          b.dmg *= 0.85; b.lastCell = -1;
          b.x += b.vx * 0.02; b.y += b.vy * 0.02;
          Sound.sfx("bounce", distToPlayer(b.x, b.y));
          continue;
        }
        if (!b.pierce) { dead = true; break; }
        /* Perforante: sigue, pero pierde fuerza en cada celda. */
        b.wallDmg *= 0.75; b.dmg *= 0.9;
        if (b.wallDmg < 4) { dead = true; break; }
      }
      for (const e of S.entities) {
        if (!e.alive || e.hidden || e.team === b.team) continue;
        if (b.hitIds && b.hitIds.has(e)) continue;
        if (dist2(b.x, b.y, e.x, e.y) < e.r * e.r) {
          addSparks(b.x, b.y, Math.atan2(-b.vy, -b.vx),
            e.shieldT > 0 ? "#57e6ff" : "#ffb3b3", 6);
          if (b.splash > 0) explode(b, b.x, b.y);
          else damage(e, b.dmg, b.owner);
          if (b.build) createWallArc(S.terrain, b.x, b.y, Math.atan2(b.vy, b.vx), S.entities);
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
    if (S.powerups.length < 12) spawnPowerup();
  }
  for (const p of S.powerups) p.bob += dt * 3;
  for (let i = S.particles.length - 1; i >= 0; i--) {
    const p = S.particles[i];
    p.life -= dt;
    p.vy += (p.grav || 0) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    const dragK = Math.pow(p.drag === undefined ? 0.9 : p.drag, dt * 60);
    p.vx *= dragK; p.vy *= dragK;
    if (p.life <= 0) S.particles.splice(i, 1);
  }
  for (let i = S.lights.length - 1; i >= 0; i--) {
    S.lights[i].life -= dt;
    if (S.lights[i].life <= 0) S.lights.splice(i, 1);
  }
  updateDeathFx(dt);
  for (let i = S.flashes.length - 1; i >= 0; i--) {
    S.flashes[i].life -= dt;
    if (S.flashes[i].life <= 0) S.flashes.splice(i, 1);
  }

  for (let i = S.dmgNumbers.length - 1; i >= 0; i--) {
    const n = S.dmgNumbers[i];
    n.life -= dt; n.y += n.vy * dt; n.vy *= 0.92;
    if (n.life <= 0) S.dmgNumbers.splice(i, 1);
  }
  for (let i = S.killFeed.length - 1; i >= 0; i--) {
    S.killFeed[i].t -= dt;
    if (S.killFeed[i].t <= 0) S.killFeed.splice(i, 1);
  }
  if (S.hurtDir) { S.hurtDir.t -= dt; if (S.hurtDir.t <= 0) S.hurtDir = null; }
  S.killFlashT = Math.max(0, S.killFlashT - dt);
  if (S.banner) { S.banner.t -= dt; if (S.banner.t <= 0) S.banner = null; }
  for (let i = S.decals.length - 1; i >= 0; i--) {
    S.decals[i].life -= dt;
    if (S.decals[i].life <= 0) S.decals.splice(i, 1);
  }
  for (let i = S.footprints.length - 1; i >= 0; i--) {
    S.footprints[i].life -= dt;
    if (S.footprints[i].life <= 0) S.footprints.splice(i, 1);
  }
  updateWeather(dt);
  updateCritters(dt);
  for (let i = S.pickupFx.length - 1; i >= 0; i--) {
    S.pickupFx[i].life -= dt;
    if (S.pickupFx[i].life <= 0) S.pickupFx.splice(i, 1);
  }
  if (S.screenFlash) {
    S.screenFlash.life -= dt;
    if (S.screenFlash.life <= 0) S.screenFlash = null;
  }
  const focus = S.focusHold || spectateTarget();
  S.camX += (focus.x - S.camX) * Math.min(1, dt * 6);
  S.camY += (focus.y - S.camY) * Math.min(1, dt * 6);
  S.shake = Math.max(0, S.shake - dt * 26);

  const teams = aliveTeams();
  const playerTeamAlive = teams.has(S.player.team);
  if ((teams.size <= 1 && playerTeamAlive) || !playerTeamAlive) {
    if (S.endTimer < 0) S.endTimer = 1.55;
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
  const st = S.profile.stats;
  st.matches++; st.kills += S.player.kills;
  const charId = CHARACTERS[S.selChar].id;
  st.charPlays[charId] = (st.charPlays[charId] || 0) + 1;
  if (won) {
    S.profile.wins++;
    st.wins++;
    st.curStreak++;
    st.bestStreak = Math.max(st.bestStreak, st.curStreak);
    S.profile.winsByMap[S.map.id] = (S.profile.winsByMap[S.map.id] || 0) + 1;
  } else {
    st.curStreak = 0;
  }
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
  const squash = moving ? 1 - Math.abs(Math.cos(phase)) * 0.045 * w : 1;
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
  c.rotate(sway);
  c.scale((side ? 0.84 : 1) * (2 - squash) * 0.5 + 0.5, squash);
  /* Inclinación hacia la dirección de apuntado al disparar. */
  if (e.muzzleT > 0) c.translate(dirX * 2.4 * scale, dirY * 1.4 * scale);
  c.translate(-sx, -baseY);
  drawSprite(c, e.char, sx, baseY, px, flip, alpha);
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
      addParticle({ x: p.x + rand(-22, 22), y: p.y + rand(-52, 4), vx: rand(-24, 24),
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
function drawFog(X, Y, scale) {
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
  const viewer = spectateTarget();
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
    ctx.fillRect(-5 * scale, -2.6 * scale, 10 * scale, 5.2 * scale);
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

  const viewer = spectateTarget();
  const sorted = S.entities.filter(e => e.alive && !e.hidden).sort((a, b) => a.y - b.y);
  for (const e of sorted) {
    const sameTeam = e.team === S.player.team;
    if (!sameTeam) {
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
    ctx.globalAlpha = clamp(S.banner.t, 0, 1);
    ctx.font = "bold " + Math.round(Math.min(30, W * 0.04)) + "px 'Courier New', monospace";
    ctx.fillStyle = "rgba(16,10,30,0.7)";
    const bw2 = ctx.measureText(S.banner.text).width + 36;
    ctx.fillRect(W / 2 - bw2 / 2, H * 0.13 - 20, bw2, 40);
    ctx.fillStyle = "#ffd23f";
    ctx.fillText(S.banner.text, W / 2, H * 0.13);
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
  const charsScroll = charsEl.scrollLeft, mapsScroll = mapsEl.scrollLeft;
  charsEl.innerHTML = ""; mapsEl.innerHTML = "";
  menuCharAnims = []; menuMapAnims = []; menuLegendAnims = [];
  let selCharCard = null, selMapCard = null;

  CHARACTERS.forEach((ch, i) => {
    const locked = !charUnlocked(ch, S.profile);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card" + (i === S.selChar ? " selected" : "") + (locked ? " locked" : "");
    btn.setAttribute("aria-label", ch.name + (locked ? " bloqueado" : ""));
    const cv = document.createElement("canvas");
    cv.width = 104; cv.height = 96;
    btn.appendChild(cv);
    const fake = makeEntity(i, 0, false, ch.name, 0, 0);
    fake.ammo = ch.mag; fake.sinceShot = 9; fake.reloadT = 0; fake.muzzleT = 0;
    menuCharAnims.push({ cv, ctx: cv.getContext("2d"), e: fake, idx: i, locked });
    const info = document.createElement("div");
    info.innerHTML = "<div class='name'>" + ch.name + "</div>" +
      "<div class='weapon'>" + ch.weapon + " · 🔫" + ch.mag + "</div>" +
      "<div class='desc'>" + ch.desc + "<br>❤️ " + ch.hp + " · 🏃 " + Math.round(ch.speed / 10) + "</div>" +
      (locked ? "<div class='lock'>" + charLockText(ch, S.profile) + "</div>"
              : "<div class='arena-tag'>🏟️ " + mapById(ch.arena).name + "</div>");
    btn.appendChild(info);
    btn.onclick = () => { if (!locked) { S.selChar = i; refreshMenu(); } };
    charsEl.appendChild(btn);
    if (i === S.selChar) selCharCard = btn;
  });

  MAPS.forEach((m, i) => {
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
    btn.onclick = () => { S.selMap = i; refreshMenu(); };
    mapsEl.appendChild(btn);
    if (i === S.selMap) selMapCard = btn;
  });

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

  charsEl.scrollLeft = charsScroll; mapsEl.scrollLeft = mapsScroll;
  requestAnimationFrame(() => {
    centerInCarousel(charsEl, selCharCard);
    centerInCarousel(mapsEl, selMapCard);
  });
  drawMenuAnimations(performance.now() / 1000);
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
  fx.push(p.dashCd <= 0 ? "💨 dash listo" : "💨 " + p.dashCd.toFixed(1) + "s");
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
    if (ev.clientX < W / 2 && !input.joyMove) {
      /* Doble toque en el lado de movimiento = dash. */
      if (ev.timeStamp - input.lastMoveTapT < 340) input.dashQueued = true;
      input.lastMoveTapT = ev.timeStamp;
      input.joyMove = joy;
    }
    else if (!input.joyAim && !input.pendingAim) input.pendingAim = joy;
  });
  canvas.addEventListener("pointermove", ev => {
    if (ev.pointerType === "mouse") {
      input.mouseX = ev.clientX; input.mouseY = ev.clientY;
      if (input.mouseDown) {
        input.mouseMoved = Math.max(input.mouseMoved,
          Math.hypot(ev.clientX - input.mouseStartX, ev.clientY - input.mouseStartY));
      }
      return;
    }
    for (const joy of [input.joyMove, input.joyAim]) {
      if (joy && joy.id === ev.pointerId) { joy.x = ev.clientX; joy.y = ev.clientY; }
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
    if (input.joyMove && input.joyMove.id === ev.pointerId) input.joyMove = null;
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
  $("btn-again").onclick = () => { Sound.ensure(); play(); };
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
  /* Mantener el clic (o moverlo) = disparo dirigido; clic corto al
     soltar = disparo rápido. Sin retraso si arrastras. */
  if (input.mouseDown && S.player &&
      (performance.now() - input.mouseDownT > TAP_MAX_MS || input.mouseMoved > TAP_MAX_PX)) {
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
  Sound.setMuted(!S.profile.settings.sound);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* sin offline */ });
  }
  resize();
  window.addEventListener("resize", resize);
  setupInput();
  refreshMenu();
  let last = performance.now();
  const frame = now => {
    noteFrameTime(now - last);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (S.screen === "playing") {
      pollInput();
      update(dt);
      updateHud();
    }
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
/* Exportación para tests de lógica en Node (sin efecto en el navegador). */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    CHARACTERS, MAPS, CIRCLE_PHASES, ARENA_R, CELL, GRID_N, XP_LEVELS,
    pointInRect, segmentIntersectsCircle, segmentIntersectsRect,
    hasLineOfSight, circleRadiusAt, levelForXp, orientationIndex,
    buildTerrain, solidAt, solidCell, damageCell, damageTerrainAt, createWallAt,
    normalizeProfile, profileLevel, charUnlocked, charLockText, charById, mapById,
    makeEntity, updateAmmo, burstDps, sustainedDps, emptySustainedDps,
    fullReloadTime, firstBulletWait, spreadFor, classifyTap,
    stepVelocity, critterFleeRadius, updateCritters, shoot, MATCH_SECONDS, VIEW_W,
    POWERUPS, weightedPowerupType, viewHeightFor,
    MAX_PARTICLES, MAX_LIGHTS, MAX_DEATH_FX, particleBudget, lightBudget,
    noteFrameTime, addParticle, addLight, addSparks, burst,
    spawnDeathFx, updateDeathFx,
    WALL_BUILD_RANGE, WALL_BUILD_CELLS, FOG_VIEW_DIST, DASH_CD, PORTAL_CD, CRATE_TIME,
    DIFFICULTIES, PERSONALITIES, COSMETICS, cosmeticById, cosmeticUnlocked,
    arenaExtras, arenaFeatures, createWallArc, clearDisc, pointVisible,
    visibilityPolygon, tryDash, startTransit, updateTransit, checkFeatures,
    updateCrate, favoriteCharId, Sound, vibrate, applyPowerup, damage,
    S, startMatch, update,
  };
}
