"use strict";
/* Tests de lógica pura: node test/logic.test.js */
const assert = require("assert");
const G = require("../game.js");

let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }

/* --- Contenido v1.1: 8 monigotes, 8 arenas asociadas --- */
ok(G.CHARACTERS.length === 8, "8 personajes");
ok(G.MAPS.length === 8, "8 escenarios");
for (const ch of G.CHARACTERS) {
  ok(G.mapById(ch.arena), ch.name + " tiene arena asociada");
  ok(G.mapById(ch.arena).charId === ch.id, "la arena de " + ch.name + " lo señala a él");
  ok(ch.mag >= 3 && ch.reload > 0, ch.name + " tiene cargador y recarga");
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
ok(!G.damageCell(terrain, 60, 60, 16), "un impacto de revólver no destruye la celda");
ok(G.solidAt(terrain, 0, 0), "la celda sigue en pie, agrietada");
ok(G.damageCell(terrain, 60, 60, 16), "el segundo impacto la destruye");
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
  ok(t.solidCount > 850, m.name + " tiene cobertura abundante (" + t.solidCount + " celdas)");
}

/* --- Recarga y cargador --- */
G.S.profile = G.normalizeProfile(null);
G.S.mode = "solo"; G.S.selChar = 0; G.S.selMap = 0;
G.startMatch();
const p = G.S.player;
ok(p.ammo === p.char.mag, "empieza con el cargador lleno");
p.fireCd = 0;
ok(G.shoot(p, 0, 1), "dispara con munición");
ok(p.ammo === p.char.mag - 1, "cada disparo gasta una bala del cargador");
p.ammo = 1; p.fireCd = 0;
ok(G.shoot(p, 0, 1), "dispara la última bala");
ok(p.ammo === 0 && p.reloading > 0, "al vaciar recarga automáticamente");
p.fireCd = 0;
ok(!G.shoot(p, 0, 1), "recargando no se puede disparar");
G.updateReload(p, p.char.reload + 0.1);
ok(p.reloading === 0 && p.ammo === p.char.mag, "al terminar la recarga el cargador está lleno");
p.ammo = 3;
ok(G.startReload(p), "recarga manual con munición parcial");
G.updateReload(p, p.char.reload + 0.1);
ok(p.ammo === p.char.mag, "la recarga manual también llena el cargador");
ok(!G.startReload(p), "con el cargador lleno no recarga");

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
ok(G.circleRadiusAt(60) < G.ARENA_R * 0.7, "tras la primera fase ya encogió");
ok(G.circleRadiusAt(180) < G.ARENA_R * 0.1, "al final queda un círculo mínimo");
let prev = Infinity;
for (let t = 0; t <= 180; t += 5) {
  const r = G.circleRadiusAt(t);
  ok(r <= prev + 0.001, "el radio nunca crece (t=" + t + ")");
  prev = r;
}

/* --- Simulación de partidas completas (bots, recarga, destrucción) --- */
G.S.profile = G.normalizeProfile(null);
for (const mode of ["solo", "duos"]) {
  G.S.mode = mode; G.S.selChar = 0; G.S.selMap = mode === "solo" ? 0 : 6;
  G.startMatch();
  ok(G.S.entities.length === (mode === "solo" ? 15 : 16), mode + ": número de monigotes");
  const solidStart = G.S.terrain.solidCount;
  let steps = 0;
  while (G.S.screen === "playing" && steps < 20000) { G.update(0.05); steps++; }
  ok(G.S.screen === "end", mode + ": la partida termina sola");
  ok(G.S.time < 240, mode + ": termina en tiempo razonable (" + G.S.time.toFixed(0) + " s)");
  ok(G.S.lastResult && G.S.lastResult.xpGain > 0, mode + ": reparte XP");
  console.log("  " + mode + ": " + G.S.time.toFixed(0) + " s, celdas destruidas en partida: " +
    Math.max(0, solidStart - G.S.terrain.solidCount));
}

console.log("OK: " + n + " comprobaciones superadas");
