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
    return stub.fetch(request);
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
  persist() {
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
