"use strict";
/* IIFE: no contaminar el ámbito global del navegador (game.js desestructura los mismos nombres). */
(function () {
/* ============================================================
   MONIGOTES DISPARANDO — sim.js (simulación compartida)
   La misma lógica corre en tres sitios:
   - Navegador (modo local contra bots y cliente multijugador)
   - Cloudflare Worker/Durable Object (servidor autoritativo)
   - Node (tests)
   Sin DOM, sin sonido y sin localStorage: la simulación emite
   eventos (S.events) y el cliente los convierte en sonido,
   vibración y efectos. El terreno registra celdas cambiadas
   para enviar solo deltas por red.
   UMD: global MonigotesSim / module.exports / default ESM.
   ============================================================ */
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
const DASH_CD = 2.0, DASH_TIME = 0.18, DASH_SPEED = 640;
const PORTAL_CD = 6;           // enfriamiento de teletransporte por jugador
const WALL_SMASH_RANGE = 46;   // ataque especial: pegado/casi pegado al muro (u desde el borde)
const WALL_SMASH_CD = 0.65;     // enfriamiento del ataque especial a muro (s)
const WALL_SMASH_AMMO = 0;     // cavar no cuesta munición
const WALL_SMASH_DMG = 110;     // daño al terreno en el centro (cae cualquier celda típica)
const AIM_LINE_LEN = 300;      // longitud máxima del indicador de apuntado (u)
const CRATE_TIME = 60;         // segundo en que cae la caja de suministros
const MAX_DECALS = 140, MAX_FOOTPRINTS = 170;
const TAP_MAX_MS = 450;
const TAP_MAX_PX = 46;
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

const GRENADES = {
  explosiva: { name: "Granada explosiva", icon: "💣", color: "#ff9d5c", dmg: 85, radius: 150 },
  hielo: { name: "Granada de hielo", icon: "🧊", color: "#57e6ff", dmg: 40, radius: 160 },
  fuego: { name: "Granada incendiaria", icon: "🔥", color: "#ff5d5d", dmg: 45, radius: 150 },
  electrica: { name: "Granada eléctrica", icon: "⚡", color: "#ffd23f", dmg: 40, radius: 165 },
  racimo: { name: "Granada de racimo", icon: "✨", color: "#c9b8ff", dmg: 55, radius: 130 },
};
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
    hp: 100, speed: 142, fireRate: 3.2, dmg: 13, bulletSpeed: 660, spread: 0.055, pellets: 1, range: 560,
    mag: 12, regenDelay: 0.65, regenRate: 4.16, fullReload: 3.41, mass: 1.0, weight: 1.0, wallDmg: 16, bulletColor: "#ffd23f",
    palette: { H: "#8a5a2b", S: "#f2c184", C: "#b33a3a", P: "#3a4a8a", B: "#4a2f18", G: "#d9d9d9" },
    sprite: ["...HHHHHH...","..HHHHHHHH..",".HHHHHHHHHH.","...SSSSSS...","...S.SS.S...","...SSSSSS...","..CCCCCCCC..",".SCCCCCCCCS.",".S.CCCCCC.G.","...PPPPPP...","...PP..PP...","...PP..PP...","..BBB..BBB.."],
  },
  {
    id: "robot", name: "Robo-Tanque", weapon: "Escopeta de chatarra", unlockLevel: 1, arena: "estacion",
    desc: "Lento y duro de pelar. De cerca, devastador… y demuele muros.",
    hp: 165, speed: 111, fireRate: 1.15, dmg: 9, bulletSpeed: 580, spread: 0.17, pellets: 5, range: 380,
    mag: 8, regenDelay: 0.8, regenRate: 2.08, fullReload: 4.06, mass: 1.7, weight: 1.8, wallDmg: 9, bulletColor: "#ff9d5c",
    palette: { M: "#9aa7b8", D: "#4c5a6e", E: "#57e6ff", R: "#ff5d5d", B: "#2e3745" },
    sprite: [".....RR.....",".....MM.....","..MMMMMMMM..","..MEE..EEM..","..MMMMMMMM..","...DDDDDD...",".MMMMMMMMMM.",".MDMDDDDMDM.",".M.MDDDDM.M.","...DDDDDD...","...DD..DD...","...DD..DD...","..BBB..BBB.."],
  },
  {
    id: "ninja", name: "Ninja Veloz", weapon: "Shurikens", unlockLevel: 3, arena: "templo",
    desc: "Rapidísimo y frágil. Entra, pincha y desaparece.",
    hp: 75, speed: 189, fireRate: 5.2, dmg: 8, bulletSpeed: 740, spread: 0.075, pellets: 1, range: 500,
    mag: 20, regenDelay: 0.5, regenRate: 7.52, fullReload: 3.19, mass: 0.65, weight: 0.55, wallDmg: 7, bulletColor: "#c9f2ff",
    palette: { N: "#23233a", S: "#f2c184", R: "#ff5d5d", W: "#e8e8f2" },
    sprite: ["...NNNNNN...","..NNNNNNNN.R","..NSSSSSSN..","..NS.NN.SN..","..NNNNNNNN..","...NNNNNN...","..NNNNNNNN..",".SNNRRRRNNS.",".S.NNNNNN...","...NN..NN...","...NN..NN...","..NN....NN..",".WWW....WWW."],
  },
  {
    id: "astronauta", name: "La Astronauta", weapon: "Rifle de plasma", unlockLevel: 4, arena: "luna",
    desc: "Disparo lento y potente. Un impacto se nota, también en el muro.",
    hp: 110, speed: 130, fireRate: 1.5, dmg: 30, bulletSpeed: 840, spread: 0.022, pellets: 1, range: 680,
    mag: 10, regenDelay: 0.75, regenRate: 2.48, fullReload: 4.35, mass: 1.15, weight: 1.2, wallDmg: 34, bulletColor: "#8be9c9",
    palette: { W: "#eef1f6", V: "#2b6cb0", O: "#ff8c42", D: "#8a97a8" },
    sprite: ["...WWWWWW...","..WWVVVVWW..","..WVWWWWVW..","..WWVVVVWW..","...WWWWWW...","..WWOOOOWWW.",".WWWWWWWWWW.",".WW.WWWW.WW.","....WWWW....","...WW..WW...","...WW..WW...","...WW..WW...","..DDD..DDD.."],
  },
  {
    id: "pirata", name: "La Pirata", weapon: "Trabucazo", unlockLevel: 5, arena: "isla",
    desc: "Un trabucazo de metralla y a recargar tras un barril.",
    hp: 120, speed: 134, fireRate: 0.95, dmg: 7, bulletSpeed: 620, spread: 0.24, pellets: 7, range: 420,
    mag: 6, regenDelay: 0.9, regenRate: 1.52, fullReload: 3.92, mass: 1.1, weight: 1.1, wallDmg: 8, bulletColor: "#ffe08a",
    palette: { K: "#2b2b3a", S: "#e8a878", R: "#c22f4e", W: "#f4ead5", G: "#ffd23f", B: "#4a2f18" },
    sprite: ["..KKKKKKKK..",".KKKKKKKKKK.","..KSSSSSSK..","..KS.KK.SKG.","...SSSSSS...","..RRRRRRRR..",".SRRWWWW RRS".replace(" ","R"),".S.RRRRRR...","...BBBBBB...","...KK..KK...","...KK..KK...","...KK..KK...","..BBB..BBB.."],
  },
  {
    id: "mago", name: "El Mago", weapon: "Orbe arcano", unlockLevel: 6, arena: "bosque",
    desc: "Orbes lentos que explotan: daño en área y boquetes en el muro.",
    hp: 90, speed: 136, fireRate: 1.3, dmg: 22, bulletSpeed: 500, spread: 0.04, pellets: 1, range: 560,
    mag: 8, regenDelay: 0.8, regenRate: 1.92, fullReload: 4.35, mass: 0.85, weight: 0.8, wallDmg: 26, splash: 62, bulletSize: 9, bulletColor: "#c9b8ff",
    palette: { P: "#5b3a9e", S: "#f2c184", W: "#e8e8f2", G: "#ffd23f", D: "#3a2566" },
    sprite: [".....PP.....","....PPPP....","...PPPPPP...","..PPPPPPPP.G","...SSSSSS...","...S.SS.S...","...WWWWWW...","..PPPPPPPP..",".SPPGGGGPPS.",".S.PPPPPP...","...PPPPPP...","...PP..PP...","..DDD..DDD.."],
  },
  {
    id: "caballera", name: "La Caballera", weapon: "Ballesta pesada", unlockLevel: 7, arena: "castillo",
    desc: "Virotes que atraviesan monigotes y muros blandos.",
    hp: 135, speed: 124, fireRate: 1.7, dmg: 24, bulletSpeed: 920, spread: 0.016, pellets: 1, range: 720,
    mag: 8, regenDelay: 0.7, regenRate: 2.24, fullReload: 3.77, mass: 1.35, weight: 1.45, wallDmg: 20, pierce: true, bulletColor: "#f4ead5",
    palette: { M: "#c7d0dd", D: "#6e7f9e", R: "#b33a3a", G: "#ffd23f", B: "#2e3745" },
    sprite: [".....RR.....","...MMMMMM...","..MMMMMMMM..","..MMDDDDMM..","..MMMMMMMM..","...MMMMMM...","..MMMMMMMM..",".MMMMGGMMMM.",".MM.MMMM.MM.","...DDDDDD...","...DD..DD...","...DD..DD...","..BBB..BBB.."],
  },
  {
    id: "cavernicola", name: "El Cavernícola", weapon: "Pedradas", unlockLevel: 8, arena: "cueva",
    desc: "Piedras enormes que aplastan y abren paso a golpes.",
    hp: 150, speed: 128, fireRate: 1.1, dmg: 26, bulletSpeed: 550, spread: 0.085, pellets: 1, range: 480,
    mag: 8, regenDelay: 0.85, regenRate: 1.84, fullReload: 4.5, mass: 1.5, weight: 1.6, wallDmg: 40, splash: 48, bulletSize: 10, bulletColor: "#d9c9a8",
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
  facil:   { label: "Fácil",   react: [1.1, 1.7], aimErr: 0.24, rate: 0.45, aggression: 0.45, hpMul: 0.65 },
  normal:  { label: "Normal",  react: [0.6, 1.05], aimErr: 0.13, rate: 0.68, aggression: 0.85, hpMul: 0.85 },
  dificil: { label: "Difícil", react: [0.22, 0.45], aimErr: 0.045, rate: 0.92, aggression: 1.25, hpMul: 1.10 },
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
  if (terrain.onChange) terrain.onChange(idx, terrain.hp[idx], terrain.type[idx]);
  if (terrain.hp[idx] <= 0) {
    terrain.type[idx] = 0;
    terrain.solidCount--;
    if (terrain.onChange) terrain.onChange(idx, 0, 0);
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
      const falloff = (dx === 0 && dy === 0) ? 1 : (Math.abs(dx) + Math.abs(dy) === 1 ? 0.8 : 0.5);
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
      if (terrain.onChange) terrain.onChange(idx, 18, 3);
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
  if (terrain.onChange) terrain.onChange(idx, 20, 3);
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
        if (terrain.onChange) terrain.onChange(idx, 0, 0);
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
/* Aplica un cambio de celda recibido del servidor [idx,hp,type]. */
function applyTerrainChange(terrain, idx, hp, type) {
  if (!terrain || idx < 0 || idx >= GRID_N * GRID_N) return;
  const was = terrain.type[idx] !== 0 && terrain.hp[idx] > 0;
  terrain.hp[idx] = hp; terrain.type[idx] = type;
  if (type && hp > terrain.max[idx]) terrain.max[idx] = hp;
  const now = type !== 0 && hp > 0;
  if (was && !now) terrain.solidCount--;
  if (!was && now) terrain.solidCount++;
  refreshCell(terrain, idx % GRID_N, Math.floor(idx / GRID_N));
}
/* Indicador de apuntado: hasta dónde llega la línea (primer muro o
   alcance útil). Lógica pura para cliente y tests. */
function aimLineEnd(x, y, angle, terrain, maxLen) {
  const len = maxLen || AIM_LINE_LEN;
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const steps = Math.ceil(len / (CELL * 0.5));
  for (let i = 2; i <= steps; i++) {
    const d = i * CELL * 0.5;
    if (terrain && solidAt(terrain, x + dx * d, y + dy * d)) {
      return { x: x + dx * d, y: y + dy * d, dist: d, hitWall: true };
    }
  }
  return { x: x + dx * len, y: y + dy * len, dist: len, hitWall: false };
}
/* ¿Hay muro pegado en la dirección de apuntado? Devuelve distancia
   desde el borde del monigote al muro o -1. Para el ataque especial. */
function wallAheadDist(e, angle, terrain) {
  if (!terrain) return -1;
  const dx = Math.cos(angle), dy = Math.sin(angle);
  for (let d = e.r * 0.4; d <= e.r + WALL_SMASH_RANGE; d += 4) {
    if (solidAt(terrain, e.x + dx * d, e.y + dy * d)) return Math.max(0, d - e.r);
  }
  return -1;
}

/* ---------- Instancia de simulación ---------- */
function createSim(opts) {
  opts = opts || {};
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
  hurtDir: null, killFlashT: 0, banner: null, difficulty: "normal", tutorial: false,
  player: null, time: 0, circleR: ARENA_R, powerTimer: 0, endTimer: -1, xpAwarded: false,
  camX: 0, camY: 0, shake: 0, lastResult: null,
  fx: true, events: [], terrainChanges: [], ended: false, winnerTeam: null,
  results: null, online: false, viewerId: null, collectChanges: false,
};
function rand(a, b) { return a + Math.random() * (b - a); }
function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

let nextEntityId = 1;
function makeEntity(charIdx, team, isPlayer, name, x, y, id, human) {
  const c = CHARACTERS[charIdx];
  return {
    id: id !== undefined && id !== null ? id : nextEntityId++,
    human: !!human, connected: true,
    input: { mx: 0, my: 0, aim: null, firing: false, quick: false, dash: false },
    char: c, charIdx, team, isPlayer, name, x, y, vx: 0, vy: 0, r: PLAYER_R,
    hp: c.hp, maxHp: c.hp, angle: rand(0, Math.PI * 2), fireCd: rand(0.2, 0.8),
    ammo: c.mag, sinceShot: 9, bloom: 0, straightT: 0, stepPhase: rand(0, 9),
    alive: true, kills: 0, speedT: 0, shieldT: 0, hurtT: 0, walkT: rand(0, 9),
    reloadT: 0, reloadTotal: 0,
    buildT: 0, demoT: 0, pierceT: 0, muzzleT: 0,
    doubleT: 0, bounceT: 0, buildCd: 0,
    dashCd: 0, dashT: 0, dashDx: 0, dashDy: 0, wallSmashCd: 0, smashT: 0, lives: 1, respawnT: 0, invulnT: 0, deathX: 0, deathY: 0, grenade: null, slowT: 0, burnT: 0, stunT: 0, noiseT: 0,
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

function startMatch(config) {
  config = config || {};
  if (config.mode) S.mode = config.mode;
  if (config.mapIdx !== undefined) S.selMap = clamp(config.mapIdx | 0, 0, MAPS.length - 1);
  if (config.charIdx !== undefined) S.selChar = clamp(config.charIdx | 0, 0, CHARACTERS.length - 1);
  if (config.difficulty) S.difficulty = DIFFICULTIES[config.difficulty] ? config.difficulty : "normal";
  if (config.fx !== undefined) S.fx = !!config.fx;
  S.online = !!config.online;
  S.tutorial = !!config.tutorial;
  S.viewerId = config.viewerId !== undefined ? config.viewerId : null;
  S.map = MAPS[S.selMap];
  S.terrain = buildTerrain(S.map);
  S.terrainChanges = []; S.events = []; S.ended = false; S.winnerTeam = null;
  S.results = null; S.lastResult = null;
  S.terrain.onChange = (idx, hp, type) => {
    if (S.collectChanges) S.terrainChanges.push([idx, hp, type]);
  };
  S.entities = []; S.bullets = []; S.powerups = []; S.particles = []; S.flashes = [];
  S.lights = []; S.deathFx = []; S.focusHold = null;
  S.critters = []; S.flora = []; S.pickupFx = []; S.screenFlash = null; S.ambientT = 0;
  S.dmgNumbers = []; S.killFeed = []; S.decals = []; S.footprints = [];
  S.weather = []; S.fogMemory = []; S.fogTimer = 0;
  S.hurtDir = null; S.killFlashT = 0; S.banner = null;
  if (!config.difficulty) {
    S.difficulty = (S.profile && S.profile.settings && S.profile.settings.difficulty) || S.difficulty || "normal";
  }
  /* Teletransportes y movilidad fija: se limpia su sitio en el terreno.
     Esos cambios no se envían: el cliente construye el mismo terreno
     determinista y limpia los mismos discos. */
  S.features = arenaFeatures(S.map);
  for (const p of S.features.portals) clearDisc(S.terrain, p.x, p.y, 58);
  for (const m of S.features.mobility) {
    clearDisc(S.terrain, m.x, m.y, 52);
    clearDisc(S.terrain, m.x2, m.y2, 52);
  }
  S.crate = { state: "waiting", x: 0, y: 0, z: 1, t: 0, nextAt: CRATE_TIME };
  S.time = 0; S.circleR = ARENA_R; S.powerTimer = 0; S.endTimer = -1; S.xpAwarded = false;
  S.collectChanges = true;
  const cap = S.mode === "duos" ? 16 : 15;
  const humans = (config.players || []).slice(0, cap);
  const botCount = config.botCount === undefined || config.botCount === null
    ? cap - Math.max(humans.length, S.online ? 0 : 1)
    : clamp(Math.round(config.botCount), 0, cap);
  const total = Math.min(cap, Math.max(humans.length, S.online ? 0 : 1) + botCount);
  S.livesPerPlayer = clamp(Math.round(config.lives || 1), 1, 9);
  const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
  let botName = 0;
  for (let i = 0; i < total; i++) {
    /* Anillo de spawns con distancia mínima garantizada a los ya
       colocados (sin nacimientos pegados). */
    let x = 0, y = 0, bestSpawnD = -1;
    for (let k = 0; k < 40; k++) {
      const a = (i / total) * Math.PI * 2 + rand(-0.05, 0.05);
      const d = ARENA_R * rand(0.70, 0.80);
      const cx = Math.cos(a) * d, cy = Math.sin(a) * d;
      if (insideWall(cx, cy, PLAYER_R + 6)) continue;
      let md = Infinity;
      for (const o of S.entities) md = Math.min(md, Math.hypot(cx - o.x, cy - o.y));
      if (md > bestSpawnD) { bestSpawnD = md; x = cx; y = cy; }
      if (md > 330) break;
    }
    if (bestSpawnD < 0) { // todo el sector tapado: anillo completo
      const a = (i / total) * Math.PI * 2;
      x = Math.cos(a) * ARENA_R * 0.75; y = Math.sin(a) * ARENA_R * 0.75;
    }
    if (insideWall(x, y, PLAYER_R + 6)) {
      let best = null, bestD = -1;
      for (let k = 0; k < 120; k++) {
        const ra = rand(0, Math.PI * 2), rd = ARENA_R * rand(0.55, 0.84);
        const p = k % 2 ? freePoint(ARENA_R * 0.84)
          : { x: Math.cos(ra) * rd, y: Math.sin(ra) * rd };
        if (insideWall(p.x, p.y, PLAYER_R + 6)) continue;
        let md = Infinity;
        for (const o of S.entities) md = Math.min(md, Math.hypot(p.x - o.x, p.y - o.y));
        if (md > bestD) { bestD = md; best = p; }
        if (md > 340) break;
      }
      x = best.x; y = best.y;
    }
    const human = humans[i] || null;
    const team = human && human.team !== undefined ? human.team
      : S.mode === "duos" ? Math.floor(i / 2) : i;
    const isViewer = human ? human.id === S.viewerId : (!S.online && i === 0);
    /* Bots: cualquier personaje de los 8, desbloqueado o no. */
    const charIdx = human ? clamp(human.charIdx | 0, 0, CHARACTERS.length - 1)
      : isViewer ? S.selChar
      : Math.floor(Math.random() * CHARACTERS.length);
    const name = human ? (human.name || "Monigote")
      : isViewer ? "TÚ" : names[botName++] || "Bot";
    const e = makeEntity(charIdx, team, isViewer, name, x, y,
      human ? human.id : undefined, !!human || isViewer);
    e.angle = Math.atan2(-y, -x);
    e.lives = S.livesPerPlayer;
    if (!e.human) {
      const mul = (DIFFICULTIES[S.difficulty] || DIFFICULTIES.normal).hpMul || 1;
      e.maxHp = Math.round(e.maxHp * mul); e.hp = e.maxHp;
    }
    S.entities.push(e);
    if (isViewer) S.player = e;
  }
  if (!S.player) S.player = S.entities[0];
  for (let i = 0; i < 14; i++) spawnPowerup();
  spawnAmbient();
  S.camX = S.player.x; S.camY = S.player.y;
  S.screen = "playing";
  return S;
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
  if (!S.map || !S.fx) return;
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
  emitSfx("pickup", e.x, e.y, );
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
  if (!S.fx) return false;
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
  if (!S.fx) return;
  if (S.lights.length >= lightBudget()) S.lights.shift();
  S.lights.push({ x, y, color, r: radius, life, maxLife: life, alpha: alpha === undefined ? 0.5 : alpha });
}
/* Muerte v1.3: los píxeles del sprite explotan y vuelan HACIA la
   cámara (crecen con z y se separan del centro con parallax), con
   sombra que se desvanece y onda de choque. Tú/compañero/enemigo
   se distinguen por tamaño, duración y color de la onda. Si un
   enemigo muere tras un muro no se ve (no delata posiciones). */
function spawnDeathFx(target, attacker) {
  if (!S.fx) { emitEvent({ t: "death", x: Math.round(target.x), y: Math.round(target.y), id: target.id, charIdx: target.charIdx, team: target.team }); return; }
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
  const top = c.speed * (speedMul || 1) * bonus * (e.stunT > 0 ? 0 : e.slowT > 0 ? 0.45 : 1);
  const tx = want > 0 ? mx / Math.max(1, want) * top * Math.min(1, want) : 0;
  const ty = want > 0 ? my / Math.max(1, want) * top * Math.min(1, want) : 0;
  const accel = 1500 / c.mass;
  const dvx = tx - e.vx, dvy = ty - e.vy;
  const dv = Math.hypot(dvx, dvy), maxDv = accel * dt;
  if (dv <= maxDv) { e.vx = tx; e.vy = ty; }
  else { e.vx += dvx / dv * maxDv; e.vy += dvy / dv * maxDv; }
  return bonus;
}
/* Ataque especial pegado a muro: si disparas hacia un muro que
   tienes pegado/casi pegado (<=46 u desde tu borde), en vez de
   disparo normal golpeas el muro: área 3x3 celdas con daño alto
   en el centro, coste 2 balas y 1,1 s de enfriamiento. Abre paso
   mucho más rápido que a tiros, pero te deja vendido pegado al
   muro y gasta munición: no sustituye a demoler desde lejos. */
function tryWallSmash(e, angle) {
  if (!e.alive || e.wallSmashCd > 0 || e.reloadT > 0 || e.ammo < 1) return false;
  /* Cono generoso: basta disparar más o menos hacia el muro que te
     bloquea; se elige la celda pegada más cercana a tu dirección. */
  let best = null;
  for (let off = -55; off <= 55; off += 5) {
    const a = angle + off * Math.PI / 180;
    const dd = wallAheadDist(e, a, S.terrain);
    if (dd < 0 || dd > WALL_SMASH_RANGE + 14) continue;
    const score = Math.abs(off) + dd * 0.35;
    if (!best || score < best.score) best = { a, d: dd, score };
  }
  if (!best) return false;
  angle = best.a;
  const d = best.d;
  const tx = e.x + Math.cos(angle) * (e.r + d + CELL * 0.5);
  const ty = e.y + Math.sin(angle) * (e.r + d + CELL * 0.5);
  e.ammo = Math.max(0, e.ammo - WALL_SMASH_AMMO);
  if (e.ammo <= 0.0001) { e.ammo = 0; e.reloadT = e.reloadTotal = fullReloadTime(e.char); }
  e.sinceShot = 0;
  e.fireCd = Math.max(e.fireCd, 0.34);
  e.wallSmashCd = WALL_SMASH_CD;
  e.smashT = 0.28;
  e.angle = angle;
  const destroyed = damageTerrainAt(S.terrain, tx, ty, WALL_SMASH_DMG, 2);
  burst(tx, ty, S.map.wallTop, destroyed ? 20 : 12, 300);
  addSparks(tx, ty, angle + Math.PI, "#ffe8a8", 12);
  addLight(tx, ty, "#ffd23f", 150, 0.2, 0.6);
  addDecal(tx, ty);
  emitSfx("wallSmash", tx, ty, e.char.id);
  emitEvent({ t: "wallSmash", x: Math.round(tx), y: Math.round(ty), id: e.id, angle, destroyed });
  if (e.isPlayer) S.shake = Math.min(10, S.shake + 5);
  return true;
}
function shoot(e, angle, rateFactor) {
  const c = e.char;
  if (!e.alive || e.fireCd > 0 || e.reloadT > 0) return false;
  /* Solo humanos: los bots lo usan de forma explícita y ocasional
     en botThink, para no demoler medio mapa. */
  if (e.grenade) {
    const g = GRENADES[e.grenade]; e.grenade = null;
    e.fireCd = 0.55; e.angle = angle; e.muzzleT = 0.07;
    S.bullets.push({ x: e.x + Math.cos(angle) * (e.r + 4), y: e.y + Math.sin(angle) * (e.r + 4),
      vx: Math.cos(angle) * 430, vy: Math.sin(angle) * 430, dmg: g.dmg, wallDmg: 160,
      splash: g.radius, pierce: false, bounce: 0, life: 1.15, owner: e, team: e.team,
      color: g.color, size: 11, grenade: Object.keys(GRENADES).find(k => GRENADES[k] === g), z: 0 });
    emitSfx("explode", e.x, e.y);
    emitEvent({ t: "grenadeThrow", x: Math.round(e.x), y: Math.round(e.y) });
    return true;
  }
  if (e.human && tryWallSmash(e, angle)) return true;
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
  const moveFrac = Math.min(1, Math.hypot(e.vx, e.vy) / Math.max(1, c.speed));
  const effSpread = spreadFor(c, e.bloom) * (e.doubleT > 0 ? 1.45 : 1) * (0.55 + 1.65 * moveFrac);
  e.noiseT = Math.max(e.noiseT, 1.2);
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
  emitSfx("shoot", e.x, e.y, c.id);
  S.flashes.push({ x: e.x, y: e.y, team: e.team, life: 1.2 });
  /* Flash de luz del disparo: ilumina suelo y muros cercanos. */
  addLight(e.x + Math.cos(angle) * 30, e.y + Math.sin(angle) * 30,
    c.bulletColor, 105 + c.pellets * 9, 0.1, 0.5);
  return true;
}
function damage(target, amount, attacker) {
  if (!target.alive || target.hidden || target.invulnT > 0) return;
  if (target.shieldT > 0) {
    burst(target.x, target.y, "#57e6ff", 4);
    addLight(target.x, target.y, "#57e6ff", 85, 0.12, 0.4);
    if (attacker && attacker.isPlayer) addDmgNumber(target, 0, "#57e6ff");
    return;
  }
  target.hp -= amount;
  if (S.tutorial && target.hp < 1) target.hp = 1; // en el tutorial nadie muere
  target.hurtT = 0.15;
  burst(target.x, target.y, "#ff5d5d", 14, 340);
  burst(target.x, target.y, target.char.palette.K || "#ffffff", 8, 260);
  emitEvent({ t: "hit", x: Math.round(target.x), y: Math.round(target.y), amount: Math.round(amount), mine: !!(attacker && attacker.isPlayer) });
  if (attacker && attacker.isPlayer && amount >= 1) addDmgNumber(target, amount, "#fff8e0");
  if (target.isPlayer) {
    S.shake = Math.min(8, S.shake + 4);
    if (attacker) S.hurtDir = { angle: Math.atan2(attacker.y - target.y, attacker.x - target.x), t: 0.9 };
    emitSfx("hurt", null, null);
    emitVibrate(35);
  } else if (attacker && attacker.isPlayer) {
    emitSfx("hit", target.x, target.y, );
  }
  if (target.hp <= 0) {
    target.hp = 0; target.alive = false; target.transit = null; target.hidden = false;
    target.lives = Math.max(0, (target.lives || 1) - 1);
    target.deathX = target.x; target.deathY = target.y;
    target.respawnT = target.lives > 0 ? 3 : 0;
    spawnDeathFx(target, attacker);
    emitSfx("death", target.x, target.y, );
    if (target.isPlayer) { S.shake = Math.min(11, S.shake + 6); emitVibrate([70, 40, 120]); }
    if (attacker && attacker !== target) {
      attacker.kills++;
      S.killFeed.unshift({ text: attacker.name + " ▸ " + target.name, t: 4,
        mine: !!attacker.isPlayer, mate: attacker.team === (S.player && S.player.team) });
      S.killFeed = S.killFeed.slice(0, 5);
      if (attacker.isPlayer) { S.killFlashT = 0.45; emitSfx("kill", null, null); emitVibrate(55); }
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
  emitSfx("dash", e.x, e.y, );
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
  emitSfx(kind === "salto" ? "jump" : kind === "tirolina" ? "zip" : "tube", e.x, e.y, );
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
    if (tr.kind === "tubo") emitSfx("tube", e.x, e.y, );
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
        emitSfx("portal", e.x, e.y, );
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
  if ((crate.state === "waiting" || crate.state === "opened") && S.time >= (crate.nextAt || CRATE_TIME)) {
    const a = rand(0, Math.PI * 2), d = rand(0, Math.max(80, S.circleR * 0.78));
    crate.x = Math.cos(a) * d; crate.y = Math.sin(a) * d;
    clearDisc(S.terrain, crate.x, crate.y, 46);
    crate.state = "falling"; crate.t = 0; crate.z = 1;
    S.banner = { text: "📦 ¡Caja de suministros!", t: 2.4 };
    emitSfx("crate", null, null);
  } else if (crate.state === "falling") {
    crate.t += dt;
    crate.z = Math.max(0, 1 - crate.t / 3.6);
    if (crate.z <= 0) {
      crate.state = "landed";
      burst(crate.x, crate.y, "#d9a441", 18, 240);
      addLight(crate.x, crate.y, "#ffd23f", 170, 0.3, 0.55);
      emitSfx("demolish", crate.x, crate.y, );
    }
  } else if (crate.state === "landed") {
    for (const e of S.entities) {
      if (!e.alive || e.hidden) continue;
      if (dist2(e.x, e.y, crate.x, crate.y) < (e.r + 26) * (e.r + 26)) {
        crate.state = "opened";
        crate.nextAt = S.time + 60;
        e.hp = Math.min(e.maxHp, e.hp + 40);
        e.grenade = choice(Object.keys(GRENADES));
        if (e.isPlayer) S.banner = { text: GRENADES[e.grenade].icon + " " + GRENADES[e.grenade].name + ": tu próximo disparo", t: 2.6 };
        burst(crate.x, crate.y, "#ffd23f", 26, 300);
        addLight(crate.x, crate.y, "#ffd23f", 210, 0.4, 0.65);
        if (!e.isPlayer) S.banner = { text: "📦 " + e.name + " ha abierto la caja", t: 2.2 };
        emitSfx("crate", crate.x, crate.y, );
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
  emitSfx("explode", x, y, );
  addDecal(x, y);
  burst(x, y, "#ff9d5c", 14, 260);
  burst(x, y, b.color, 8, 200);
  addSparks(x, y, rand(0, Math.PI * 2), "#ffd23f", 10);
  addLight(x, y, "#ff9d5c", 190, 0.22, 0.65);
  damageTerrainAt(S.terrain, x, y, b.wallDmg, b.grenade ? 3 : 1);
  for (const e of S.entities) {
    if (!e.alive || e.team === b.team) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (!e.hidden && d < b.splash + e.r) {
      damage(e, b.dmg * (d < b.splash * 0.5 ? 1 : 0.55), b.owner);
      if (b.grenade === "hielo") e.slowT = 3;
      if (b.grenade === "fuego") e.burnT = 3;
      if (b.grenade === "electrica") e.stunT = 1.1;
    }
  }
  if (b.grenade === "racimo") {
    for (let i = 0; i < 5; i++) {
      const a = rand(0, Math.PI * 2), dd = rand(60, 150);
      const cx = x + Math.cos(a) * dd, cy = y + Math.sin(a) * dd;
      burst(cx, cy, "#c9b8ff", 10, 280);
      damageTerrainAt(S.terrain, cx, cy, 90, 2);
      for (const e of S.entities) {
        if (e.alive && e.team !== b.team && Math.hypot(e.x - cx, e.y - cy) < 95) damage(e, 30, b.owner);
      }
    }
  }
  if (b.grenade) emitEvent({ t: "grenadeBoom", x: Math.round(x), y: Math.round(y), color: b.color });
}

/* ---------- IA de los bots ---------- */
function botThink(e, dt) {
  if (e.tutorialDummy) { e.vx = 0; e.vy = 0; return { x: 0, y: 0 }; }
  if (S.tutorial) { // bots pacíficos: pasean, no disparan
    e.ai.wanderT = (e.ai.wanderT || 0) - dt;
    if (e.ai.wanderT <= 0) { e.ai.wanderT = rand(2, 4); e.ai.wanderA = rand(0, Math.PI * 2); }
    return { x: Math.cos(e.ai.wanderA || 0) * 0.35, y: Math.sin(e.ai.wanderA || 0) * 0.35 };
  }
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
  /* Pegado a un muro que le bloquea: ataque especial para abrirse paso. */
  if (e.wallSmashCd <= 0 && e.ammo >= e.char.mag * 0.6 && (mx || my) &&
      Math.random() < dt * 0.05) {
    tryWallSmash(e, Math.atan2(my, mx));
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
      const side = e.lastStepMark % 2 === 0 ? 1 : -1;
      const pa = Math.atan2(e.vy, e.vx) + Math.PI / 2;
      S.footprints.push({ x: e.x + Math.cos(pa) * 7 * side, y: e.y + 4 + Math.sin(pa) * 7 * side,
        angle: Math.atan2(e.vy, e.vx), side, life: 2.6 });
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
  for (const e of S.entities) if (e.alive || e.respawnT > 0) teams.add(e.team);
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
  if (S.tutorial) S.circleR = 680; // arena pequeña y círculo pausado en el tutorial
  else {
    S.circleR = circleRadiusAt(S.time);
    if (CIRCLE_PHASES.some(([a]) => S.time - dt < a && S.time >= a)) emitSfx("circle", null, null);
  }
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
  const zoneDps = S.tutorial ? 0 : 5 + S.time / 20;

  for (const e of S.entities) {
    if (!e.alive) {
      if (e.respawnT > 0) {
        e.respawnT -= dt;
        if (e.respawnT <= 0 && !S.ended) {
          let px = e.deathX, py = e.deathY;
          for (let k = 0; k < 24; k++) {
            const a = rand(0, Math.PI * 2), dd = rand(90, 190);
            const cx = e.deathX + Math.cos(a) * dd, cy = e.deathY + Math.sin(a) * dd;
            if (Math.hypot(cx, cy) < Math.min(S.circleR, ARENA_R) - 40 && !insideWall(cx, cy, e.r + 4)) { px = cx; py = cy; break; }
          }
          e.x = px; e.y = py; e.hp = e.maxHp; e.alive = true; e.invulnT = 2;
          e.ammo = e.char.mag; e.reloadT = 0; e.vx = 0; e.vy = 0;
          burst(e.x, e.y, "#8be9c9", 16, 260);
          emitEvent({ t: "respawn", id: e.id, x: Math.round(e.x), y: Math.round(e.y), lives: e.lives });
        }
      }
      continue;
    }
    e.invulnT = Math.max(0, e.invulnT - dt);
    e.noiseT = Math.max(0, (e.noiseT || 0) - dt);
    if (Math.hypot(e.vx, e.vy) > e.char.speed * 0.82) e.noiseT = Math.max(e.noiseT, 0.35);
    e.slowT = Math.max(0, (e.slowT || 0) - dt);
    e.stunT = Math.max(0, (e.stunT || 0) - dt);
    if (e.burnT > 0) { e.burnT -= dt; e.hp -= 9 * dt; burst(e.x, e.y, "#ff9d5c", 1, 120); if (e.hp <= 0) damage(e, 1, null); }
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
    e.wallSmashCd = Math.max(0, e.wallSmashCd - dt);
    e.smashT = Math.max(0, e.smashT - dt);
    if (updateTransit(e, dt)) {
      if (Math.hypot(e.x, e.y) > S.circleR) damage(e, zoneDps * dt, null);
      continue;
    }

    if (e.human && e.connected) {
      const inp = e.input;
      let mx = clamp(inp.mx || 0, -1, 1), my = clamp(inp.my || 0, -1, 1);
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; }
      if (inp.dash) {
        inp.dash = false;
        const dx = isFinite(inp.dashX) && (inp.dashX || inp.dashY) ? inp.dashX : (mx || Math.cos(e.angle));
        const dy = isFinite(inp.dashY) && (inp.dashX || inp.dashY) ? inp.dashY : (my || Math.sin(e.angle));
        tryDash(e, dx, dy);
      }
      moveEntity(e, mx, my, dt);
      if (inp.quick) {
        inp.quick = false;
        e.fireCd = Math.min(e.fireCd, 0.05); // el toque rápido siempre responde
        const near = visibleEnemies(e, e.char.range)[0];
        shoot(e, near ? Math.atan2(near.e.y - e.y, near.e.x - e.x) : e.angle, QUICK_FIRE_FACTOR);
      } else if (inp.firing && inp.aim !== null && inp.aim !== undefined && isFinite(inp.aim)) {
        shoot(e, inp.aim, 1);
      } else if (inp.aim !== null && inp.aim !== undefined && isFinite(inp.aim)) {
        e.angle = inp.aim;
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
      emitSfx("wallBuild", b.x, b.y, );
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
        emitSfx("wallBuild", b.x, b.y, );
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
        emitSfx(destroyed ? "demolish" : "wallHit", b.x, b.y, );
        if (destroyed) addLight(b.x, b.y, b.color, 95, 0.14, 0.4);
        if (b.build) {
          const back = 26;
          const sp = Math.hypot(b.vx, b.vy) || 1;
          createWallArc(S.terrain, b.x - b.vx / sp * back, b.y - b.vy / sp * back,
            Math.atan2(b.vy, b.vx), S.entities);
          emitSfx("wallBuild", b.x, b.y, );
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
          emitSfx("bounce", b.x, b.y, );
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
  const freeCam = S.player && !S.player.alive && !(S.player.respawnT > 0) &&
    !S.entities.some(e => e !== S.player && e.team === S.player.team && e.alive);
  if (!freeCam) {
    const focus = S.focusHold || spectateTarget();
    S.camX += (focus.x - S.camX) * Math.min(1, dt * 6);
    S.camY += (focus.y - S.camY) * Math.min(1, dt * 6);
  }
  S.shake = Math.max(0, S.shake - dt * 26);

  const teams = aliveTeams();
  if (teams.size <= 1 && !S.ended) {
    if (S.endTimer < 0) S.endTimer = 1.55;
    S.endTimer -= dt;
    if (S.endTimer <= 0) finishMatch(teams.size === 1 ? [...teams][0] : null);
  }
}

/* ---------- Eventos para cliente (sonido/efectos) ---------- */
function emitEvent(ev) { if (S.events.length < 240) S.events.push(ev); }
function emitSfx(name, x, y, charId) {
  emitEvent({ t: "sfx", name, x: x === null || x === undefined ? null : Math.round(x),
    y: y === null || y === undefined ? null : Math.round(y), charId: charId || null });
}
function emitVibrate(pattern) { emitEvent({ t: "vibrate", pattern }); }
function drainEvents() { const ev = S.events; S.events = []; return ev; }
function drainTerrainChanges() {
  const byIdx = new Map();
  for (const c of S.terrainChanges) byIdx.set(c[0], c);
  S.terrainChanges = [];
  return [...byIdx.values()];
}
function finishMatch(winnerTeam) {
  if (S.ended) return;
  S.ended = true;
  S.winnerTeam = winnerTeam;
  const teamScore = {};
  for (const e of S.entities) {
    if (!teamScore[e.team]) teamScore[e.team] = { team: e.team, alive: 0, kills: 0, hp: 0 };
    if (e.alive) { teamScore[e.team].alive++; teamScore[e.team].hp += e.hp; }
    teamScore[e.team].kills += e.kills;
  }
  const ranked = Object.values(teamScore).sort((a, b) =>
    (b.team === winnerTeam) - (a.team === winnerTeam) ||
    b.alive - a.alive || b.kills - a.kills || b.hp - a.hp);
  const placeOf = {};
  ranked.forEach((r, i) => { placeOf[r.team] = i + 1; });
  S.results = S.entities.map(e => ({
    id: e.id, name: e.name, charIdx: e.charIdx, team: e.team, human: e.human,
    kills: e.kills, alive: e.alive, placement: placeOf[e.team],
    won: e.team === winnerTeam,
  })).sort((a, b) => a.placement - b.placement || b.kills - a.kills);
  const mine = S.player ? S.results.find(r => r.id === S.player.id) : null;
  S.lastResult = mine ? { won: mine.won, placement: mine.placement, kills: mine.kills } : null;
  S.screen = "end";
  emitEvent({ t: "end", winnerTeam });
}
/* ---------- API multijugador / cliente ---------- */
function entityById(id) { return S.entities.find(e => e.id === id) || null; }
function setInput(id, input) {
  const e = entityById(id);
  if (!e || !input) return false;
  const num = (v, lo, hi) => isFinite(v) ? clamp(v, lo, hi) : 0;
  e.input.mx = num(input.mx, -1, 1);
  e.input.my = num(input.my, -1, 1);
  e.input.aim = isFinite(input.aim) ? input.aim : null;
  e.input.firing = !!input.firing;
  if (input.quick) e.input.quick = true;
  if (input.dash) { e.input.dash = true; e.input.dashX = num(input.dashX, -1, 1); e.input.dashY = num(input.dashY, -1, 1); }
  return true;
}
function addPlayer(p) {
  if (!p || entityById(p.id)) return entityById(p && p.id);
  const cap = S.mode === "duos" ? 16 : 15;
  if (S.entities.length >= cap && !S.entities.some(e => !e.human && e.alive)) return null;
  const bot = S.entities.find(e => !e.human);
  let x, y, team;
  if (bot && S.entities.length >= cap) {
    x = bot.x; y = bot.y; team = p.team !== undefined ? p.team : bot.team;
    S.entities.splice(S.entities.indexOf(bot), 1);
  } else {
    const pt = freePoint(Math.min(S.circleR, ARENA_R) * 0.8);
    x = pt.x; y = pt.y;
    team = p.team !== undefined ? p.team : (S.mode === "duos" ? Math.floor(S.entities.length / 2) : S.entities.length);
  }
  const e = makeEntity(clamp(p.charIdx | 0, 0, CHARACTERS.length - 1), team, false, p.name || "Monigote", x, y, p.id, true);
  e.lives = S.livesPerPlayer || 1; e.invulnT = 2;
  S.entities.push(e);
  return e;
}
function setHuman(id, human, connected) {
  const e = entityById(id);
  if (!e) return false;
  e.human = !!human;
  if (connected !== undefined) e.connected = !!connected;
  if (!e.human || !e.connected) {
    e.input = { mx: 0, my: 0, aim: null, firing: false, quick: false, dash: false };
  }
  return true;
}
function snapshot() {
  return {
    time: Math.round(S.time * 100) / 100,
    circleR: Math.round(S.circleR),
    mapIdx: S.selMap, mode: S.mode,
    entities: S.entities.map(e => ({
      id: e.id, name: e.name, charIdx: e.charIdx, team: e.team,
      human: e.human, connected: e.connected, alive: e.alive, hidden: e.hidden,
      x: Math.round(e.x), y: Math.round(e.y), vx: Math.round(e.vx), vy: Math.round(e.vy),
      angle: Math.round(e.angle * 1000) / 1000, hp: Math.round(e.hp), maxHp: e.maxHp,
      ammo: Math.round(e.ammo * 100) / 100, mag: e.char.mag, kills: e.kills,
      shieldT: Math.round(e.shieldT * 10) / 10, speedT: Math.round(e.speedT * 10) / 10,
      buildT: Math.round(e.buildT * 10) / 10, demoT: Math.round(e.demoT * 10) / 10,
      pierceT: Math.round(e.pierceT * 10) / 10, doubleT: Math.round(e.doubleT * 10) / 10,
      bounceT: Math.round(e.bounceT * 10) / 10, reloadT: Math.round(e.reloadT * 100) / 100,
      reloadTotal: e.reloadTotal, dashCd: Math.round(e.dashCd * 100) / 100,
      wallSmashCd: Math.round(e.wallSmashCd * 100) / 100, smashT: Math.round(e.smashT * 100) / 100,
      grenade: e.grenade, noiseT: Math.round((e.noiseT || 0) * 10) / 10, lives: e.lives, respawnT: Math.round(e.respawnT * 10) / 10, invulnT: Math.round(e.invulnT * 10) / 10,
      muzzleT: Math.round(e.muzzleT * 100) / 100, hurtT: Math.round(e.hurtT * 100) / 100,
      z: Math.round((e.z || 0) * 100) / 100,
      transit: e.transit ? { kind: e.transit.kind } : null,
    })),
    bullets: S.bullets.map(b => ({
      x: Math.round(b.x), y: Math.round(b.y), vx: Math.round(b.vx), vy: Math.round(b.vy),
      team: b.team, color: b.color, size: b.size, build: !!b.build,
    })),
    powerups: S.powerups.map(p => ({ type: p.type, x: Math.round(p.x), y: Math.round(p.y), bob: Math.round(p.bob * 10) / 10 })),
    crate: S.crate ? { state: S.crate.state, x: Math.round(S.crate.x), y: Math.round(S.crate.y),
      z: Math.round(S.crate.z * 100) / 100 } : null,
    critters: S.critters.map(c => ({ kind: c.kind, x: Math.round(c.x), y: Math.round(c.y),
      z: Math.round(c.z * 100) / 100, state: c.state, seed: c.seed })),
    killFeed: S.killFeed.map(k => ({ text: k.text, t: k.t })),
    banner: S.banner ? { text: S.banner.text, t: S.banner.t } : null,
    terrainChanges: drainTerrainChanges(),
    events: drainEvents(),
    ended: S.ended, winnerTeam: S.winnerTeam,
    results: S.ended ? S.results : null,
  };
}

  if (opts.fx !== undefined) S.fx = !!opts.fx;
  return {
    S, startMatch, update, snapshot, setInput, setHuman, entityById,
    drainEvents, drainTerrainChanges, makeEntity, shoot, tryWallSmash,
    tryDash, damage, applyPowerup, visibleEnemies, updateAmmo,
    burstDps, sustainedDps, emptySustainedDps, fullReloadTime, firstBulletWait,
    spreadFor, classifyTap, stepVelocity, critterFleeRadius, updateCritters,
    particleBudget, lightBudget, noteFrameTime, addParticle, addLight,
    addSparks, burst, spawnDeathFx, updateDeathFx, startTransit, updateTransit,
    checkFeatures, updateCrate, finishMatch, aliveTeams, spectateTarget, addPlayer,
  };
}

const MonigotesSim = {
  ARENA_R, MATCH_SECONDS, PLAYER_R, VIEW_W, CELL, GRID_N, XP_LEVELS, XP_LEVELS_V1,
  CIRCLE_PHASES, CHARACTERS, MAPS, POWERUPS, DIFFICULTIES, PERSONALITIES,
  PERSONALITY_IDS, COSMETICS, BOT_NAMES,
  WALL_BUILD_RANGE, WALL_BUILD_CELLS, WALL_BUILD_CD, FOG_VIEW_DIST,
  DASH_CD, DASH_TIME, DASH_SPEED, PORTAL_CD, CRATE_TIME, GRENADES,
  WALL_SMASH_RANGE, WALL_SMASH_CD, WALL_SMASH_AMMO, WALL_SMASH_DMG, AIM_LINE_LEN,
  MAX_PARTICLES, MAX_LIGHTS, MAX_DEATH_FX, TAP_MAX_MS, TAP_MAX_PX,
  clamp, dist2, pointInRect, segmentIntersectsCircle, segmentIntersectsRect,
  orientationIndex, circleRadiusAt, levelForXp, seededRng,
  cellIndex, worldToCell, buildTerrain, solidCell, solidAt, damageCell,
  damageTerrainAt, createWallAt, createWallArc, clearDisc, applyTerrainChange,
  pointVisible, visibilityPolygon, hasLineOfSight, aimLineEnd, wallAheadDist,
  arenaExtras, arenaFeatures, weightedPowerupType, viewHeightFor,
  createSim,
};
if (typeof module !== "undefined" && module.exports) module.exports = MonigotesSim;
if (typeof window !== "undefined") window.MonigotesSim = MonigotesSim;
if (typeof self !== "undefined" && typeof window === "undefined") self.MonigotesSim = MonigotesSim;
})();
