"use strict";
/* Tests de lógica pura: node test/logic.test.js */
const assert = require("assert");
const G = require("../game.js");

let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }

/* --- Contenido v1.3: 8 monigotes, 8 arenas, sin invisibilidad --- */
ok(!("invisibilidad" in G.POWERUPS), "la invisibilidad ya no existe como power-up");
ok(Object.keys(G.POWERUPS).length === 6, "quedan 6 power-ups");
for (const t of Object.keys(G.POWERUPS)) {
  ok(G.POWERUPS[t].weight > 0, t + " tiene peso de aparición");
}
ok(G.weightedPowerupType(0) === "velocidad", "sorteo ponderado: primer tramo");
ok(G.weightedPowerupType(0.999) === "perforante", "sorteo ponderado: último tramo");
for (let i = 0; i < 200; i++) {
  ok(G.weightedPowerupType(i / 200) !== "invisibilidad", "nunca sale invisibilidad");
}
/* Cámara v1.3: vista vertical mayor en horizontal. */
ok(G.VIEW_W === 1275, "vista de cámara 1275 u (antes 1140)");
ok(Math.abs(G.viewHeightFor(1920, 1080) - 717.2) < 1, "en 16:9 se ven ~717 u de alto (antes 641)");
ok(G.viewHeightFor(2400, 1080) > 1140 * 1080 / 2400 * 1.1, "en móvil 20:9 también se ve >10 % más arriba/abajo");
ok(G.CHARACTERS.length === 8, "8 personajes");
ok(G.MAPS.length === 8, "8 escenarios");
for (const ch of G.CHARACTERS) {
  ok(G.mapById(ch.arena), ch.name + " tiene arena asociada");
  ok(G.mapById(ch.arena).charId === ch.id, "la arena de " + ch.name + " lo señala a él");
  ok(ch.mag >= 3 && ch.regenDelay > 0 && ch.regenRate > 0 && ch.fullReload > 0, ch.name + " tiene cargador, regeneración y recarga completa");
  ok(G.fullReloadTime(ch) > G.firstBulletWait(ch), ch.name + ": recarga completa tarda más que la primera bala parcial");
  ok(G.emptySustainedDps(ch) < G.burstDps(ch) * 0.6, ch.name + ": DPS vaciando muy por debajo de ráfaga");
  ok(G.emptySustainedDps(ch) < G.sustainedDps(ch) * 1.1, ch.name + ": vaciar a cero no es siempre óptimo (" +
    G.emptySustainedDps(ch).toFixed(1) + " vs parcial " + G.sustainedDps(ch).toFixed(1) + ")");
  ok(G.sustainedDps(ch) < G.burstDps(ch) * 0.55, ch.name + ": DPS sostenido muy por debajo del de ráfaga (" +
    G.sustainedDps(ch).toFixed(1) + " vs " + G.burstDps(ch).toFixed(1) + ")");
  ok(ch.spread > 0, ch.name + " tiene dispersión");
}
ok(new Set(G.MAPS.map(m => m.charId)).size === 8, "cada arena es de un monigote distinto");

/* --- Línea de visión con formas (compatibilidad) --- */
const map = G.MAPS[0];
ok(G.hasLineOfSight(-800, -800, -700, -800, map), "sin muro entre medias se ve");
ok(!G.hasLineOfSight(-500, -68, 500, -68, map), "muro horizontal bloquea la visión");
ok(!G.hasLineOfSight(-200, 0, 200, 0, map), "roca central bloquea la visión");

/* --- Destrucción granular pixel a pixel --- */
const wallMap = { id: "test", hardness: 30, rects: [{ x: -15, y: -150, w: 30, h: 300 }], circles: [] };
const terrain = G.buildTerrain(wallMap);
ok(terrain.solidCount > 30, "el muro se rasteriza en muchas celdas (" + terrain.solidCount + ")");
ok(G.solidAt(terrain, 0, 0), "celda central sólida");
ok(!G.hasLineOfSight(-200, 0, 200, 0, wallMap, terrain), "el muro bloquea la visión en la rejilla");
/* Erosión: un impacto no basta, varios sí (daño por celda). */
const before = terrain.solidCount;
ok(!G.damageCell(terrain, 90, 90, 16), "un impacto de revólver no destruye la celda");
ok(G.solidAt(terrain, 0, 0), "la celda sigue en pie, agrietada");
ok(G.damageCell(terrain, 90, 90, 16), "el segundo impacto la destruye");
ok(terrain.solidCount === before - 1, "se destruye celda a celda");
/* Abrir un hueco completo: la visión y el paso se abren. */
for (let x = -20; x <= 20; x += 10) {
  for (let i = 0; i < 4; i++) G.damageTerrainAt(terrain, x, 0, 20, 0);
}
ok(!G.solidAt(terrain, 0, 0), "hueco abierto en el muro");
ok(G.hasLineOfSight(-200, 0, 200, 0, wallMap, terrain), "tras abrir el hueco sí se ve");
ok(!G.hasLineOfSight(-200, -120, 200, -120, wallMap, terrain), "donde no hay hueco sigue sin verse");
/* Demoledor: daño en área destruye varias celdas de golpe. */
const t2 = G.buildTerrain(wallMap);
const destroyed = G.damageTerrainAt(t2, 0, 0, 90, 1);
ok(destroyed >= 4, "la explosión destruye varias celdas (" + destroyed + ")");
/* Crear muros (power-up 🧱) y volver a destruirlos. */
const t3 = G.buildTerrain({ id: "vacio", hardness: 30, rects: [], circles: [] });
const created = G.createWallAt(t3, 100, 100, []);
ok(created === 5, "el disparo-muro levanta una cruz de 5 celdas");
ok(G.solidAt(t3, 100, 100), "el muro creado es sólido");
ok(!G.hasLineOfSight(0, 100, 200, 100, wallMap, t3), "el muro creado bloquea la visión");
const fakeEntity = { alive: true, x: 300, y: 300, r: 18 };
ok(G.createWallAt(t3, 300, 300, [fakeEntity]) === 0, "no se crea muro encima de un monigote");
/* Todas las arenas tienen muchos obstáculos destructibles. */
for (const m of G.MAPS) {
  const t = G.buildTerrain(m);
  ok(t.solidCount > 2200, m.name + " tiene masas continuas abundantes (" + t.solidCount + " celdas)");
}

/* --- Munición regenerativa (sin botón de recarga) --- */
G.S.profile = G.normalizeProfile(null);
G.S.mode = "solo"; G.S.selChar = 0; G.S.selMap = 0;
G.startMatch();
const p = G.S.player;
ok(G.ARENA_R >= 1300, "arena grande (radio " + G.ARENA_R + ")");
ok(G.S.critters.length >= 12, "hay fauna en la arena (" + G.S.critters.length + ")");
ok(G.S.flora.length >= 80, "hay vegetación decorativa");
const spawnD = Math.hypot(p.x - G.S.entities[1].x, p.y - G.S.entities[1].y);
ok(spawnD > 300, "los spawns vecinos no están pegados (" + spawnD.toFixed(0) + " u)");
ok(p.ammo === p.char.mag, "empieza con el cargador lleno");
p.fireCd = 0;
ok(G.shoot(p, 0, 1), "dispara con munición");
ok(p.ammo === p.char.mag - 1, "cada disparo gasta una bala");
/* Mientras sigues disparando no regenera. */
p.sinceShot = 0;
G.updateAmmo(p, p.char.regenDelay * 0.9);
ok(p.ammo === p.char.mag - 1, "sin pausa suficiente no regenera");
G.updateAmmo(p, 0.2);
ok(p.ammo > p.char.mag - 1, "tras la pausa empieza a regenerar");
G.updateAmmo(p, 10);
ok(p.ammo === p.char.mag, "regenera hasta llenar, sin pasarse");
p.ammo = 0.5; p.fireCd = 0; p.reloadT = 0;
ok(!G.shoot(p, 0, 1), "con menos de una bala no se puede disparar");
/* Vaciar a cero: recarga completa, sin balas hasta el final y de golpe. */
p.ammo = 1; p.fireCd = 0;
ok(G.shoot(p, 0, 1) && p.ammo === 0, "dispara la última bala y queda a cero");
ok(p.reloadT > 0 && Math.abs(p.reloadT - G.fullReloadTime(p.char)) < 0.001,
  "al vaciar empieza la recarga completa (" + p.reloadT.toFixed(2) + " s)");
p.fireCd = 0;
ok(!G.shoot(p, 0, 1), "durante la recarga completa no se puede disparar");
G.updateAmmo(p, p.char.regenDelay + 0.4);
ok(p.ammo === 0 && p.reloadT > 0, "a mitad de recarga completa sigue sin balas (no gota a gota)");
G.updateAmmo(p, 10);
ok(p.ammo === p.char.mag && p.reloadT === 0, "al terminar, el cargador vuelve entero de golpe");
/* Con balas restantes: regeneración parcial, sin recarga completa. */
p.ammo = 2; p.sinceShot = 0; p.reloadT = 0;
G.updateAmmo(p, p.char.regenDelay + 0.3);
ok(p.ammo > 2 && p.ammo < p.char.mag && p.reloadT === 0,
  "con balas restantes regenera parcial, sin recarga completa");

/* --- Dispersión y bloom --- */
for (const ch of G.CHARACTERS) {
  ok(G.spreadFor(ch, 0) === ch.spread, ch.name + ": dispersión base");
  ok(G.spreadFor(ch, 1) > ch.spread * 1.8, ch.name + ": el fuego sostenido dispersa más");
  ok(G.spreadFor(ch, 99) <= ch.spread * 2.11, ch.name + ": la dispersión tiene techo");
}
ok(G.charById("caballera").spread < G.charById("vaquero").spread, "la ballesta es más precisa que el revólver");
ok(G.charById("pirata").spread > G.charById("vaquero").spread, "el trabucazo dispersa mucho");

/* --- Toque corto vs mantener --- */
ok(G.classifyTap(120, 4) === "tap", "toque corto y quieto = disparo rápido");
ok(G.classifyTap(259, 18) === "tap", "en el límite sigue siendo toque");
ok(G.classifyTap(261, 4) === "hold", "mantener = apuntar");
ok(G.classifyTap(80, 40) === "hold", "arrastrar = joystick de apuntado");

/* --- Inercia y bonus en línea recta --- */
const runner = G.makeEntity(0, 99, false, "Test", 0, 0);
for (let i = 0; i < 40; i++) G.stepVelocity(runner, 1, 0, 0.05, 1);
const straightSpeed = Math.hypot(runner.vx, runner.vy);
ok(straightSpeed > runner.char.speed * 1.04, "en línea recta hay bonus sutil (" + straightSpeed.toFixed(0) + ")");
ok(straightSpeed < runner.char.speed * 1.1, "el bonus no se descontrola");
const vxBefore = runner.vx;
G.stepVelocity(runner, -1, 0, 0.05, 1);
ok(runner.vx < vxBefore && runner.vx > 0, "cambiar de dirección cuesta: no gira al instante");
const tank = G.makeEntity(1, 98, false, "Tanque", 0, 0);
const ninja = G.makeEntity(2, 97, false, "Ninja", 0, 0);
G.stepVelocity(tank, 1, 0, 0.1, 1);
G.stepVelocity(ninja, 1, 0, 0.1, 1);
ok(Math.abs(ninja.vx) > Math.abs(tank.vx), "el ninja acelera antes que el tanque (masa)");

/* --- Fauna que se asusta y delata --- */
G.S.mode = "solo"; G.S.selMap = 5; G.startMatch();
const bird = G.S.critters.find(c => c.kind === "pajaro");
ok(!!bird, "hay pájaros en el bosque");
bird.x = 0; bird.y = 0; bird.hx = 0; bird.hy = 0; bird.state = "idle"; bird.z = 0;
const intruder = G.S.entities[1];
intruder.x = 60; intruder.y = 0;
for (const e of G.S.entities) if (e !== intruder) { e.x = 1200; e.y = 1200; }
G.updateCritters(0.05);
ok(bird.state === "flee", "el pájaro levanta el vuelo si un monigote pasa cerca");
for (let i = 0; i < 20; i++) G.updateCritters(0.05);
ok(bird.z > 0.5, "el pájaro vuela alto: se ve tras los muros");
const farBird = G.S.critters.find(c => c !== bird && c.kind === "pajaro");
if (farBird) {
  farBird.x = -1000; farBird.y = -1000; farBird.state = "idle";
  G.updateCritters(0.05);
  ok(farBird.state === "idle", "sin nadie cerca, el pájaro ni se inmuta");
}

/* --- Muerte: píxeles hacia la cámara, con límites --- */
G.S.mode = "solo"; G.S.selChar = 0; G.S.selMap = 0; G.startMatch();
const victim = G.S.entities[1];
victim.x = G.S.player.x + 120; victim.y = G.S.player.y;
const fx = G.spawnDeathFx(victim, G.S.player);
ok(fx.kind === "enemy", "muerte de enemigo identificada");
ok(fx.pixels.length > 40 && fx.pixels.length <= 110,
  "la muerte usa los píxeles del sprite (" + fx.pixels.length + ")");
ok(fx.pixels.every(px => px.z === 0), "los píxeles empiezan en el plano del suelo");
G.updateDeathFx(0.4);
const avgZ = fx.pixels.reduce((a, px) => a + px.z, 0) / fx.pixels.length;
ok(avgZ > 0.25, "los píxeles vuelan hacia la cámara (z media " + avgZ.toFixed(2) + ")");
ok(fx.pixels.some(px => px.z > 0.4), "algunos píxeles ya están cerca de la cámara (crecen)");
G.updateDeathFx(2);
ok(G.S.deathFx.length === 0, "la secuencia de muerte termina y se limpia");
const mateFx = G.spawnDeathFx(G.S.player, null);
ok(mateFx.kind === "player" && G.S.focusHold, "tu muerte: secuencia mayor y cámara que la sigue");
G.updateDeathFx(2);
ok(!G.S.focusHold, "tras tu muerte la cámara pasa al compañero/espectador");
for (let i = 0; i < 8; i++) G.spawnDeathFx(G.S.entities[2], null);
ok(G.S.deathFx.length <= G.MAX_DEATH_FX, "máximo de muertes simultáneas respetado");

/* --- Presupuesto de partículas/luces y calidad adaptativa --- */
G.startMatch();
G.S.quality.level = 1;
for (let i = 0; i < 40; i++) G.burst(0, 0, "#fff", 60, 200);
ok(G.S.particles.length <= G.MAX_PARTICLES,
  "partículas con límite (" + G.S.particles.length + " <= " + G.MAX_PARTICLES + ")");
for (let i = 0; i < 60; i++) G.addLight(0, 0, "#ffd23f", 100, 0.2);
ok(G.S.lights.length <= G.MAX_LIGHTS, "luces con límite (" + G.S.lights.length + ")");
G.S.particles = [];
G.addSparks(0, 0, 0, "#ffe8a8", 8);
ok(G.S.particles.length > 0 && G.S.particles.every(pt => pt.kind === "spark"),
  "las chispas de impacto son partículas direccionales");
G.S.quality.level = 1; G.S.quality.emaMs = 16.7; G.S.quality.frames = 0;
for (let i = 0; i < 120; i++) G.noteFrameTime(34);
ok(G.S.quality.level < 1, "si el frame se resiente, la calidad baja sola (" + G.S.quality.level + ")");
ok(G.particleBudget() < G.MAX_PARTICLES, "y el presupuesto de partículas se reduce");
for (let i = 0; i < 240; i++) G.noteFrameTime(8);
ok(G.S.quality.level === 1, "si el frame va sobrado, la calidad se recupera");
G.S.quality.level = 1;

/* --- Curva de XP más exigente y migración --- */
ok(G.levelForXp(0) === 1, "0 XP = nivel 1");
ok(G.levelForXp(149) === 1 && G.levelForXp(150) === 2, "nivel 2 a los 150 XP");
ok(G.levelForXp(800) === 4, "nivel 4 a los 800 XP");
ok(G.levelForXp(4700) === 8, "nivel 8 a los 4700 XP");
let prevXp = -1;
for (const xp of G.XP_LEVELS) { ok(xp > prevXp, "la curva es creciente"); prevXp = xp; }
const migrated = G.normalizeProfile({ xp: 250, wins: 1, matches: 5, kills: 9 });
ok(migrated.xp === 250, "la migración conserva la XP");
ok(G.profileLevel(migrated) === 3, "la migración conserva el nivel v1 (3) pese a la curva nueva");
ok(migrated.winsByMap && typeof migrated.winsByMap === "object", "la migración añade victorias por arena");

/* --- Desbloqueo = nivel + ganar en su arena --- */
const fresh = G.normalizeProfile(null);
ok(G.charUnlocked(G.charById("vaquero"), fresh), "el Vaquero es inicial");
ok(G.charUnlocked(G.charById("robot"), fresh), "Robo-Tanque es inicial");
ok(!G.charUnlocked(G.charById("ninja"), fresh), "el Ninja empieza bloqueado");
const lvlOnly = G.normalizeProfile({ xp: 5000, version: 2, winsByMap: {} });
ok(!G.charUnlocked(G.charById("ninja"), lvlOnly), "solo nivel no basta: falta ganar en su arena");
const winOnly = G.normalizeProfile({ xp: 0, version: 2, winsByMap: { templo: 1 } });
ok(!G.charUnlocked(G.charById("ninja"), winOnly), "solo ganar en su arena no basta: falta nivel");
const both = G.normalizeProfile({ xp: 5000, version: 2, winsByMap: { templo: 1 } });
ok(G.charUnlocked(G.charById("ninja"), both), "nivel + victoria en su arena desbloquea");
ok(!G.charUnlocked(G.charById("pirata"), both), "ganar en otra arena no desbloquea a la Pirata");
ok(G.charLockText(G.charById("ninja"), fresh).includes("Nivel 3"), "el menú dice el nivel que falta");
ok(G.charLockText(G.charById("ninja"), fresh).includes("Templo de Bambú"), "el menú dice la arena que falta");

/* --- Orientaciones (16) --- */
ok(G.orientationIndex(0) === 0, "este = orientación 0");
ok(G.orientationIndex(Math.PI / 2) === 4, "sur = orientación 4");
ok(G.orientationIndex(Math.PI) === 8, "oeste = orientación 8");
ok(G.orientationIndex(-Math.PI / 2) === 12, "norte = orientación 12");
ok(G.orientationIndex(Math.PI / 8) === 1, "sureste suave = orientación 1");
ok(G.orientationIndex(-Math.PI / 16) === 0, "casi este redondea a 0");
const oris = new Set();
for (let i = 0; i < 64; i++) oris.add(G.orientationIndex(i * Math.PI / 32));
ok(oris.size === 16, "hay 16 orientaciones distintas");

/* --- Círculo que se encoge --- */
ok(G.circleRadiusAt(0) === G.ARENA_R, "al principio radio completo");
ok(G.circleRadiusAt(75) < G.ARENA_R * 0.75, "tras la primera fase ya encogió");
ok(G.circleRadiusAt(44) === G.ARENA_R, "antes de los 45 s no se cierra: hay tiempo de explorar");
ok(G.circleRadiusAt(195) < G.ARENA_R * 0.1, "al final queda un círculo mínimo");
let prev = Infinity;
for (let t = 0; t <= 195; t += 5) {
  const r = G.circleRadiusAt(t);
  ok(r <= prev + 0.001, "el radio nunca crece (t=" + t + ")");
  prev = r;
}

/* --- Simulación de partidas completas (todos bots) --- */
G.S.profile = G.normalizeProfile(null);
for (const mode of ["solo", "duos"]) {
  G.S.mode = mode; G.S.selChar = 0; G.S.selMap = mode === "solo" ? 0 : 6;
  G.startMatch();
  ok(G.S.entities.length === (mode === "solo" ? 15 : 16), mode + ": número de monigotes");
  G.S.player.isPlayer = false; // que juegue la IA: duración real de partida
  const solidStart = G.S.terrain.solidCount;
  const teamsAlive = () => new Set(G.S.entities.filter(e => e.alive).map(e => e.team)).size;
  let steps = 0;
  while (teamsAlive() > 1 && steps < 20000) { G.update(0.05); steps++; }
  ok(teamsAlive() <= 1, mode + ": queda un solo equipo");
  ok(G.S.time > 45 && G.S.time < 270, mode + ": duración cercana a 3 min (" + G.S.time.toFixed(0) + " s)");
  console.log("  " + mode + ": " + G.S.time.toFixed(0) + " s, celdas destruidas en partida: " +
    Math.max(0, solidStart - G.S.terrain.solidCount));
}

console.log("OK: " + n + " comprobaciones superadas");
