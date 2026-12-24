/* ============================================================
   MONIGOTES DISPARANDO — server/room.js
   Lógica de sala multijugador, sin dependencias de Cloudflare:
   worker.js la envuelve en un Durable Object y test/server.test.js
   la prueba en Node con WebSockets falsos y sim inyectable.

   Servidor autoritativo: la simulación (../sim.js) corre aquí;
   los clientes solo envían inputs y pintan snapshots.

   Protocolo (JSON por WebSocket):
   Cliente -> servidor:
     {t:'join', name, charIdx, token?}   entrar (token = reconexión)
     {t:'config', mode, mapIdx, difficulty}  solo anfitrión, en lobby
     {t:'char', charIdx}                 cambiar de monigote en lobby
     {t:'start'}                         solo anfitrión
     {t:'input', mx, my, aim, firing, quick, dash}
     {t:'rematch'}                       volver al lobby tras la partida
     {t:'ping', ts?}
   Servidor -> cliente:
     {t:'welcome', id, token, host, hostId, state, reconnected?, lobby}
     {t:'lobby', players, config, hostId, state}
     {t:'start', you, config, players}
     {t:'snap', ...snapshot de sim.js}
     {t:'end', results, winnerTeam, hostId}
     {t:'pong', ts, now}
     {t:'error', msg}

   Decisiones:
   - Ids de humano desde 1001: los bots de sim.js numeran desde 1 y
     así no hay ids duplicados en los snapshots.
   - Dúos: los humanos se emparejan como compañeros en orden de
     llegada (equipos 0,0,1,1,...). Si el número de humanos es
     impar, el último comparte equipo con un bot de relleno.
   - Desconexión en partida: la entidad pasa a control de la IA con
     sim.setHuman(id, false, false); si vuelve con su token, recupera
     su entidad con setHuman(id, true, true). Si una sim futura no
     tuviera setHuman, se prueba setBot(id, bool) y, en último caso,
     se deja input neutro (la entidad se queda quieta: haría falta
     añadir setHuman a sim.js para que la IA la tome).
   - Reconexión: se le reenvía el último snapshot con TODOS los
     cambios de terreno acumulados de la partida, para que el cliente
     reconstruya el terreno destructible tal como está.
   - Hibernación: el lobby se puede serializar (serialize/restore)
     para que el Durable Object duerma sin coste mientras nadie
     juega. Durante la partida el tick de 25 Hz mantiene el objeto
     despierto (es lo que consume duración del plan gratuito,
     ~28 h/día de sala en partida). Si el objeto se reinicia en
     plena partida (despliegue, caída), la partida se pierde y la
     sala vuelve al lobby avisando a los conectados.
   ============================================================ */
import SimDefault, * as SimNamespace from "../sim.js";

/* sim.js es UMD: en el Worker (bundle ESM de wrangler) llega como
   default = module.exports; si algún día expone exports ESM, llega
   en el namespace. Se busca createSim de forma defensiva. */
export function resolveSimModule(...candidates) {
  for (const c of candidates) {
    if (c && typeof c.createSim === "function") return c;
    if (c && c.default && typeof c.default.createSim === "function") return c.default;
  }
  return null;
}
const Sim = resolveSimModule(
  SimDefault, SimNamespace,
  typeof globalThis !== "undefined" ? globalThis.MonigotesSim : null,
);
export const CHAR_COUNT =
  Sim && Array.isArray(Sim.CHARACTERS) && Sim.CHARACTERS.length ? Sim.CHARACTERS.length : 8;
export const MAP_COUNT =
  Sim && Array.isArray(Sim.MAPS) && Sim.MAPS.length ? Sim.MAPS.length : 8;
export const DIFFICULTIES = ["facil", "normal", "dificil"];

export function defaultSimFactory() {
  if (!Sim) throw new Error("sim.js no expone createSim");
  return Sim.createSim({ fx: false });
}

/* ---------- Códigos de sala ---------- */
/* Sin caracteres ambiguos: nada de I, L, O, 0 ni 1. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_RE = new RegExp("^MONI-[" + CODE_ALPHABET + "]{4}$");

export function generateRoomCode(randomFn) {
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    let r;
    if (randomFn) r = randomFn();
    else if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      r = crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
    } else r = Math.random();
    suffix += CODE_ALPHABET[Math.min(CODE_ALPHABET.length - 1, Math.floor(r * CODE_ALPHABET.length))];
  }
  return "MONI-" + suffix;
}
/* Acepta "MONI-AB3D", "moni-ab3d" o solo "AB3D". Devuelve el código
   normalizado o null si no es válido. */
export function normalizeRoomCode(code) {
  if (typeof code !== "string") return null;
  let c = code.trim().toUpperCase();
  if (/^[A-Z0-9]{4}$/.test(c)) c = "MONI-" + c;
  return CODE_RE.test(c) ? c : null;
}
export function isValidRoomCode(code) {
  return normalizeRoomCode(code) !== null;
}

/* ---------- Saneamiento de entradas del cliente ---------- */
function clampNum(v, lo, hi, fallback) {
  return typeof v === "number" && Number.isFinite(v)
    ? Math.min(hi, Math.max(lo, v)) : fallback;
}
export function sanitizeName(name) {
  if (typeof name !== "string") return "Monigote";
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 16);
  return clean || "Monigote";
}
export function sanitizeCharIdx(v) {
  return Math.floor(clampNum(v, 0, CHAR_COUNT - 1, 0));
}
export function sanitizeMapIdx(v) {
  return Math.floor(clampNum(v, 0, MAP_COUNT - 1, 0));
}
export function sanitizeMode(v) {
  return v === "duos" ? "duos" : "solo";
}
export function sanitizeDifficulty(v) {
  return DIFFICULTIES.includes(v) ? v : "normal";
}
/* Input de juego: rangos -1..1, magnitud máxima 1 (nada de correr
   en diagonal más rápido), aim finito o null, booleanos estrictos. */
export function sanitizeInput(msg) {
  let mx = clampNum(msg && msg.mx, -1, 1, 0);
  let my = clampNum(msg && msg.my, -1, 1, 0);
  const mag = Math.hypot(mx, my);
  if (mag > 1) { mx /= mag; my /= mag; }
  let aim = null;
  if (msg && typeof msg.aim === "number" && Number.isFinite(msg.aim)) {
    aim = Math.atan2(Math.sin(msg.aim), Math.cos(msg.aim)); // a [-PI, PI]
  }
  return {
    mx, my, aim,
    firing: !!(msg && msg.firing === true),
    quick: !!(msg && msg.quick === true),
    dash: !!(msg && msg.dash === true),
    dashX: clampNum(msg && msg.dashX, -1, 1, 0),
    dashY: clampNum(msg && msg.dashY, -1, 1, 0),
  };
}
export const NEUTRAL_INPUT = Object.freeze(
  { mx: 0, my: 0, aim: null, firing: false, quick: false, dash: false });

function randomToken() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  let s = "";
  for (let i = 0; i < 32; i++) s += "0123456789abcdef"[Math.floor(Math.random() * 16)];
  return s;
}

export const MAX_HUMANS = 16;       // en dúos; en solitario la sim admite 15
export const MAX_HUMANS_SOLO = 15;
const MAX_MSG_BYTES = 8192;
const INPUT_LIMIT_PER_SEC = 70;     // el cliente debería enviar <=20/s
const MSG_LIMIT_PER_SEC = 40;       // resto de mensajes

export class RoomLogic {
  constructor(opts = {}) {
    this.simFactory = opts.simFactory || defaultSimFactory;
    this.now = opts.now || (() => Date.now());
    this.autoTick = opts.autoTick !== false;
    this.tickMs = opts.tickMs || 40;          // simulación a 25 Hz
    this.snapMs = opts.snapMs || 50;          // snapshots a 20 Hz
    this.maxHumans = opts.maxHumans || MAX_HUMANS;
    this.reconnectGraceMs = opts.reconnectGraceMs ?? 60000;
    this.onChange = opts.onChange || null;    // persistir lobby (hibernación)
    this.onEmpty = opts.onEmpty || null;      // sala vacía: limpiar
    this.setIntervalFn = opts.setIntervalFn || ((fn, ms) => setInterval(fn, ms));
    this.clearIntervalFn = opts.clearIntervalFn || ((id) => clearInterval(id));
    this.randomUUID = opts.randomUUID || randomToken;

    this.state = "lobby";                     // 'lobby' | 'playing' | 'ended'
    this.config = { mode: "solo", mapIdx: 0, difficulty: "normal", botCount: null, lives: 1 };
    this.players = new Map();                 // id -> jugador
    this.hostId = null;
    this.nextId = 1001;                       // ver nota de ids arriba
    this.joinSeq = 0;
    this.sim = null;
    this.timer = null;
    this.lastTickAt = null;
    this.nextSnapAt = 0;
    this.lastSnap = null;
    this.terrainAccum = new Map();            // idx -> [idx, hp, type]
    this.matchPlayers = [];                   // participantes de la partida
    this.allGoneSince = null;
    this.conns = new WeakMap();               // ws -> conexión
  }

  /* ---------- Conexiones ---------- */
  attach(ws, playerId = null) {
    const conn = { ws, playerId: null, msgTimes: [], inputTimes: [], replaced: false };
    this.conns.set(ws, conn);
    if (playerId !== null && this.players.has(playerId)) {
      const p = this.players.get(playerId);
      p.ws = ws; p.connected = true;
      conn.playerId = playerId;
      this.allGoneSince = null;
    }
    return conn;
  }
  connFor(ws) {
    return this.conns.get(ws) || null;
  }
  sendTo(ws, obj) {
    if (!ws) return;
    try { ws.send(JSON.stringify(obj)); } catch (e) { /* socket muerto */ }
  }
  send(conn, obj) { this.sendTo(conn && conn.ws, obj); }
  error(conn, msg) { this.send(conn, { t: "error", msg }); }
  broadcast(obj) {
    const text = JSON.stringify(obj);
    for (const p of this.players.values()) {
      if (p.connected && p.ws) {
        try { p.ws.send(text); } catch (e) { /* socket muerto */ }
      }
    }
  }
  emitChange() {
    if (this.onChange) { try { this.onChange(this); } catch (e) { /* persistencia */ } }
  }

  /* ---------- Lobby ---------- */
  publicPlayer(p) {
    return {
      id: p.id, name: p.name, charIdx: p.charIdx,
      host: p.id === this.hostId, connected: !!p.connected, ready: !!p.ready,
      team: p.team === undefined ? null : p.team,
    };
  }
  sortedPlayers() {
    return [...this.players.values()].sort((a, b) => a.joinSeq - b.joinSeq);
  }
  lobbyPayload() {
    return {
      players: this.sortedPlayers().map((p) => this.publicPlayer(p)),
      config: { ...this.config },
      hostId: this.hostId,
      state: this.state,
    };
  }
  broadcastLobby() {
    this.broadcast({ t: "lobby", ...this.lobbyPayload() });
  }
  status() {
    return {
      occupied: this.players.size > 0 || this.state === "playing",
      players: this.sortedPlayers().filter((p) => p.connected).length,
      state: this.state,
    };
  }
  transferHostIfNeeded() {
    const host = this.players.get(this.hostId);
    if (host && host.connected) return;
    const next = this.sortedPlayers().find((p) => p.connected) ||
      this.sortedPlayers()[0] || null;
    this.hostId = next ? next.id : null;
  }

  /* ---------- Entrada de mensajes ---------- */
  handleMessage(conn, raw) {
    let text = raw;
    if (typeof text !== "string") {
      try { text = new TextDecoder().decode(raw); }
      catch (e) { this.error(conn, "Mensaje no válido."); return; }
    }
    if (text.length > MAX_MSG_BYTES) { this.error(conn, "Mensaje demasiado grande."); return; }
    let msg;
    try { msg = JSON.parse(text); } catch (e) { this.error(conn, "JSON no válido."); return; }
    if (!msg || typeof msg.t !== "string") { this.error(conn, "Mensaje sin tipo."); return; }
    if (!this.rateOk(conn, msg.t)) return; // exceso: se descarta en silencio

    switch (msg.t) {
      case "join": this.onJoin(conn, msg); break;
      case "config": this.onConfig(conn, msg); break;
      case "char": this.onChar(conn, msg); break;
      case "ready": this.onReady(conn, msg); break;
      case "start": this.onStart(conn); break;
      case "input": this.onInput(conn, msg); break;
      case "rematch": this.onRematch(conn); break;
      case "ping":
        this.send(conn, {
          t: "pong",
          ts: typeof msg.ts === "number" && Number.isFinite(msg.ts) ? msg.ts : null,
          now: this.now(),
        });
        break;
      default: this.error(conn, "Tipo de mensaje desconocido: " + msg.t.slice(0, 24));
    }
  }
  rateOk(conn, type) {
    const now = this.now();
    const isInput = type === "input";
    const bucket = isInput ? conn.inputTimes : conn.msgTimes;
    const limit = isInput ? INPUT_LIMIT_PER_SEC : MSG_LIMIT_PER_SEC;
    while (bucket.length && now - bucket[0] >= 1000) bucket.shift();
    if (bucket.length >= limit) return false;
    bucket.push(now);
    return true;
  }
  playerOf(conn) {
    return conn && conn.playerId !== null ? this.players.get(conn.playerId) || null : null;
  }
  requirePlayer(conn) {
    const p = this.playerOf(conn);
    if (!p) this.error(conn, "Primero únete a la sala.");
    return p;
  }

  onJoin(conn, msg) {
    if (this.playerOf(conn)) { this.error(conn, "Ya estás en la sala."); return; }
    const token = typeof msg.token === "string" ? msg.token.slice(0, 128) : null;
    const existing = token
      ? [...this.players.values()].find((p) => p.token === token) : null;

    if (existing) {
      /* Reconexión (o pestaña duplicada): la sesión nueva sustituye
         a la anterior y recupera su entidad si hay partida. */
      if (existing.ws && existing.ws !== conn.ws) {
        const old = this.conns.get(existing.ws);
        if (old) old.replaced = true;
        try { existing.ws.close(4000, "Sesión sustituida"); } catch (e) { /* ya cerrado */ }
      }
      existing.ws = conn.ws;
      existing.connected = true;
      conn.playerId = existing.id;
      this.allGoneSince = null;
      if (this.state !== "playing") {
        if (msg.name !== undefined) existing.name = sanitizeName(msg.name);
        if (msg.charIdx !== undefined) existing.charIdx = sanitizeCharIdx(msg.charIdx);
      }
      this.sendWelcome(conn, existing, true);
      if (this.state === "playing") {
        this.setSimHuman(existing.id, true);
        this.send(conn, this.startPayload(existing));
        if (this.lastSnap) {
          /* Último snapshot + terreno acumulado, sin eventos viejos. */
          this.send(conn, {
            ...this.lastSnap, t: "snap",
            events: [], terrainChanges: [...this.terrainAccum.values()],
          });
        }
      } else {
        this.broadcastLobby();
      }
      this.emitChange();
      return;
    }

    const hotJoin = this.state === "playing";
    if (this.players.size >= this.maxHumans) {
      this.error(conn, "La sala está llena (" + this.maxHumans + " jugadores).");
      return;
    }
    const player = {
      id: this.nextId++,
      token: this.randomUUID(),
      name: sanitizeName(msg.name),
      charIdx: sanitizeCharIdx(msg.charIdx),
      team: null, ready: false,
      joinSeq: this.joinSeq++,
      connected: true,
      ws: conn.ws,
    };
    this.players.set(player.id, player);
    conn.playerId = player.id;
    if (this.hostId === null || !this.players.has(this.hostId)) this.hostId = player.id;
    this.sendWelcome(conn, player, false);
    if (hotJoin && this.sim && typeof this.sim.addPlayer === "function") {
      player.team = this.config.mode === "duos"
        ? Math.floor(this.matchPlayers.length / 2) : this.matchPlayers.length;
      const ent = this.sim.addPlayer({ id: player.id, name: player.name, charIdx: player.charIdx, team: player.team });
      if (ent) {
        this.matchPlayers.push({ id: player.id, name: player.name, charIdx: player.charIdx, team: player.team });
        this.send(conn, this.startPayload(player));
        if (this.lastSnap) this.send(conn, { ...this.lastSnap, t: "snap", events: [], terrainChanges: [...this.terrainAccum.values()] });
      }
    } else {
      this.broadcastLobby();
    }
    this.emitChange();
  }
  sendWelcome(conn, player, reconnected) {
    this.send(conn, {
      t: "welcome",
      id: player.id,
      token: player.token,
      host: player.id === this.hostId,
      hostId: this.hostId,
      state: this.state,
      reconnected: !!reconnected,
      lobby: this.lobbyPayload(),
    });
  }

  onConfig(conn, msg) {
    const p = this.requirePlayer(conn); if (!p) return;
    if (p.id !== this.hostId) { this.error(conn, "Solo el anfitrión puede cambiar la configuración."); return; }
    if (this.state === "playing") { this.error(conn, "No se puede cambiar en plena partida."); return; }
    if (msg.mode !== undefined) this.config.mode = sanitizeMode(msg.mode);
    if (msg.mapIdx !== undefined) this.config.mapIdx = sanitizeMapIdx(msg.mapIdx);
    if (msg.difficulty !== undefined) this.config.difficulty = sanitizeDifficulty(msg.difficulty);
    if (msg.botCount !== undefined) this.config.botCount = msg.botCount === null ? null
      : Math.max(0, Math.min(14, Math.round(Number(msg.botCount) || 0)));
    if (msg.lives !== undefined) this.config.lives = Math.max(1, Math.min(9, Math.round(Number(msg.lives) || 1)));
    this.broadcastLobby();
    this.emitChange();
  }
  onReady(conn, msg) {
    const p = this.requirePlayer(conn); if (!p) return;
    if (this.state === "playing") return;
    p.ready = msg.ready !== false;
    this.broadcastLobby();
    this.emitChange();
  }
  onChar(conn, msg) {
    const p = this.requirePlayer(conn); if (!p) return;
    if (this.state === "playing") { this.error(conn, "No se puede cambiar en plena partida."); return; }
    p.charIdx = sanitizeCharIdx(msg.charIdx);
    this.broadcastLobby();
    this.emitChange();
  }
  onStart(conn) {
    const p = this.requirePlayer(conn); if (!p) return;
    if (p.id !== this.hostId) { this.error(conn, "Solo el anfitrión puede empezar la partida."); return; }
    if (this.state === "playing") { this.error(conn, "La partida ya está en marcha."); return; }
    const waiting = this.sortedPlayers().filter(x => x.connected && x.id !== this.hostId && !x.ready);
    if (waiting.length) {
      this.error(conn, "Faltan por dar a Listo: " + waiting.map(x => x.name).join(", "));
      return;
    }
    this.startMatch(conn);
  }
  onInput(conn, msg) {
    const p = this.playerOf(conn);
    if (!p || this.state !== "playing" || !this.sim) return;
    try { this.sim.setInput(p.id, sanitizeInput(msg)); } catch (e) { /* sim */ }
  }
  onRematch(conn) {
    const p = this.requirePlayer(conn); if (!p) return;
    if (this.state === "playing" && p.id !== this.hostId) {
      this.error(conn, "Solo el anfitrión puede interrumpir la partida.");
      return;
    }
    this.toLobby();
  }

  /* ---------- Partida ---------- */
  startPayload(player) {
    return {
      t: "start",
      you: player.id,
      config: { ...this.config },
      players: this.matchPlayers.map((mp) => {
        const p = this.players.get(mp.id);
        return p ? this.publicPlayer(p) : { ...mp, host: false, connected: false };
      }),
    };
  }
  startMatch(conn) {
    const participants = this.sortedPlayers().filter((p) => p.connected);
    if (!participants.length) { this.error(conn, "No hay jugadores conectados."); return false; }
    const cap = this.config.mode === "duos" ? this.maxHumans : MAX_HUMANS_SOLO;
    if (participants.length > cap) {
      this.error(conn, "En modo " + (this.config.mode === "duos" ? "dúos" : "solitario") +
        " caben " + cap + " humanos; cambia de modo o que salga alguien.");
      return false;
    }
    /* Dúos: compañeros en orden de llegada (0,0,1,1,...).
       Solitario: cada humano su propio equipo (0,1,2,...). */
    participants.forEach((p, i) => {
      p.team = this.config.mode === "duos" ? Math.floor(i / 2) : i;
    });
    const simPlayers = participants.map((p) => ({
      id: p.id, name: p.name, charIdx: p.charIdx, team: p.team,
    }));
    let sim;
    try {
      sim = this.simFactory();
      sim.startMatch({
        mode: this.config.mode,
        mapIdx: this.config.mapIdx,
        difficulty: this.config.difficulty,
        players: simPlayers,
        botCount: this.config.botCount,
        lives: this.config.lives,
        fillBots: true,
        fx: false,
        online: true,
        viewerId: null,
      });
    } catch (e) {
      this.error(conn, "No se pudo crear la partida: " + (e && e.message ? e.message : e));
      return false;
    }
    this.sim = sim;
    this.state = "playing";
    this.matchPlayers = simPlayers;
    this.lastSnap = null;
    this.terrainAccum.clear();
    this.allGoneSince = null;
    const now = this.now();
    this.lastTickAt = now;
    this.nextSnapAt = now;
    for (const p of participants) this.sendTo(p.ws, this.startPayload(p));
    this.broadcastSnap(now);
    if (this.autoTick && this.timer === null) {
      this.timer = this.setIntervalFn(() => this.tick(), this.tickMs);
      if (this.timer && typeof this.timer.unref === "function") this.timer.unref();
    }
    this.emitChange();
    return true;
  }
  stopTimer() {
    if (this.timer !== null) {
      this.clearIntervalFn(this.timer);
      this.timer = null;
    }
  }
  setSimHuman(id, human) {
    if (!this.sim) return;
    try {
      if (typeof this.sim.setHuman === "function") {
        this.sim.setHuman(id, human, human);
      } else if (typeof this.sim.setBot === "function") {
        this.sim.setBot(id, !human);
      } else if (!human) {
        /* Sin setHuman/setBot la IA no puede tomar el control:
           al menos la entidad no se queda con el último input. */
        this.sim.setInput(id, { ...NEUTRAL_INPUT });
      }
    } catch (e) { /* sim */ }
  }

  tick(nowMs) {
    if (this.state !== "playing" || !this.sim) return;
    const now = nowMs === undefined ? this.now() : nowMs;
    /* Si todos se han ido, se da un margen de reconexión y luego
       se cierra la sala para no consumir duración en vacío. */
    const anyConnected = this.matchPlayers.some((mp) => {
      const p = this.players.get(mp.id);
      return p && p.connected;
    });
    if (!anyConnected) {
      if (this.allGoneSince === null) this.allGoneSince = now;
      if (now - this.allGoneSince >= this.reconnectGraceMs) {
        this.abortToEmpty();
        return;
      }
    } else {
      this.allGoneSince = null;
    }
    const dt = this.lastTickAt === null
      ? this.tickMs / 1000
      : Math.min(0.1, Math.max(0, (now - this.lastTickAt) / 1000));
    this.lastTickAt = now;
    try {
      this.sim.update(dt);
    } catch (e) {
      this.broadcast({ t: "error", msg: "La partida se interrumpió por un error del servidor." });
      this.toLobby();
      return;
    }
    if (now >= this.nextSnapAt) {
      this.nextSnapAt += this.snapMs;
      if (this.nextSnapAt <= now) this.nextSnapAt = now + this.snapMs;
      this.broadcastSnap(now);
    }
  }

  broadcastSnap(now) {
    if (!this.sim) return;
    let raw;
    try { raw = this.sim.snapshot(); } catch (e) { return; }
    if (!raw || typeof raw !== "object") return;
    const snap = { ...raw };
    /* Eventos/terreno: snapshot() de sim.js ya los vacía. De forma
       defensiva, si vinieran vacíos se prueba drain*() y, si la sim
       no vaciara sus arrays, se limpian tras emitir para no repetir. */
    for (const [field, drain] of [["events", "drainEvents"],
                                  ["terrainChanges", "drainTerrainChanges"]]) {
      if (!Array.isArray(snap[field]) || snap[field].length === 0) {
        let drained = null;
        try {
          if (typeof this.sim[drain] === "function") drained = this.sim[drain]();
        } catch (e) { /* sim */ }
        snap[field] = Array.isArray(drained) ? drained : (Array.isArray(snap[field]) ? snap[field] : []);
      }
    }
    for (const field of ["entities", "bullets", "powerups"]) {
      if (!Array.isArray(snap[field])) snap[field] = [];
    }
    snap.ended = !!snap.ended;
    if (snap.winnerTeam === undefined) snap.winnerTeam = null;
    for (const change of snap.terrainChanges) {
      if (Array.isArray(change)) this.terrainAccum.set(change[0], change);
    }
    this.lastSnap = snap;
    this.broadcast({ ...snap, t: "snap" });
    /* Limpieza defensiva por si los arrays eran referencias internas. */
    if (Array.isArray(raw.events)) raw.events.length = 0;
    if (Array.isArray(raw.terrainChanges)) raw.terrainChanges.length = 0;
    if (snap.ended && this.state === "playing") this.finishMatch(snap);
  }

  finishMatch(snap) {
    this.stopTimer();
    this.state = "ended";
    const winnerTeam = snap.winnerTeam !== undefined && snap.winnerTeam !== null
      ? snap.winnerTeam : this.deriveWinner(snap);
    const results = this.computeResults(snap, winnerTeam);
    this.broadcast({ t: "end", results, winnerTeam, hostId: this.hostId });
    this.emitChange();
  }
  deriveWinner(snap) {
    const aliveTeams = [...new Set(
      (snap.entities || []).filter((e) => e.alive).map((e) => e.team))];
    return aliveTeams.length === 1 ? aliveTeams[0] : null;
  }
  computeResults(snap, winnerTeam) {
    const enrich = (r) => {
      const p = this.players.get(r.id);
      return {
        id: r.id,
        name: r.name || (p ? p.name : "Bot"),
        charIdx: r.charIdx === undefined ? (p ? p.charIdx : 0) : r.charIdx,
        team: r.team,
        human: !!p,
        connected: !!(p && p.connected),
        kills: r.kills || 0,
        alive: !!r.alive,
        placement: r.placement,
        won: winnerTeam !== null && r.team === winnerTeam,
      };
    };
    /* sim.js ya calcula results con placement por equipo. */
    if (Array.isArray(snap.results) && snap.results.length) {
      return snap.results.map(enrich)
        .sort((a, b) => a.placement - b.placement || b.kills - a.kills);
    }
    const entities = snap.entities || [];
    const teams = new Map();
    for (const e of entities) {
      if (!teams.has(e.team)) teams.set(e.team, { team: e.team, alive: 0, kills: 0, hp: 0 });
      const t = teams.get(e.team);
      if (e.alive) { t.alive++; t.hp += e.hp || 0; }
      t.kills += e.kills || 0;
    }
    const ranked = [...teams.values()].sort((a, b) =>
      (b.team === winnerTeam) - (a.team === winnerTeam) ||
      b.alive - a.alive || b.kills - a.kills || b.hp - a.hp);
    const placeOf = new Map();
    ranked.forEach((t, i) => {
      const prev = ranked[i - 1];
      const tied = prev && prev.alive === t.alive && prev.kills === t.kills &&
        prev.hp === t.hp && (prev.team === winnerTeam) === (t.team === winnerTeam);
      placeOf.set(t.team, tied ? placeOf.get(prev.team) : i + 1);
    });
    return entities
      .map((e) => enrich({ ...e, placement: placeOf.get(e.team) }))
      .sort((a, b) => a.placement - b.placement || b.kills - a.kills);
  }

  toLobby() {
    this.stopTimer();
    this.sim = null;
    this.state = "lobby";
    this.lastSnap = null;
    this.terrainAccum.clear();
    this.matchPlayers = [];
    this.allGoneSince = null;
    /* Quien se fue durante la partida no entra en la siguiente. */
    for (const p of [...this.players.values()]) {
      p.team = null; p.ready = false;
      if (!p.connected) this.players.delete(p.id);
    }
    this.transferHostIfNeeded();
    if (this.players.size === 0) {
      this.hostId = null;
      if (this.onEmpty) { try { this.onEmpty(this); } catch (e) { /* limpieza */ } }
    } else {
      this.broadcastLobby();
    }
    this.emitChange();
  }
  abortToEmpty() {
    this.stopTimer();
    this.sim = null;
    this.state = "lobby";
    this.players.clear();
    this.hostId = null;
    this.matchPlayers = [];
    this.lastSnap = null;
    this.terrainAccum.clear();
    this.allGoneSince = null;
    if (this.onEmpty) { try { this.onEmpty(this); } catch (e) { /* limpieza */ } }
    this.emitChange();
  }

  /* ---------- Desconexión ---------- */
  handleClose(conn) {
    if (!conn || conn.replaced) return;
    const p = this.playerOf(conn);
    if (!p || p.ws !== conn.ws) return;
    p.ws = null;
    p.connected = false;
    if (this.state === "playing") {
      /* La entidad pasa a la IA; con su token puede recuperarla. */
      this.setSimHuman(p.id, false);
      this.transferHostIfNeeded();
      const anyConnected = this.matchPlayers.some((mp) => {
        const q = this.players.get(mp.id);
        return q && q.connected;
      });
      if (!anyConnected && this.allGoneSince === null) this.allGoneSince = this.now();
      this.emitChange();
      return;
    }
    /* En lobby (o tras la partida) salir es salir. */
    this.players.delete(p.id);
    this.transferHostIfNeeded();
    if (this.players.size === 0) {
      this.hostId = null;
      if (this.onEmpty) { try { this.onEmpty(this); } catch (e) { /* limpieza */ } }
    } else {
      this.broadcastLobby();
    }
    this.emitChange();
  }

  /* ---------- Hibernación: serializar/restaurar el lobby ---------- */
  serialize() {
    return {
      v: 1,
      state: this.state,
      config: { ...this.config },
      hostId: this.hostId,
      nextId: this.nextId,
      joinSeq: this.joinSeq,
      players: this.sortedPlayers().map((p) => ({
        id: p.id, token: p.token, name: p.name, charIdx: p.charIdx,
        team: p.team, joinSeq: p.joinSeq, ready: !!p.ready,
      })),
    };
  }
  /* Devuelve {interrupted} si había una partida en marcha que se ha
     perdido al reiniciarse el objeto: la sala vuelve al lobby. */
  restore(data) {
    if (!data || typeof data !== "object" || !Array.isArray(data.players)) {
      return { interrupted: false };
    }
    this.config = {
      mode: sanitizeMode(data.config && data.config.mode),
      mapIdx: sanitizeMapIdx(data.config && data.config.mapIdx),
      difficulty: sanitizeDifficulty(data.config && data.config.difficulty),
      botCount: data.config && (data.config.botCount === null || Number.isInteger(data.config.botCount)) ? data.config.botCount : null,
      lives: data.config && Number.isInteger(data.config.lives) ? data.config.lives : 1,
    };
    this.players.clear();
    for (const raw of data.players.slice(0, this.maxHumans)) {
      if (!raw || typeof raw.id !== "number" || typeof raw.token !== "string") continue;
      this.players.set(raw.id, {
        id: raw.id,
        token: raw.token,
        name: sanitizeName(raw.name),
        charIdx: sanitizeCharIdx(raw.charIdx),
        team: typeof raw.team === "number" ? raw.team : null,
        joinSeq: typeof raw.joinSeq === "number" ? raw.joinSeq : this.joinSeq++,
        ready: !!raw.ready,
        connected: false,
        ws: null,
      });
    }
    this.hostId = this.players.has(data.hostId) ? data.hostId : null;
    this.nextId = typeof data.nextId === "number" && data.nextId > 1000
      ? data.nextId : 1001 + this.players.size;
    this.joinSeq = typeof data.joinSeq === "number"
      ? data.joinSeq : this.players.size;
    const interrupted = data.state === "playing";
    this.state = data.state === "ended" ? "ended" : "lobby";
    this.sim = null;
    this.matchPlayers = [];
    return { interrupted };
  }
  /* Tras despertar de hibernación y reenlazar los sockets vivos,
     retira a quien ya no está (su cierre llegó mientras dormía). */
  pruneDisconnected() {
    if (this.state === "playing") return 0;
    let removed = 0;
    for (const p of [...this.players.values()]) {
      if (!p.connected) { this.players.delete(p.id); removed++; }
    }
    if (removed) {
      this.transferHostIfNeeded();
      if (this.players.size === 0) this.hostId = null;
    }
    return removed;
  }
}
