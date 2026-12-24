"use strict";
/* Tests de lógica pura: node test/logic.test.js */
const assert = require("assert");
const G = require("../game.js");

let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }

/* --- Contenido v1.3: 8 monigotes, 8 arenas, sin invisibilidad --- */
ok(!("invisibilidad" in G.POWERUPS), "la invisibilidad ya no existe como power-up");
ok(Object.keys(G.POWERUPS).length === 8, "8 power-ups (doble y rebote nuevos)");
for (const t of Object.keys(G.POWERUPS)) {
  ok(G.POWERUPS[t].weight > 0, t + " tiene peso de aparición");
}
ok(G.weightedPowerupType(0) === "velocidad", "sorteo ponderado: primer tramo");
ok(G.weightedPowerupType(0.999) === "rebote", "sorteo ponderado: último tramo");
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
  ok(G.emptySustainedDps(ch) < G.burstDps(ch) * 0.8, ch.name + ": DPS vaciando muy por debajo de ráfaga");
  ok(G.emptySustainedDps(ch) < G.sustainedDps(ch) * 1.1, ch.name + ": vaciar a cero no es siempre óptimo (" +
    G.emptySustainedDps(ch).toFixed(1) + " vs parcial " + G.sustainedDps(ch).toFixed(1) + ")");
  ok(G.sustainedDps(ch) < G.burstDps(ch) * 0.75, ch.name + ": DPS sostenido muy por debajo del de ráfaga (" +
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
  ok(t.solidCount > 2600, m.name + " tiene masas continuas abundantes (" + t.solidCount + " celdas)");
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
p.wallSmashCd = 99; // aislar del ataque a muro en este test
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
ok(G.classifyTap(349, 30) === "tap", "en el límite sigue siendo toque");
ok(G.classifyTap(351, 4) === "hold", "mantener = apuntar");
ok(G.classifyTap(80, 31) === "hold", "arrastrar = joystick de apuntado");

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


/* ================= v1.4 ================= */
/* --- Muro con alcance y pared en arco --- */
{
  const t = G.buildTerrain({ id: "vacio", hardness: 30, rects: [], circles: [] });
  const createdArc = G.createWallArc(t, 0, 0, 0, []);
  ok(createdArc >= 12, "la pared en arco levanta muchas celdas (" + createdArc + ")");
  ok(G.solidAt(t, 0, -60) && G.solidAt(t, 0, 60), "la pared cubre perpendicular al disparo");
  ok(!G.hasLineOfSight(-160, 0, 160, 0, null, t), "la pared en arco bloquea la visión");
  ok(G.WALL_BUILD_RANGE === 260, "alcance fijo del disparo-muro: 260 u");
  /* En partida: el proyectil levanta el muro al cumplir el alcance
     aunque no choque con nada. */
  G.S.profile = G.normalizeProfile(null);
  G.S.mode = "solo"; G.S.selChar = 0; G.S.selMap = 0; G.startMatch();
  const pl = G.S.player;
  /* Busca un sitio despejado con 320 u libres hacia el norte. */
  outer: for (let yy = 1000; yy > -400; yy -= 60) {
    for (let xx = -900; xx <= 900; xx += 60) {
      let clear = true;
      for (let d = 0; d <= 320; d += 20) if (G.solidAt(G.S.terrain, xx, yy - d)) { clear = false; break; }
      const nearFeature = [...G.S.features.portals, ...G.S.features.mobility]
        .some(f => Math.hypot(f.x - xx, f.y - yy) < 160);
      if (clear && !nearFeature && Math.hypot(xx, yy) < 1150) { pl.x = xx; pl.y = yy; break outer; }
    }
  }
  pl.buildT = 9; pl.buildCd = 0; pl.ammo = pl.char.mag; pl.fireCd = 0; pl.wallSmashCd = 99;
  for (const e of G.S.entities) if (e !== pl) { e.x = 1200; e.y = -1200; e.human = true; e.connected = true; }
  const solidBefore = G.S.terrain.solidCount;
  ok(G.shoot(pl, -Math.PI / 2, 1), "dispara con power-up de muro");
  ok(pl.buildCd > 0, "levantar muro tiene enfriamiento");
  for (let i = 0; i < 30; i++) G.update(0.05);
  ok(G.S.terrain.solidCount > solidBefore, "el muro se levanta al cumplir el alcance sin chocar");
  const wallBullet = G.S.bullets.find(b => b.build);
  ok(!wallBullet, "el proyectil-muro se consume al levantar la pared");
}

/* --- Niebla de línea de visión --- */
{
  const t = G.buildTerrain(wallMap);
  ok(G.pointVisible(-200, 0, -100, 0, t), "punto sin muro: visible");
  ok(!G.pointVisible(-200, 0, 200, 0, t), "punto tras muro: en niebla");
  ok(!G.pointVisible(-200, 0, -200 + G.FOG_VIEW_DIST + 50, 0, t), "más allá del radio de visión: niebla");
  const poly = G.visibilityPolygon(-200, 0, t, 72);
  ok(poly.length === 72, "polígono de visibilidad con 72 rayos");
  const maxD = Math.max(...poly.map(pt => Math.hypot(pt.x + 200, pt.y)));
  ok(maxD <= G.FOG_VIEW_DIST + 1, "el polígono no pasa del radio de visión");
  const east = poly[0];
  ok(east.x < 60, "el rayo hacia el muro para en el muro (x=" + east.x.toFixed(0) + ")");
}

/* --- Disparo doble y rebote --- */
{
  G.S.mode = "solo"; G.S.selChar = 0; G.S.selMap = 0; G.startMatch();
  const pl = G.S.player;
  pl.x = 0; pl.y = 900; pl.ammo = pl.char.mag; pl.fireCd = 0; pl.doubleT = 9; pl.wallSmashCd = 99;
  G.S.bullets = [];
  G.shoot(pl, 0, 1);
  ok(G.S.bullets.length === 2, "disparo doble: dos proyectiles, mismo cargador");
  ok(G.S.bullets.every(b => b.dmg < pl.char.dmg), "cada proyectil doble pega algo menos");
  ok(pl.ammo === pl.char.mag - 1, "el doble gasta una sola bala del cargador");
  pl.doubleT = 0; pl.bounceT = 9; pl.fireCd = 0; pl.ammo = pl.char.mag;
  G.S.bullets = [];
  G.shoot(pl, 0, 1);
  ok(G.S.bullets.length === 1 && G.S.bullets[0].bounces === 1, "rebote: el proyectil lleva un rebote");
  /* Rebote real contra un muro en partida. */
  const b = G.S.bullets[0];
  /* Coloca un muro justo delante y deja que la física lo refleje. */
  G.createWallArc(G.S.terrain, pl.x + 120, pl.y, 0, []);
  const vxBefore = b.vx;
  for (let i = 0; i < 12 && G.S.bullets.includes(b); i++) G.update(0.03);
  ok(!G.S.bullets.includes(b) || b.vx * vxBefore < 0 || b.bounces === 0,
    "el proyectil rebota o se consume contra el muro");
}

/* --- Teletransportes y movilidad fija --- */
for (const m of G.MAPS) {
  const f = G.arenaFeatures(m);
  ok(f.portals.length === 2, m.name + ": un par de teletransportes");
  ok(Math.hypot(f.portals[0].x, f.portals[0].y) < G.ARENA_R, m.name + ": portal dentro de la arena");
  ok(Math.hypot(f.portals[0].x - f.portals[1].x, f.portals[0].y - f.portals[1].y) > 900,
    m.name + ": portales lejos entre sí");
  ok(f.mobility.length === 2, m.name + ": dos elementos de movilidad");
  const f2 = G.arenaFeatures(m);
  ok(f.portals[0].x === f2.portals[0].x && f.mobility[0].x === f2.mobility[0].x,
    m.name + ": elementos siempre en el mismo sitio (deterministas)");
}
{
  G.S.mode = "solo"; G.S.selMap = 0; G.startMatch();
  const pl = G.S.player;
  const portal = G.S.features.portals[0];
  const other = G.S.features.portals[1];
  ok(!G.solidAt(G.S.terrain, portal.x, portal.y), "el portal nace en sitio libre");
  pl.x = portal.x; pl.y = portal.y; pl.portalCd = 0;
  ok(G.checkFeatures(pl), "pisar el portal teletransporta");
  ok(Math.hypot(pl.x - other.x, pl.y - other.y) < 80, "aparece en el portal gemelo");
  ok(pl.portalCd === G.PORTAL_CD, "teletransporte con enfriamiento");
  const xAfter = pl.x, yAfter = pl.y;
  G.checkFeatures(pl);
  ok(pl.x === xAfter && pl.y === yAfter, "sin bucle: el enfriamiento impide re-teletransportarse");
  /* Salto / tirolina / tubo según arena. */
  for (const [mapIdx, kind] of [[5, "salto"], [0, "tirolina"], [1, "tubo"]]) {
    G.S.selMap = mapIdx; G.startMatch();
    const e = G.S.player;
    const mob = G.S.features.mobility[0];
    ok(mob.kind === kind, G.MAPS[mapIdx].name + ": movilidad " + kind);
    e.x = mob.x; e.y = mob.y; e.mobilityCd = 0; e.portalCd = 99;
    ok(G.checkFeatures(e) && e.transit && e.transit.kind === kind, kind + ": empieza el tránsito");
    if (kind === "tubo") ok(e.hidden, "en el tubo va oculto");
    let guard = 0;
    while (e.transit && guard++ < 200) G.updateTransit(e, 0.05);
    ok(!e.transit && !e.hidden, kind + ": el tránsito termina y reaparece");
    ok(Math.hypot(e.x - mob.x2, e.y - mob.y2) < 90 || Math.hypot(e.x - mob.x, e.y - mob.y) < 90,
      kind + ": llega al otro extremo");
  }
}

/* --- Dash --- */
{
  G.S.mode = "solo"; G.S.selMap = 0; G.startMatch();
  const pl = G.S.player;
  pl.x = 0; pl.y = 900; pl.dashCd = 0;
  ok(G.tryDash(pl, 1, 0), "dash disponible");
  ok(pl.dashCd === G.DASH_CD && pl.dashT > 0, "dash con enfriamiento visible");
  ok(!G.tryDash(pl, 1, 0), "sin dash hasta que pase el enfriamiento");
  const x0 = pl.x;
  for (let i = 0; i < 4; i++) G.update(0.05);
  ok(pl.x > x0 + 60, "el dash desplaza rápido (" + (pl.x - x0).toFixed(0) + " u)");
  /* Dash contra muro: no lo atraviesa. */
  G.createWallArc(G.S.terrain, pl.x + 70, pl.y, 0, []);
  pl.dashCd = 0; pl.dashT = 0;
  G.tryDash(pl, 1, 0);
  for (let i = 0; i < 6; i++) G.update(0.05);
  ok(!G.solidAt(G.S.terrain, pl.x, pl.y), "tras el dash no queda dentro del muro");
}

/* --- Caja de suministros --- */
{
  G.S.mode = "solo"; G.S.selMap = 0; G.startMatch();
  ok(G.S.crate.state === "waiting", "la caja espera a mitad de partida");
  G.S.time = G.CRATE_TIME + 0.1;
  G.updateCrate(0.05);
  ok(G.S.crate.state === "falling", "la caja cae a mitad de partida");
  ok(Math.hypot(G.S.crate.x, G.S.crate.y) < G.S.circleR, "cae dentro del círculo");
  for (let i = 0; i < 90 && G.S.crate.state === "falling"; i++) G.updateCrate(0.05);
  ok(G.S.crate.state === "landed", "la caja aterriza");
  const pl = G.S.player;
  pl.hp = 30; pl.x = G.S.crate.x; pl.y = G.S.crate.y;
  G.updateCrate(0.05);
  ok(G.S.crate.state === "opened", "tocarla la abre");
  ok(pl.hp >= 90, "la caja cura (" + pl.hp + ")");
  ok(pl.doubleT > 0 || pl.demoT > 0 || pl.shieldT > 0 || pl.bounceT > 0,
    "la caja da un power-up fuerte");
}

/* --- Personalidades y dificultad --- */
ok(Object.keys(G.PERSONALITIES).length === 4, "4 personalidades de bot");
ok(G.DIFFICULTIES.facil.aimErr > G.DIFFICULTIES.normal.aimErr &&
   G.DIFFICULTIES.normal.aimErr > G.DIFFICULTIES.dificil.aimErr,
   "la dificultad ajusta la puntería");
ok(G.DIFFICULTIES.dificil.rate > G.DIFFICULTIES.facil.rate, "la dificultad ajusta la cadencia");
{
  G.S.mode = "solo"; G.S.selMap = 0; G.startMatch();
  const bots = G.S.entities.filter(e => !e.isPlayer);
  ok(bots.every(b => G.PERSONALITIES[b.personality]), "cada bot tiene personalidad");
  ok(new Set(bots.map(b => b.personality)).size >= 2, "hay variedad de personalidades en partida");
}

/* --- Estadísticas, ajustes y cosméticos (migración) --- */
{
  const old = G.normalizeProfile({ xp: 900, version: 2, wins: 3, matches: 20, kills: 55,
    winsByMap: { desierto: 2 } });
  ok(old.version === 3, "perfil migrado a v3");
  ok(old.stats.wins === 3 && old.stats.matches === 20 && old.stats.kills === 55,
    "las estadísticas heredan los contadores antiguos");
  ok(old.settings.difficulty === "normal" && old.settings.sound === true &&
     old.settings.vibrate === true, "ajustes por defecto");
  const bad = G.normalizeProfile({ settings: { difficulty: "imposible", cosmetic: "nada" } });
  ok(bad.settings.difficulty === "normal" && bad.settings.cosmetic === "clasico",
    "ajustes inválidos se sanean");
  ok(G.cosmeticUnlocked(G.cosmeticById("clasico"), G.normalizeProfile(null)),
    "cosmético clásico desde el principio");
  ok(!G.cosmeticUnlocked(G.cosmeticById("oro"), G.normalizeProfile(null)),
    "el oro pide nivel alto");
  ok(G.cosmeticUnlocked(G.cosmeticById("oro"),
    G.normalizeProfile({ xp: 99999, version: 2 })), "con nivel, el oro se desbloquea");
  const fav = G.normalizeProfile({ stats: { charPlays: { ninja: 7, vaquero: 3 } } });
  ok(G.favoriteCharId(fav) === "ninja", "personaje favorito por partidas jugadas");
}

/* --- Sonido sin AudioContext no rompe (Node) --- */
ok(G.Sound.available() === false, "en Node no hay WebAudio");
ok(G.Sound.ensure() === false, "ensure() sin audio devuelve false sin romper");
G.Sound.sfx("shoot", 0, "vaquero");
G.Sound.updateMusic(true);
ok(true, "sfx y música sin contexto no lanzan errores");
G.vibrate(10);
ok(true, "vibrar sin navigator no rompe");

/* --- Más coberturas que en v1.3 --- */
for (const m of G.MAPS) {
  const t = G.buildTerrain(m);
  ok(t.solidCount > 3000, m.name + ": racimos de cobertura abundantes (" + t.solidCount + ")");
}

/* --- Simulación de partidas completas (todos bots) --- */
G.S.profile = G.normalizeProfile(null);
for (const mode of ["solo", "duos"]) {
  G.S.mode = mode; G.S.selChar = 0; G.S.selMap = mode === "solo" ? 0 : 6;
  G.startMatch();
  ok(G.S.entities.length === (mode === "solo" ? 15 : 16), mode + ": número de monigotes");
  G.S.player.isPlayer = false; G.S.player.human = false; // que juegue la IA
  const solidStart = G.S.terrain.solidCount;
  const teamsAlive = () => new Set(G.S.entities.filter(e => e.alive).map(e => e.team)).size;
  let steps = 0;
  while (teamsAlive() > 1 && steps < 20000) { G.update(0.05); steps++; }
  ok(teamsAlive() <= 1, mode + ": queda un solo equipo");
  ok(G.S.time > 45 && G.S.time < 270, mode + ": duración cercana a 3 min (" + G.S.time.toFixed(0) + " s)");
  console.log("  " + mode + ": " + G.S.time.toFixed(0) + " s, celdas destruidas en partida: " +
    Math.max(0, solidStart - G.S.terrain.solidCount));
}


/* --- v1.5: ataque especial pegado a muro --- */
{
  const Sim = require("../sim.js");
  const sim = Sim.createSim({ fx: false });
  sim.startMatch({ mode: "solo", mapIdx: 0, charIdx: 0,
    players: [{ id: "yo", name: "Yo", charIdx: 0 }] });
  const me = sim.entityById("yo");
  /* Muro artificial justo delante (este), jugador pegado. */
  Sim.createWallArc(sim.S.terrain, me.x + 34, me.y, 0, []);
  const solidBefore = sim.S.terrain.solidCount;
  const ammoBefore = me.ammo;
  me.fireCd = 0; me.wallSmashCd = 0;
  ok(sim.shoot(me, 0, 1), "disparar pegado al muro activa el ataque especial");
  ok(sim.S.bullets.length === 0, "el ataque especial no crea proyectil");
  ok(me.ammo === ammoBefore - Sim.WALL_SMASH_AMMO, "cuesta 2 balas");
  ok(me.wallSmashCd > 0, "tiene enfriamiento");
  ok(sim.S.terrain.solidCount < solidBefore, "destruye más muro que un disparo (área 3x3)");
  const evs = sim.drainEvents();
  ok(evs.some(e => e.t === "wallSmash"), "emite evento wallSmash para efectos/sonido");
  ok(evs.some(e => e.t === "sfx" && e.name === "wallSmash"), "sonido propio del ataque a muro");
  /* Lejos del muro: disparo normal. */
  me.x = 0; me.y = 1150; me.fireCd = 0; me.wallSmashCd = 0; me.ammo = me.char.mag;
  Sim.clearDisc(sim.S.terrain, me.x, me.y, 220);
  ok(sim.shoot(me, 0, 1) && sim.S.bullets.length > 0, "lejos del muro dispara normal");
  /* Pegado pero apuntando a otro lado: disparo normal. */
  Sim.createWallArc(sim.S.terrain, me.x + 34, me.y, 0, []);
  me.fireCd = 0; me.wallSmashCd = 0; me.ammo = me.char.mag; sim.S.bullets = [];
  ok(sim.shoot(me, Math.PI, 1) && sim.S.bullets.length > 0,
    "pegado pero apuntando al lado contrario: disparo normal");
  ok(Sim.WALL_SMASH_RANGE <= 60 && Sim.WALL_SMASH_CD > 0, "solo pegado/casi pegado, con enfriamiento");
}
/* --- v1.5: sonidos por arma --- */
{
  ok(G.WEAPON_SOUND_IDS.length === 8, "8 timbres de arma definidos");
  ok(new Set(G.WEAPON_SOUND_IDS).size === 8, "timbres distintos por personaje");
  for (const c of G.CHARACTERS) ok(G.WEAPON_SOUND_IDS.includes(c.id), c.name + " tiene sonido propio");
  G.Sound.sfx("shoot", 0, "pirata"); G.Sound.sfx("wallSmash", 0, "vaquero");
  ok(true, "sfx por arma y wallSmash sin AudioContext no rompen");
}
/* --- v1.5: bots de cualquier personaje + sim compartida --- */
{
  const Sim = require("../sim.js");
  const seen = new Set();
  for (let r = 0; r < 12; r++) {
    const sim = Sim.createSim({ fx: false });
    sim.startMatch({ mode: "solo", mapIdx: r % 8, charIdx: 0 });
    for (const e of sim.S.entities) if (!e.human) seen.add(e.charIdx);
  }
  ok(seen.size === 8, "los bots salen de los 8 personajes, desbloqueados o no (" + seen.size + ")");
  /* Dos instancias aisladas (salas distintas en el mismo Worker). */
  const a = Sim.createSim({ fx: false }), b = Sim.createSim({ fx: false });
  a.startMatch({ mode: "solo", mapIdx: 0, players: [{ id: "a1", name: "A", charIdx: 1 }] });
  b.startMatch({ mode: "duos", mapIdx: 3, players: [{ id: "b1", name: "B", charIdx: 2 }] });
  a.setInput("a1", { mx: 1, my: 0, aim: 0, firing: true });
  for (let i = 0; i < 90; i++) { a.update(1 / 30); b.update(1 / 30); }
  ok(a.S.map.id !== b.S.map.id && a.S.entities.length === 15 && b.S.entities.length === 16,
    "instancias de simulación aisladas por sala");
  const snap = a.snapshot();
  ok(snap.entities.length === 15 && Array.isArray(snap.terrainChanges) &&
     Array.isArray(snap.events), "snapshot serializable con deltas y eventos");
  ok(JSON.stringify(snap).length < 60000, "snapshot ligero (" + JSON.stringify(snap).length + " bytes)");
  /* Inputs tramposos saneados. */
  a.setInput("a1", { mx: 99, my: -99, aim: NaN, firing: "sí", quick: 1, dash: 1 });
  const inp = a.entityById("a1").input;
  ok(inp.mx === 1 && inp.my === -1 && inp.aim === null, "inputs fuera de rango saneados");
  /* Desconexión -> bot; reconexión -> humano. */
  a.setHuman("a1", false, false);
  ok(!a.entityById("a1").human, "desconectado pasa a bot");
  a.setHuman("a1", true, true);
  ok(a.entityById("a1").human && a.entityById("a1").connected, "reconectado recupera su monigote");
  /* Indicador de apuntado: para en el muro. */
  const t = Sim.buildTerrain(wallMap);
  const end = Sim.aimLineEnd(-200, 0, 0, t, 300);
  ok(end.hitWall && end.dist < 300, "la línea de apuntado para en el primer muro");
  const end2 = Sim.aimLineEnd(-200, 400, 0, t, 300);
  ok(!end2.hitWall && end2.dist === 300, "sin muro, la línea llega al alcance útil");
  ok(G.aimLineColors(G.MAPS[0]).core !== G.aimLineColors(G.MAPS[5]).core,
    "color de la línea adaptativo según escenario");
}

console.log("OK: " + n + " comprobaciones superadas");
