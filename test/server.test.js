"use strict";
/* Tests del servidor multijugador: node test/server.test.js
   Sin Cloudflare real: lógica de sala con WebSockets falsos y sim
   inyectable, rutas del Worker con un namespace falso y la clase
   Durable Object con un ctx falso (storage + hibernación simulada).
   Si ../sim.js existe se usa también en un test de integración;
   si no, se monta un espejo en /tmp con un stub de sim.js. */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");

let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }
function eq(a, b, msg) { assert.strictEqual(a, b, msg); n++; }

/* ---------- Stub de sim.js (inyectable en RoomLogic) ---------- */
function makeStubSim() {
  const sim = {
    config: null, inputs: [], setHumanCalls: [], time: 0,
    entities: [], events: [{ t: "sfx", name: "start" }],
    terrainChanges: [[5, 40, "roca"]], ended: false, winnerTeam: null,
    startMatch(config) {
      sim.config = config;
      const total = config.mode === "duos" ? 16 : 15;
      let botId = 1;
      for (let i = 0; i < total; i++) {
        const human = config.players[i] || null;
        sim.entities.push({
          id: human ? human.id : botId++,
          name: human ? human.name : "Bot" + i,
          charIdx: human ? human.charIdx : 0,
          team: human ? human.team : (config.mode === "duos" ? Math.floor(i / 2) : i),
          human: !!human, connected: true, alive: true,
          x: 0, y: 0, hp: 100, ammo: 6, angle: 0, kills: 0,
          input: { mx: 0, my: 0, aim: null, firing: false, quick: false, dash: false },
        });
      }
    },
    setInput(id, input) {
      sim.inputs.push({ id, input });
      const e = sim.entities.find((en) => en.id === id);
      if (e) e.input = input;
      return !!e;
    },
    addPlayer(p) {
      const e = { id: p.id, name: p.name, charIdx: p.charIdx, team: p.team, human: true, connected: true, alive: true, x: 0, y: 0, hp: 100, ammo: 6, angle: 0, kills: 0, input: { mx: 0, my: 0, aim: null, firing: false, quick: false, dash: false } };
      sim.entities.push(e); return e;
    },
    setHuman(id, human, connected) {
      sim.setHumanCalls.push([id, human, connected]);
      const e = sim.entities.find((en) => en.id === id);
      if (e) { e.human = !!human; e.connected = !!connected; }
      return !!e;
    },
    update(dt) {
      sim.time += dt;
      for (const e of sim.entities) {
        if (e.human && e.connected) { e.x += e.input.mx * dt * 100; e.y += e.input.my * dt * 100; }
      }
    },
    /* snapshot sin drain*: devuelve los arrays internos tal cual,
       para comprobar que la sala no repite eventos/terreno. */
    snapshot() {
      return {
        time: sim.time, circleR: 900,
        mapIdx: sim.config.mapIdx, mode: sim.config.mode,
        entities: sim.entities.map((e) => ({ ...e })),
        bullets: [], powerups: [], crate: null,
        terrainChanges: sim.terrainChanges, events: sim.events,
        ended: sim.ended, winnerTeam: sim.winnerTeam, results: null,
      };
    },
    forceEnd(winnerTeam) { sim.ended = true; sim.winnerTeam = winnerTeam; },
  };
  return sim;
}

/* Stub UMD para el espejo en /tmp cuando aún no hay sim.js real. */
const STUB_SIM_SOURCE = `
"use strict";
const CHARACTERS = Array.from({length: 8}, (_, i) => ({id: "c" + i}));
const MAPS = Array.from({length: 8}, (_, i) => ({id: "m" + i}));
function createSim() {
  const S = {entities: [], time: 0, ended: false, winnerTeam: null, mode: "solo", selMap: 0};
  let events = [], terrain = [];
  return {
    S,
    startMatch(config) {
      S.mode = config.mode; S.selMap = config.mapIdx; S.time = 0; S.ended = false;
      const total = config.mode === "duos" ? 16 : 15;
      let botId = 1; S.entities = [];
      for (let i = 0; i < total; i++) {
        const h = config.players[i] || null;
        S.entities.push({id: h ? h.id : botId++, name: h ? h.name : "Bot",
          charIdx: h ? h.charIdx : 0,
          team: h ? h.team : (config.mode === "duos" ? Math.floor(i / 2) : i),
          human: !!h, connected: true, alive: true, x: 0, y: 0, hp: 100,
          ammo: 6, angle: 0, kills: 0});
      }
    },
    setInput() { return true; },
    setHuman(id, human, connected) {
      const e = S.entities.find((en) => en.id === id);
      if (e) { e.human = !!human; e.connected = !!connected; }
      return !!e;
    },
    update(dt) { S.time += dt; },
    snapshot() {
      const ev = events; events = [];
      const tc = terrain; terrain = [];
      return {time: S.time, circleR: 900, mapIdx: S.selMap, mode: S.mode,
        entities: S.entities.map((e) => ({...e})), bullets: [], powerups: [],
        crate: null, terrainChanges: tc, events: ev,
        ended: S.ended, winnerTeam: S.winnerTeam, results: null};
    },
    drainEvents() { const ev = events; events = []; return ev; },
    drainTerrainChanges() { const tc = terrain; terrain = []; return tc; },
  };
}
module.exports = {CHARACTERS, MAPS, createSim};
`;

/* ---------- WebSocket falso ---------- */
class FakeSocket {
  constructor() { this.sent = []; this.closed = false; this.closeCode = null; this.attachment = null; }
  send(text) { this.sent.push(JSON.parse(text)); }
  close(code) { this.closed = true; this.closeCode = code; }
  serializeAttachment(v) { this.attachment = v; }
  deserializeAttachment() { return this.attachment; }
  last(t) { return [...this.sent].reverse().find((m) => m.t === t) || null; }
  all(t) { return this.sent.filter((m) => m.t === t); }
}

async function main() {
  const root = path.join(__dirname, "..");
  const simExists = fs.existsSync(path.join(root, "sim.js"));
  let serverDir = path.join(root, "server");
  let mirror = null;
  if (!simExists) {
    mirror = fs.mkdtempSync(path.join(os.tmpdir(), "monigotes-server-test-"));
    fs.mkdirSync(path.join(mirror, "server"));
    for (const f of ["room.js", "worker.js"]) {
      fs.copyFileSync(path.join(serverDir, f), path.join(mirror, "server", f));
    }
    fs.writeFileSync(path.join(mirror, "sim.js"), STUB_SIM_SOURCE);
    serverDir = path.join(mirror, "server");
    console.log("  (sin sim.js real: espejo con stub en " + mirror + ")");
  } else {
    console.log("  (usando sim.js real en el test de integración)");
  }
  const roomMod = await import(pathToFileURL(path.join(serverDir, "room.js")).href);
  const workerMod = await import(pathToFileURL(path.join(serverDir, "worker.js")).href);
  const { RoomLogic } = roomMod;

  function makeRoom() {
    const clock = { t: 1000000 };
    const sims = [];
    const logic = new RoomLogic({
      autoTick: false,
      now: () => clock.t,
      simFactory: () => { const s = makeStubSim(); sims.push(s); return s; },
    });
    return { logic, clock, sims };
  }
  function join(logic, name, extra = {}) {
    const socket = new FakeSocket();
    const conn = logic.attach(socket);
    logic.handleMessage(conn, JSON.stringify({ t: "join", name, charIdx: 0, ...extra }));
    if (socket.last("welcome")) logic.handleMessage(conn, JSON.stringify({ t: "ready", ready: true }));
    return { socket, conn, welcome: socket.last("welcome") };
  }
  const send = (logic, conn, msg) => logic.handleMessage(conn, JSON.stringify(msg));

  /* --- Códigos de sala y saneamiento --- */
  eq(roomMod.normalizeRoomCode("moni-ab3d"), "MONI-AB3D", "código en minúsculas");
  eq(roomMod.normalizeRoomCode("AB3D"), "MONI-AB3D", "código sin prefijo");
  eq(roomMod.normalizeRoomCode("MONI-IO01"), null, "caracteres ambiguos rechazados");
  eq(roomMod.normalizeRoomCode("MONI-AB3"), null, "código corto rechazado");
  eq(roomMod.normalizeRoomCode(1234), null, "código no textual rechazado");
  const seq = [0, 0.5, 0.99, 0.25];
  const code = roomMod.generateRoomCode(() => seq.shift());
  ok(/^MONI-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/.test(code), "código generado válido: " + code);
  for (let i = 0; i < 200; i++) {
    ok(roomMod.isValidRoomCode(roomMod.generateRoomCode()), "código aleatorio válido");
  }
  const cheat = roomMod.sanitizeInput({ mx: 99, my: 99, aim: NaN, firing: "yes", quick: 1, dash: true });
  ok(Math.hypot(cheat.mx, cheat.my) <= 1.0001, "input tramposo: magnitud <= 1");
  eq(cheat.aim, null, "aim NaN -> null");
  eq(cheat.firing, false, "firing no booleano -> false");
  eq(cheat.quick, false, "quick no booleano -> false");
  eq(cheat.dash, true, "dash booleano se respeta");
  ok(Math.abs(roomMod.sanitizeInput({ aim: 100 }).aim) <= Math.PI, "aim envuelto a [-PI,PI]");
  eq(roomMod.sanitizeName("  Ana\u0007  "), "Ana", "nombre saneado");
  eq(roomMod.sanitizeName(""), "Monigote", "nombre vacío -> Monigote");
  eq(roomMod.sanitizeCharIdx(999), roomMod.CHAR_COUNT - 1, "charIdx limitado");
  eq(roomMod.sanitizeMapIdx(-5), 0, "mapIdx limitado");
  eq(roomMod.sanitizeMode("equipos"), "solo", "modo desconocido -> solo");
  eq(roomMod.sanitizeDifficulty("imposible"), "normal", "dificultad desconocida -> normal");
  ok(roomMod.CHAR_COUNT >= 1 && roomMod.MAP_COUNT >= 1, "constantes de sim leídas");

  /* --- Crear/unirse, anfitrión, configuración --- */
  {
    const { logic, clock } = makeRoom();
    const ana = join(logic, "Ana", { charIdx: 2 });
    ok(ana.welcome && ana.welcome.host === true, "la primera es anfitriona");
    ok(ana.welcome.token && ana.welcome.id >= 1001, "welcome con id y token");
    eq(ana.welcome.lobby.players.length, 1, "lobby en el welcome");
    const ben = join(logic, "Ben");
    eq(ben.welcome.host, false, "el segundo no es anfitrión");
    eq(ana.socket.last("lobby").players.length, 2, "lobby difundido al unirse Ben");

    send(logic, ben.conn, { t: "config", mode: "duos" });
    ok(ben.socket.last("error"), "config de no anfitrión rechazada");
    eq(logic.config.mode, "solo", "config intacta tras intento de Ben");
    send(logic, ben.conn, { t: "start" });
    ok(ben.socket.last("error").msg.includes("anfitrión"), "start de no anfitrión rechazado");

    clock.t += 1100;
    send(logic, ana.conn, { t: "config", mode: "duos", mapIdx: 999, difficulty: "dificil" });
    eq(logic.config.mode, "duos", "anfitriona cambia a dúos");
    eq(logic.config.mapIdx, roomMod.MAP_COUNT - 1, "mapIdx saneado en config");
    eq(ben.socket.last("lobby").config.difficulty, "dificil", "lobby con nueva config");
    send(logic, ben.conn, { t: "char", charIdx: 5 });
    eq(ana.socket.last("lobby").players.find((p) => p.id === ben.welcome.id).charIdx,
      Math.min(5, roomMod.CHAR_COUNT - 1), "cambio de monigote difundido");
    send(logic, ben.conn, { t: "ping", ts: 42 });
    eq(ben.socket.last("pong").ts, 42, "ping -> pong con ts");
    logic.handleMessage(ben.conn, "{json roto");
    ok(ben.socket.last("error"), "JSON roto -> error sin caer");
    send(logic, ben.conn, { t: "teletransporte" });
    ok(ben.socket.last("error").msg.includes("desconocido"), "tipo desconocido -> error");
    logic.handleMessage(ben.conn, "x".repeat(9000));
    ok(ben.socket.last("error").msg.includes("grande"), "mensaje enorme rechazado");
  }

  /* --- Empezar, inputs a la sim, snapshots --- */
  {
    const { logic, clock, sims } = makeRoom();
    const ana = join(logic, "Ana");
    const ben = join(logic, "Ben");
    const cid = join(logic, "Cid");
    send(logic, ana.conn, { t: "config", mode: "duos", mapIdx: 1, difficulty: "facil" });
    clock.t += 1100;
    send(logic, ana.conn, { t: "start" });
    eq(logic.state, "playing", "partida en marcha");
    const sim = sims[0];
    eq(sim.config.fillBots, true, "sim con fillBots");
    eq(sim.config.fx, false, "sim sin fx en servidor");
    eq(sim.config.mode, "duos", "sim en dúos");
    /* Dúos: humanos emparejados en orden de llegada. */
    assert.deepStrictEqual(sim.config.players.map((p) => p.team), [0, 0, 1]);
    n++;
    eq(ana.socket.last("start").you, ana.welcome.id, "start con you para Ana");
    eq(ben.socket.last("start").you, ben.welcome.id, "start con you para Ben");
    eq(ana.socket.last("start").players.length, 3, "start con los jugadores");
    const snap0 = ana.socket.last("snap");
    ok(snap0 && snap0.entities.length === 16, "snapshot inicial con 16 entidades (dúos)");
    eq(snap0.events.length, 1, "eventos en el primer snapshot");

    /* Input tramposo llega saneado a la sim. */
    send(logic, ben.conn, { t: "input", mx: 50, my: 50, aim: 100, firing: "si", dash: true });
    const got = sim.inputs[sim.inputs.length - 1];
    eq(got.id, ben.welcome.id, "input atribuido a Ben");
    ok(Math.hypot(got.input.mx, got.input.my) <= 1.0001, "input saneado en la sim");
    eq(got.input.firing, false, "firing tramposo saneado");
    ok(Math.abs(got.input.aim) <= Math.PI, "aim saneado en la sim");

    /* Tick: snapshots sin repetir eventos/terreno. */
    clock.t += 50; logic.tick(clock.t);
    const snap1 = ana.socket.last("snap");
    ok(snap1.time > snap0.time, "el tiempo de la sim avanza");
    eq(snap1.events.length, 0, "eventos no se repiten");
    eq(snap1.terrainChanges.length, 0, "terreno no se repite");

    /* Rate limit de inputs: inundar no llega entero a la sim. */
    const before = sim.inputs.length;
    for (let i = 0; i < 200; i++) send(logic, ben.conn, { t: "input", mx: 1, my: 0 });
    ok(sim.inputs.length - before <= 70, "rate limit de inputs (" + (sim.inputs.length - before) + "/200)");
    clock.t += 1100;
    const afterFlood = sim.inputs.length;
    send(logic, ben.conn, { t: "input", mx: 1, my: 0 });
    eq(sim.inputs.length, afterFlood + 1, "tras 1 s vuelven a pasar inputs");

    /* Unirse en plena partida: hot-join con welcome y start. */
    const late = join(logic, "Tarde");
    ok(late.welcome, "welcome en plena partida (hot-join)");
    ok(late.socket.last("start"), "start al unirse en plena partida");
    void cid;
  }

  /* --- Desconexión -> bot, reconexión con token --- */
  {
    const { logic, clock, sims } = makeRoom();
    const ana = join(logic, "Ana");
    const ben = join(logic, "Ben");
    send(logic, ana.conn, { t: "start" });
    const sim = sims[0];
    logic.handleClose(ben.conn);
    assert.deepStrictEqual(sim.setHumanCalls[sim.setHumanCalls.length - 1],
      [ben.welcome.id, false, false]);
    n++;
    eq(sim.entities.find((e) => e.id === ben.welcome.id).human, false,
      "la entidad de Ben pasa a bot");
    eq(logic.status().players, 1, "Ben ya no cuenta como conectado");

    clock.t += 5000;
    const ben2 = join(logic, "Ben", { token: ben.welcome.token });
    eq(ben2.welcome.id, ben.welcome.id, "reconexión recupera su id");
    eq(ben2.welcome.reconnected, true, "welcome marca reconexión");
    eq(sim.entities.find((e) => e.id === ben.welcome.id).human, true,
      "la entidad vuelve a ser humana");
    ok(ben2.socket.last("start"), "reconectado recibe start");
    const resnap = ben2.socket.last("snap");
    ok(resnap && resnap.terrainChanges.some((c) => c[0] === 5),
      "reconectado recibe el terreno acumulado");
    eq(resnap.events.length, 0, "reconectado sin eventos viejos");

    /* Pestaña duplicada con el mismo token sustituye a la anterior. */
    const ben3 = join(logic, "Ben", { token: ben.welcome.token });
    eq(ben2.socket.closed, true, "socket anterior cerrado al duplicar sesión");
    eq(ben2.socket.closeCode, 4000, "cierre con código de sesión sustituida");
    logic.handleClose(ben2.conn);
    eq(logic.status().players, 2, "el cierre del socket viejo no desconecta");
    ok(ben3.welcome.id === ben.welcome.id, "la sesión nueva conserva el id");
  }

  /* --- Fin de partida, resultados y revancha --- */
  {
    const { logic, clock, sims } = makeRoom();
    const ana = join(logic, "Ana");
    const ben = join(logic, "Ben");
    send(logic, ana.conn, { t: "start" });
    const sim = sims[0];
    sim.entities.find((e) => e.id === ana.welcome.id).kills = 5;
    sim.entities.find((e) => e.id === ben.welcome.id).kills = 3;
    sim.entities.filter((e) => !e.human).forEach((e) => { e.alive = false; });
    sim.forceEnd(0); // equipo de Ana (solitario: equipo 0)
    clock.t += 50; logic.tick(clock.t);
    eq(logic.state, "ended", "estado ended al terminar");
    const end = ana.socket.last("end");
    ok(end, "mensaje end recibido");
    eq(end.winnerTeam, 0, "winnerTeam correcto");
    eq(end.results[0].id, ana.welcome.id, "Ana primera en resultados");
    eq(end.results[0].placement, 1, "placement 1 para la ganadora");
    eq(end.results[0].kills, 5, "kills en resultados");
    eq(end.results[0].won, true, "won para la ganadora");
    eq(end.results.find((r) => r.id === ben.welcome.id).placement, 2, "Ben segundo");
    eq(end.results.find((r) => r.id === ben.welcome.id).human, true, "humano marcado");

    clock.t += 1100;
    send(logic, ben.conn, { t: "rematch" }); // cualquiera puede pedir revancha
    eq(logic.state, "lobby", "rematch vuelve al lobby");
    eq(ben.socket.last("lobby").players.length, 2, "lobby tras revancha");
    send(logic, ana.conn, { t: "start" });
    eq(logic.state, "lobby", "sin Listo de Ben no empieza");
    send(logic, ben.conn, { t: "ready", ready: true });
    send(logic, ana.conn, { t: "start" });
    eq(logic.state, "playing", "se puede volver a empezar");
    eq(sims.length, 2, "nueva sim para la revancha");
  }

  /* --- Sala llena y tope de solitario --- */
  {
    const { logic, clock } = makeRoom();
    const host = join(logic, "P0");
    for (let i = 1; i < 16; i++) join(logic, "P" + i);
    const extra = join(logic, "Extra");
    eq(extra.welcome, null, "el 17º no entra");
    ok(extra.socket.last("error").msg.includes("llena"), "error de sala llena");
    clock.t += 1100;
    send(logic, host.conn, { t: "start" }); // solitario con 16 humanos
    eq(logic.state, "lobby", "solitario con 16 no arranca");
    ok(host.socket.last("error").msg.includes("15"), "error explica el tope de 15");
    send(logic, host.conn, { t: "config", mode: "duos" });
    clock.t += 1100;
    send(logic, host.conn, { t: "start" });
    eq(logic.state, "playing", "dúos con 16 sí arranca");
    assert.deepStrictEqual(
      logic.matchPlayers.map((p) => p.team),
      [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]);
    n++;
  }

  /* --- Serializar/restaurar (hibernación) --- */
  {
    const { logic, clock } = makeRoom();
    const ana = join(logic, "Ana", { charIdx: 3 });
    const ben = join(logic, "Ben");
    send(logic, ana.conn, { t: "config", mode: "duos", mapIdx: 2 });
    const data = JSON.parse(JSON.stringify(logic.serialize()));

    const restored = makeRoom();
    const res = restored.logic.restore(data);
    eq(res.interrupted, false, "restaurar lobby no es interrupción");
    const anaWs = new FakeSocket(); const benWs = new FakeSocket();
    restored.logic.attach(anaWs, ana.welcome.id);
    restored.logic.attach(benWs, ben.welcome.id);
    eq(restored.logic.pruneDisconnected(), 0, "nadie sobra tras reenlazar");
    eq(restored.logic.config.mode, "duos", "config restaurada");
    eq(restored.logic.hostId, ana.welcome.id, "anfitriona restaurada");
    const anaConn = restored.logic.connFor(anaWs);
    send(restored.logic, anaConn, { t: "start" });
    eq(restored.logic.state, "playing", "la sala restaurada puede empezar");
    assert.deepStrictEqual(restored.sims[0].config.players.map((p) => p.team), [0, 0]);
    n++;

    /* Si el objeto se reinicia en plena partida: vuelta al lobby. */
    const crashed = makeRoom();
    const res2 = crashed.logic.restore({ ...data, state: "playing" });
    eq(res2.interrupted, true, "partida interrumpida detectada");
    eq(crashed.logic.state, "lobby", "tras el reinicio, lobby");
    void clock;
  }

  /* --- Rutas del Worker con namespace falso --- */
  {
    const fetchFn = workerMod.default.fetch;
    let res = await fetchFn(new Request("https://x.workers.dev/"), {});
    eq(res.status, 200, "GET / responde");
    eq((await res.json()).ok, true, "GET / ok");
    eq(res.headers.get("Access-Control-Allow-Origin"), "*", "CORS abierto");
    res = await fetchFn(new Request("https://x.workers.dev/", { method: "OPTIONS" }), {});
    eq(res.status, 204, "OPTIONS preflight");

    /* Crear sala saltando una ocupada (colisión de código). */
    let calls = 0;
    const env = {
      ROOMS: {
        idFromName: (code) => code,
        get: () => ({
          fetch: async () => {
            calls++;
            return new Response(JSON.stringify({ occupied: calls === 1 }),
              { headers: { "Content-Type": "application/json" } });
          },
        }),
      },
    };
    res = await fetchFn(new Request("https://x.workers.dev/api/rooms", { method: "POST" }), env);
    eq(res.status, 200, "POST /api/rooms responde");
    const body = await res.json();
    ok(roomMod.isValidRoomCode(body.code), "código creado válido: " + body.code);
    eq(calls, 2, "colisión de código evitada comprobando ocupación");

    res = await fetchFn(new Request("https://x.workers.dev/api/rooms/MONI-IO01/ws",
      { headers: { Upgrade: "websocket" } }), env);
    eq(res.status, 400, "código inválido -> 400");
    res = await fetchFn(new Request("https://x.workers.dev/api/rooms/MONI-AB3D/ws"), env);
    eq(res.status, 426, "sin upgrade -> 426");
    const envWs = {
      ROOMS: {
        idFromName: (code) => code,
        get: (code) => ({ fetch: async () => new Response("sala:" + code) }),
      },
    };
    res = await fetchFn(new Request("https://x.workers.dev/api/rooms/ab3d/ws",
      { headers: { Upgrade: "websocket" } }), envWs);
    eq(await res.text(), "sala:MONI-AB3D", "ws reenviado al Durable Object normalizado");
    res = await fetchFn(new Request("https://x.workers.dev/nope"), env);
    eq(res.status, 404, "ruta desconocida -> 404");
  }

  /* --- Clase Room (Durable Object) con ctx falso + hibernación --- */
  {
    const pairs = [];
    globalThis.WebSocketPair = class {
      constructor() { this[0] = new FakeSocket(); this[1] = new FakeSocket(); pairs.push(this); }
    };
    const storage = new Map();
    const sockets = [];
    const ctx = {
      storage: {
        get: async (k) => storage.get(k),
        put: async (k, v) => { storage.set(k, v); },
        delete: async (k) => { storage.delete(k); },
      },
      acceptWebSocket: (ws) => sockets.push(ws),
      getWebSockets: () => sockets,
      blockConcurrencyWhile: (fn) => fn(),
    };
    const room = new workerMod.Room(ctx, {});
    await room.ready;
    const upgrade = () => room.fetch(new Request("https://room/api/rooms/MONI-AB3D/ws",
      { headers: { Upgrade: "websocket" } }));
    let res = await upgrade();
    eq(res.status, 101, "upgrade WebSocket en el DO");
    const anaWs = pairs[pairs.length - 1][1];
    room.webSocketMessage(anaWs, JSON.stringify({ t: "join", name: "Ana", charIdx: 1 }));
    const welcome = anaWs.last("welcome");
    ok(welcome && welcome.host, "welcome desde el DO");
    eq(anaWs.attachment.playerId, welcome.id, "attachment con playerId para hibernar");
    res = await upgrade();
    const benWs = pairs[pairs.length - 1][1];
    room.webSocketMessage(benWs, JSON.stringify({ t: "join", name: "Ben", charIdx: 0 }));
    await room.persistChain;
    ok(storage.has("room"), "lobby persistido en storage");
    eq(storage.get("room").players.length, 2, "dos jugadores persistidos");

    /* Hibernación: objeto nuevo, mismo storage y mismos sockets. */
    const room2 = new workerMod.Room(ctx, {});
    await room2.ready;
    room2.webSocketMessage(anaWs, JSON.stringify({ t: "config", mode: "duos" }));
    eq(benWs.last("lobby").config.mode, "duos",
      "tras hibernar, la anfitriona sigue mandando");
    room2.webSocketClose(anaWs);
    const lobbyAfter = benWs.last("lobby");
    eq(lobbyAfter.players.length, 1, "Ana sale del lobby al cerrar");
    eq(lobbyAfter.hostId, lobbyAfter.players[0].id, "Ben hereda ser anfitrión");
    room2.webSocketClose(benWs);
    await room2.persistChain;
    eq(storage.has("room"), false, "sala vacía: storage limpio");
    delete globalThis.WebSocketPair;
  }

  /* --- Integración con la sim por defecto (real o stub de /tmp) --- */
  {
    const clock = { t: 2000000 };
    const logic = new RoomLogic({ autoTick: false, now: () => clock.t });
    const ana = join(logic, "Ana", { charIdx: 0 });
    const ben = join(logic, "Ben", { charIdx: 1 });
    send(logic, ana.conn, { t: "config", mode: "duos", mapIdx: 0, difficulty: "normal" });
    clock.t += 1100;
    send(logic, ana.conn, { t: "start" });
    eq(logic.state, "playing", "integración: partida arranca");
    const snap = ana.socket.last("snap");
    ok(snap && Array.isArray(snap.entities), "integración: snapshot con entidades");
    eq(snap.entities.length, 16, "integración: 16 entidades en dúos");
    eq(new Set(snap.entities.map((e) => e.id)).size, 16,
      "integración: ids de entidad únicos (humanos 1001+, bots desde 1)");
    ok(snap.entities.some((e) => e.id === ana.welcome.id && e.human),
      "integración: Ana es humana en la sim");
    send(logic, ana.conn, { t: "input", mx: 1, my: 0, aim: 0, firing: true });
    for (let i = 0; i < 10; i++) { clock.t += 50; logic.tick(clock.t); }
    ok(ana.socket.last("snap").time > snap.time, "integración: la sim avanza con tick");
    clock.t += 1100;
    send(logic, ana.conn, { t: "rematch" });
    eq(logic.state, "lobby", "integración: rematch al lobby");
  }

  if (mirror) fs.rmSync(mirror, { recursive: true, force: true });
  console.log("OK: " + n + " comprobaciones superadas");
}

main().catch((e) => {
  console.error("FALLO:", e && e.stack ? e.stack : e);
  process.exitCode = 1;
});
