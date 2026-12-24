/* ============================================================
   MONIGOTES DISPARANDO — server/worker.js
   Cloudflare Worker (módulo ES) + Durable Object `Room`.

   Rutas:
     GET  /                        salud/info en JSON
     POST /api/rooms               crea sala -> {code: "MONI-XXXX"}
     GET  /api/rooms/:code/ws      WebSocket a la sala (Durable Object)

   CORS abierto para que el cliente de GitHub Pages pueda crear
   salas; el WebSocket en sí no está sujeto a CORS.

   Este archivo solo exporta el handler por defecto y la clase
   Room (lo que Cloudflare espera de un entrypoint con Durable
   Objects); la lógica de sala vive en ./room.js, testeable en Node.

   Hibernación: se usa la WebSocket Hibernation API
   (ctx.acceptWebSocket). En el lobby la sala puede dormir sin
   consumir duración: el estado se guarda en el storage SQLite del
   objeto y cada socket lleva su playerId en el attachment. En
   partida el tick de simulación (25 Hz) mantiene el objeto
   despierto a propósito — es el consumo del plan gratuito
   (13.000 GB-s/día ≈ 28 h de sala en partida; ver README.md).
   ============================================================ */
import { RoomLogic, generateRoomCode, normalizeRoomCode } from "./room.js";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
  });
}

async function handleFetch(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (path === "/") {
    if (request.method !== "GET") return json({ error: "Método no permitido." }, 405);
    return json({
      ok: true,
      service: "monigotes-server",
      version: 1,
      endpoints: {
        createRoom: "POST /api/rooms",
        roomSocket: "GET /api/rooms/:code/ws",
      },
    });
  }

  if (path === "/api/rooms" && request.method === "GET") {
    if (!env || !env.DIRECTORY) return json({ rooms: [] });
    const stub = env.DIRECTORY.get(env.DIRECTORY.idFromName("directory"));
    const res = await stub.fetch("https://directory/list");
    return json(await res.json());
  }
  if (path === "/api/rooms") {
    if (request.method !== "POST") return json({ error: "Método no permitido." }, 405);
    if (!env || !env.ROOMS) {
      return json({ error: "Servidor mal configurado: falta el binding ROOMS." }, 500);
    }
    /* Código aleatorio sin caracteres ambiguos; se comprueba que la
       sala no esté ocupada para no meter a nadie en una ajena. */
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = generateRoomCode();
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      let status;
      try {
        const res = await stub.fetch("https://room/internal/status");
        status = await res.json();
      } catch (e) {
        return json({ error: "No se pudo crear la sala. Inténtalo de nuevo." }, 502);
      }
      if (!status || !status.occupied) return json({ code });
    }
    return json({ error: "No se pudo crear la sala. Inténtalo de nuevo." }, 503);
  }

  const wsMatch = path.match(/^\/api\/rooms\/([^/]+)\/ws$/);
  if (wsMatch) {
    if (request.method !== "GET") return json({ error: "Método no permitido." }, 405);
    const code = normalizeRoomCode(decodeURIComponent(wsMatch[1]));
    if (!code) {
      return json({ error: "Código de sala no válido. Formato: MONI-XXXX." }, 400);
    }
    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return json({ error: "Se esperaba una conexión WebSocket." }, 426);
    }
    if (!env || !env.ROOMS) {
      return json({ error: "Servidor mal configurado: falta el binding ROOMS." }, 500);
    }
    const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
    const fwd = new Request(request, { headers: new Headers(request.headers) });
    fwd.headers.set("x-room-code", code);
    return stub.fetch(fwd);
  }

  return json({ error: "Ruta no encontrada." }, 404);
}

export default { fetch: handleFetch };

/* Una sala = un Durable Object (SQLite-backed, plan gratuito). */
export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.persistChain = Promise.resolve();
    this.logic = new RoomLogic({
      onChange: () => this.persist(),
      onEmpty: () => this.persist(),
    });
    /* Al despertar de hibernación: restaurar el lobby guardado y
       reenlazar los sockets que siguen vivos (attachment = playerId). */
    this.ready = ctx.blockConcurrencyWhile(async () => {
      let interrupted = false;
      try {
        const data = await ctx.storage.get("room");
        if (data) interrupted = this.logic.restore(data).interrupted;
      } catch (e) { /* sin estado guardado: sala nueva */ }
      for (const ws of ctx.getWebSockets()) {
        let playerId = null;
        try {
          const att = ws.deserializeAttachment();
          if (att && typeof att.playerId === "number") playerId = att.playerId;
        } catch (e) { /* attachment ilegible */ }
        this.logic.attach(ws, playerId);
      }
      this.logic.pruneDisconnected();
      if (interrupted) {
        this.logic.broadcast({
          t: "error",
          msg: "La partida se interrumpió (reinicio del servidor). Volvéis al lobby.",
        });
        this.logic.broadcastLobby();
      }
      this.persist();
    });
  }

  /* Guarda el lobby para hibernar; sala vacía = borrar el estado.
     Las escrituras se encadenan para que no se pisen entre sí.
     Solo se escribe en cambios de lobby, nunca por input/snapshot. */
  reportDirectory() {
    if (!this.env || !this.env.DIRECTORY || !this.code) return;
    const logic = this.logic;
    const host = [...logic.players.values()].find(p => p.id === logic.hostId);
    const info = {
      code: this.code,
      host: host ? host.name : "Monigote",
      players: [...logic.players.values()].filter(p => p.connected).length,
      state: logic.state,
      mode: logic.config.mode, mapIdx: logic.config.mapIdx,
      botCount: logic.config.botCount, lives: logic.config.lives,
      updated: Date.now(),
    };
    const stub = this.env.DIRECTORY.get(this.env.DIRECTORY.idFromName("directory"));
    stub.fetch("https://directory/report", { method: "POST", body: JSON.stringify(info) }).catch(() => {});
  }
  persist() {
    this.reportDirectory();
    const logic = this.logic;
    this.persistChain = this.persistChain.then(async () => {
      try {
        if (logic.players.size === 0) await this.ctx.storage.delete("room");
        else await this.ctx.storage.put("room", logic.serialize());
      } catch (e) { /* storage no disponible: la sala sigue en memoria */ }
    });
    return this.persistChain;
  }

  async fetch(request) {
    const codeHdr = request.headers.get("x-room-code");
    if (codeHdr) this.code = codeHdr;
    const url = new URL(request.url);
    if (url.pathname === "/internal/status") {
      return json(this.logic.status());
    }
    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return json({ error: "Se esperaba una conexión WebSocket." }, 426);
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server); // Hibernation API
    this.logic.attach(server);
    try {
      return new Response(null, { status: 101, webSocket: client });
    } catch (e) {
      /* Fuera de Cloudflare (tests en Node) Response no admite 101. */
      return { status: 101, webSocket: client };
    }
  }

  connFor(ws) {
    let conn = this.logic.connFor(ws);
    if (!conn) {
      let playerId = null;
      try {
        const att = ws.deserializeAttachment();
        if (att && typeof att.playerId === "number") playerId = att.playerId;
      } catch (e) { /* sin attachment */ }
      conn = this.logic.attach(ws, playerId);
    }
    return conn;
  }

  webSocketMessage(ws, message) {
    const conn = this.connFor(ws);
    this.logic.handleMessage(conn, message);
    if (conn.playerId !== null && typeof ws.serializeAttachment === "function") {
      try { ws.serializeAttachment({ playerId: conn.playerId }); } catch (e) { /* noop */ }
    }
  }
  webSocketClose(ws) {
    this.logic.handleClose(this.connFor(ws));
  }
  webSocketError(ws) {
    this.logic.handleClose(this.connFor(ws));
  }
}

/* Directorio de salas públicas: una sola instancia guarda las salas
   con jugadores y las lista; caducan a los 90 s sin reporte. */
export class Directory {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async fetch(request) {
    const url = new URL(request.url);
    const rooms = (await this.ctx.storage.get("rooms")) || {};
    const now = Date.now();
    for (const code of Object.keys(rooms)) {
      if (now - rooms[code].updated > 90000 || rooms[code].players < 1) delete rooms[code];
    }
    if (url.pathname === "/report" && request.method === "POST") {
      try {
        const info = JSON.parse(await request.text());
        if (info && info.code && info.players > 0) rooms[info.code] = info;
        else if (info && info.code) delete rooms[info.code];
      } catch (e) { /* reporte inválido */ }
      await this.ctx.storage.put("rooms", rooms);
      return json({ ok: true });
    }
    await this.ctx.storage.put("rooms", rooms);
    const list = Object.values(rooms).sort((a, b) => b.updated - a.updated).slice(0, 30);
    return json({ rooms: list });
  }
}
