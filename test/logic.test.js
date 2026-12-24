"use strict";
/* Tests de lógica pura: node test/logic.test.js */
const assert = require("assert");
const G = require("../game.js");

let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }

/* Línea de visión: muros rectangulares y circulares bloquean. */
const map = G.MAPS[0];
ok(G.hasLineOfSight(-800, -800, -700, -800, map), "sin muro entre medias se ve");
ok(!G.hasLineOfSight(-500, -68, 500, -68, map), "muro horizontal bloquea la visión");
ok(!G.hasLineOfSight(-200, 0, 200, 0, map), "roca central bloquea la visión");
ok(G.hasLineOfSight(-100, 180, 100, 180, map), "por el hueco sí se ve");

/* Segmento-círculo y segmento-rectángulo. */
ok(G.segmentIntersectsCircle(0, 0, 100, 0, 50, 10, 20), "segmento roza el círculo");
ok(!G.segmentIntersectsCircle(0, 0, 100, 0, 50, 60, 20), "segmento lejos del círculo");
ok(G.segmentIntersectsRect(0, 0, 100, 100, { x: 40, y: 40, w: 20, h: 20 }), "segmento cruza el rect");
ok(!G.segmentIntersectsRect(0, 0, 100, 0, { x: 40, y: 40, w: 20, h: 20 }), "segmento no cruza el rect");

/* Círculo que se encoge por fases. */
ok(G.circleRadiusAt(0) === G.ARENA_R, "al principio radio completo");
ok(G.circleRadiusAt(60) < G.ARENA_R * 0.7, "tras la primera fase ya encogió");
ok(G.circleRadiusAt(180) < G.ARENA_R * 0.1, "al final queda un círculo mínimo");
let prev = Infinity;
for (let t = 0; t <= 180; t += 5) {
  const r = G.circleRadiusAt(t);
  ok(r <= prev + 0.001, "el radio nunca crece (t=" + t + ")");
  prev = r;
}

/* Progresión y desbloqueos. */
ok(G.levelForXp(0) === 1, "0 XP = nivel 1");
ok(G.levelForXp(100) === 2, "100 XP = nivel 2 (desbloquea Ninja y Bosque)");
ok(G.levelForXp(250) === 3, "250 XP = nivel 3 (desbloquea Astronauta)");
ok(G.CHARACTERS.length === 4 && G.MAPS.length === 3, "4 personajes y 3 mapas");

/* Simulación de partidas completas sin navegador (el jugador no se mueve:
   los bots deben pelear entre sí, el círculo debe cerrar y la partida acabar). */
G.S.profile = { xp: 0, wins: 0, matches: 0, kills: 0 };
for (const mode of ["solo", "duos"]) {
  G.S.mode = mode; G.S.selChar = 0; G.S.selMap = 0;
  G.startMatch();
  ok(G.S.entities.length === (mode === "solo" ? 15 : 16), mode + ": número de monigotes");
  let steps = 0;
  while (G.S.screen === "playing" && steps < 20000) { G.update(0.05); steps++; }
  ok(G.S.screen === "end", mode + ": la partida termina sola");
  ok(G.S.time < 240, mode + ": termina en tiempo razonable (" + G.S.time.toFixed(0) + " s)");
  ok(G.S.lastResult && G.S.lastResult.xpGain > 0, mode + ": reparte XP");
}

console.log("OK: " + n + " comprobaciones superadas");
