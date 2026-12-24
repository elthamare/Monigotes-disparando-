/* =====================================================================
   Monigotes disparando — net.js: salas con amigos (multijugador)
   =====================================================================
   Cliente de salas: crear sala, unirse con código (MONI-4821) o enlace
   (?sala=MONI-4821), lobby, compartir enlace, reconexión automática con
   token y envío de inputs a ~20 Hz. Sin dependencias, sin configurar
   nada por parte del jugador: nombre opcional (si no escribe ninguno se
   genera uno divertido, p. ej. «Monigote-482»).

   ---------------------------------------------------------------------
   CONTRATO CON game.js — objeto global `MonigotesGame`
   ---------------------------------------------------------------------
   net.js llama a estos métodos SI existen (todo va con try/catch: si
   faltan, el juego local sigue funcionando y net.js usa respaldos del
   DOM). Para la integración completa hay que implementar:

   OBLIGATORIOS para jugar en línea:
   - getSelection() -> { charIdx, mapIdx, mode, difficulty, name }
       Lo elegido en el menú. mode: "solo"|"duos";
       difficulty: "facil"|"normal"|"dificil". name puede ser "".
       (Respaldo si falta: tarjetas .selected del menú y campo de nombre.)
   - startOnlineMatch(config, youId, players, info)
       config = { mode, mapIdx, difficulty };
       players = [{id,name,charIdx,host,connected}];
       info = { code, isHost, resumed } (extra, se puede ignorar).
       Debe ocultar menú/lobby/fin, mostrar el HUD y preparar la vista
       para pintar snapshots. resumed=true si es una reconexión a mitad
       de partida (llegó un snap sin start previo).
   - applySnapshot(snap)
       snap tal cual llega del servidor:
       { t:"snap", time, circleR, entities, bullets, powerups, crate,
         terrainChanges, events, ended, winnerTeam }
       Se llama por cada snap recibido durante la partida.
   - onOnlineEnd(results, info)
       results tal cual lo manda el servidor;
       info = { code, youId, isHost, winnerTeam }.
       Debe mostrar la pantalla de fin #end (net.js ya muestra dentro
       el botón «Revancha con amigos» y oculta «Otra partida» mientras
       sigas en la sala).
   - showMenu()
       Volver al menú principal (net.js lo llama al salir de la sala o
       si la reconexión se rinde a mitad de partida).

   OPCIONALES:
   - backToLobby()
       net.js lo llama cuando llega un lobby tras el fin de partida
       (revancha aceptada): game.js debe salir de la pantalla de fin
       (S.screen="menu", ocultar #hud/#end). net.js muestra el panel.
   - isCharUnlocked(i) -> bool
       Para que el selector de monigote del lobby salte los bloqueados.
   - applyLobby(info)
       info = { code, youId, isHost, hostId, config, players }
       Por si game.js quiere reflejar la sala (p. ej. sincronizar la
       selección del menú). net.js ya pinta el panel de lobby y, al
       volver al lobby tras una revancha, oculta #end y #hud.
   - setOnlineStatus(msg, kind)
       kind: "info"|"ok"|"warn"|"error". Avisos en español ya pensados
       para el jugador. net.js además los pinta en #net-status,
       #lobby-status y #net-hud-status.
   - setSelection(partial)
       partial puede traer { charIdx }. net.js lo llama cuando el
       jugador cambia de monigote dentro del lobby, por si game.js
       quiere sincronizar la tarjeta del menú.

   LO QUE game.js DEBE LLAMAR de net.js:
   - MonigotesNet.sendInput({ mx, my, aim, firing, quick, dash })
       En cada frame/poll durante la partida en línea. mx,my en
       [-1,1]; aim = ángulo en radianes (o null si no apunta);
       firing/quick/dash booleanos (quick y dash son de un solo toque:
       net.js los encola para que no se pierdan con el límite de 20 Hz).
       Se aceptan alias moveX/moveY y aimAngle por comodidad.
   - Nada más: crear/unirse/compartir/empezar/revancha/salir ya están
     enganchados a los botones de index.html.
     OJO: mientras hay sala activa, net.js intercepta (captura) los
     clics de #btn-quit, #btn-again y #btn-menu para que no arranquen
     una partida local: ✕ y Menú = salir de la sala; Otra partida =
     revancha. En local esos botones quedan intactos.

   Nombres de monigotes/arenas para el lobby: se leen de
   MonigotesSim.CHARACTERS / MonigotesSim.MAPS si existen; si no, de las
   tarjetas ya pintadas en el menú (#chars/#maps).
   ===================================================================== */
"use strict";

/* =====================================================================
   ★★★  URL DEL SERVIDOR DE SALAS (Cloudflare)  ★★★
   Pon aquí la URL del Worker, sin barra final, p. ej.:
       const SERVER_URL = "https://monigotes-salas.TU-CUENTA.workers.dev";
   Déjala vacía ("") y el multijugador queda desactivado: los botones
   de sala avisan «El multijugador aún no está activado» y el juego
   local funciona igual que siempre.
   (Para pruebas se puede fijar window.MONIGOTES_SERVER_URL antes de
   cargar net.js; si está definido, manda sobre esta constante.)
   ===================================================================== */
const SERVER_URL =
  (typeof globalThis !== "undefined" && globalThis.MONIGOTES_SERVER_URL) ||
  "https://monigotes-server.elthamare.workers.dev";

(function () {
  /* ---------------- Constantes y estado ---------------- */
  const INPUT_INTERVAL_MS = 50;      // ~20 Hz
  const INPUT_HEARTBEAT_MS = 250;    // reenviar aunque no cambie
  const PING_INTERVAL_MS = 15000;
  const PONG_TIMEOUT_MS = 40000;
  const FETCH_TIMEOUT_MS = 10000;
  const MAX_RECONNECT = 12;          // tras haber entrado alguna vez
  const MAX_RECONNECT_NEW = 5;       // sin haber entrado (código mal, etc.)
  const NOT_READY_MSG =
    "El multijugador aún no está activado. Mientras tanto, puedes jugar solo ▶";

  const state = {
    phase: "idle", // idle|connecting|lobby|playing|ended|reconnecting|error
    code: null,
    youId: null,
    isHost: false,
    hostId: null,
    players: [],
    config: { mode: "solo", mapIdx: 0, difficulty: "normal", botCount: null, lives: 1 },
    charIdx: 0,
    name: "",
    connected: false,
    serverConfigured: isConfigured(),
    lastError: null,
  };

  let ws = null;
  let intentionalClose = false;
  let everWelcomed = false;
  let reconnectAttempts = 0;
  let reconnectTimer = null;
  let pingTimer = null;
  let lastMessageAt = 0;
  let pendingInitialConfig = false; // el anfitrión manda su config al entrar
  let joinSettle = null;            // resolve de la promesa de conexión
  let inited = false;
  let leaving = false;
  let autoName = null;

  /* Input: último enviado, pendiente por el límite de 20 Hz y toques
     únicos (quick/dash) encolados para que no se pierdan. */
  let lastInputJson = null;
  let lastInputAt = 0;
  let pendingInput = null;
  let pendingQuick = false;
  let pendingDash = false, pendingDashX = 0, pendingDashY = 0;
  let inputTimer = null;

  /* ---------------- Utilidades ---------------- */
  function $(id) {
    return typeof document !== "undefined" ? document.getElementById(id) : null;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function isConfigured() { return /^(https?|wss?):\/\/.+/i.test(String(SERVER_URL).trim()); }
  function httpBase() {
    return String(SERVER_URL).trim().replace(/\/+$/, "")
      .replace(/^ws:\/\//i, "http://").replace(/^wss:\/\//i, "https://");
  }
  function wsBase() {
    return httpBase().replace(/^http:\/\//i, "ws://").replace(/^https:\/\//i, "wss://");
  }
  function game() {
    return (typeof globalThis !== "undefined" && globalThis.MonigotesGame) || null;
  }
  function callGame(method) {
    const g = game();
    if (!g || typeof g[method] !== "function") return undefined;
    try { return g[method].apply(g, Array.prototype.slice.call(arguments, 1)); }
    catch (e) { return undefined; }
  }
  const store = {
    get(area, key) {
      try { return globalThis[area] ? globalThis[area].getItem(key) : null; }
      catch (e) { return null; }
    },
    set(area, key, value) {
      try { if (globalThis[area]) globalThis[area].setItem(key, value); } catch (e) { /* nada */ }
    },
    del(area, key) {
      try { if (globalThis[area]) globalThis[area].removeItem(key); } catch (e) { /* nada */ }
    },
  };

  /* Acepta "MONI-4821", "moni4821", "4821" y hasta el enlace entero
     pegado. Devuelve "MONI-4821" o null si no parece un código. */
  function normalizeCode(raw) {
    if (raw == null) return null;
    let s = String(raw).trim();
    const fromUrl = s.match(/[?&]sala=([^&#\s]+)/i);
    if (fromUrl) { try { s = decodeURIComponent(fromUrl[1]); } catch (e) { s = fromUrl[1]; } }
    s = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (/^\d{4,8}$/.test(s)) s = "MONI" + s;
    const m = s.match(/^MONI([A-Z0-9]{4,8})$/);
    return m ? "MONI-" + m[1] : null;
  }
  function roomLink(code, baseHref) {
    const href = baseHref ||
      (typeof location !== "undefined" ? location.href : "");
    const clean = String(href).split("#")[0].split("?")[0];
    return clean + "?sala=" + encodeURIComponent(code);
  }
  function sanitizeName(raw) {
    return String(raw == null ? "" : raw).replace(/\s+/g, " ").trim().slice(0, 16);
  }
  function funnyName() {
    if (autoName) return autoName;
    autoName = store.get("sessionStorage", "monigotes:autoName");
    if (!autoName) {
      const bases = ["Monigote", "Monigote", "Pistolero", "Cactus", "Robotín",
                     "Ninja", "Pirata", "Vaquero", "Astronauta", "Mago"];
      const base = bases[Math.floor(Math.random() * bases.length)];
      autoName = base + "-" + (100 + Math.floor(Math.random() * 900));
      store.set("sessionStorage", "monigotes:autoName", autoName);
    }
    return autoName;
  }
  function playerName() {
    const input = $("player-name");
    const typed = sanitizeName(input && input.value);
    if (typed) return typed;
    const sel = callGame("getSelection");
    const fromGame = sanitizeName(sel && sel.name);
    return fromGame || funnyName();
  }

  /* Selección actual: primero game.js, respaldo leyendo el menú. */
  function selection() {
    const sel = callGame("getSelection") || {};
    const domIdx = (wrapId) => {
      const wrap = $(wrapId);
      if (!wrap) return 0;
      const cards = wrap.querySelectorAll(".card");
      for (let i = 0; i < cards.length; i++) {
        if (cards[i].classList.contains("selected")) return i;
      }
      return 0;
    };
    const modeBtn = typeof document !== "undefined"
      ? document.querySelector(".mode.selected") : null;
    const diffBtn = typeof document !== "undefined"
      ? document.querySelector("[data-difficulty].selected") : null;
    const mode = sel.mode === "duos" || sel.mode === "solo" ? sel.mode
      : (modeBtn && modeBtn.dataset.mode) || "solo";
    const difficulty = ["facil", "normal", "dificil"].includes(sel.difficulty)
      ? sel.difficulty
      : (diffBtn && diffBtn.dataset.difficulty) || "normal";
    return {
      charIdx: Number.isInteger(sel.charIdx) ? sel.charIdx : domIdx("chars"),
      mapIdx: Number.isInteger(sel.mapIdx) ? sel.mapIdx : domIdx("maps"),
      mode, difficulty,
      name: playerName(),
    };
  }
  function catalogNames(kind) {
    const sim = (typeof globalThis !== "undefined" && globalThis.MonigotesSim) || null;
    const list = sim && (kind === "char" ? sim.CHARACTERS : sim.MAPS);
    if (Array.isArray(list) && list.length) {
      return list.map((x, i) => (x && x.name) || ((kind === "char" ? "Monigote " : "Arena ") + (i + 1)));
    }
    const wrap = $(kind === "char" ? "chars" : "maps");
    if (wrap) {
      const names = [];
      wrap.querySelectorAll(".card .name").forEach((el) => names.push(el.textContent.trim()));
      if (names.length) return names;
    }
    return kind === "char"
      ? ["El Vaquero", "Robo-Tanque", "Ninja Veloz", "La Astronauta",
         "La Pirata", "El Mago", "La Caballera", "El Cavernícola"]
      : ["Cañón del Desierto", "Estación Orbital", "Templo de Bambú", "Base Lunar",
         "Isla del Tesoro", "Bosque Encantado", "Castillo del Reino", "Cueva Volcánica"];
  }
  function charLocked(i) {
    const g = game();
    if (g && typeof g.isCharUnlocked === "function") {
      try { return !g.isCharUnlocked(i); } catch (e) { /* respaldo DOM */ }
    }
    const wrap = $("chars");
    if (!wrap) return false;
    const card = wrap.querySelectorAll(".card")[i];
    return !!(card && card.classList.contains("locked"));
  }

  /* ---------------- Avisos al jugador ---------------- */
  let hudStatusTimer = null;
  function status(msg, kind) {
    kind = kind || "info";
    state.lastError = kind === "error" ? msg : state.lastError;
    for (const id of ["net-status", "lobby-status"]) {
      const el = $(id);
      if (el) { el.textContent = msg || ""; el.dataset.kind = kind; }
    }
    const hud = $("net-hud-status");
    if (hud) {
      const show = !!msg && (state.phase === "playing" || state.phase === "reconnecting");
      hud.textContent = msg || "";
      hud.dataset.kind = kind;
      hud.classList.toggle("hidden", !show);
      if (hudStatusTimer) clearTimeout(hudStatusTimer);
      if (show && kind !== "warn" && kind !== "error") {
        hudStatusTimer = setTimeout(() => hud.classList.add("hidden"), 3500);
      }
    }
    callGame("setOnlineStatus", msg, kind);
  }

  /* ---------------- Lobby (DOM) ---------------- */
  function setBusy(busy) {
    for (const id of ["btn-create-room", "btn-join-room"]) {
      const el = $(id);
      if (el) el.disabled = !!busy;
    }
  }
  function renderLobby() {
    const codeEl = $("lobby-code");
    if (codeEl) codeEl.textContent = state.code || "MONI-0000";

    const title = $("lobby-players-title");
    if (title) title.textContent = "Jugadores (" + state.players.length + ")";
    const list = $("lobby-players");
    if (list) {
      list.textContent = "";
      const chars = catalogNames("char");
      const ordered = state.players.slice().sort((a, b) =>
        (b.host ? 1 : 0) - (a.host ? 1 : 0));
      if (!ordered.length) {
        const li = document.createElement("li");
        li.className = "lobby-player lobby-player-empty";
        li.textContent = "Esperando jugadores… comparte el enlace 📲";
        list.appendChild(li);
      }
      for (const p of ordered) {
        const li = document.createElement("li");
        li.className = "lobby-player" +
          (p.id === state.youId ? " is-you" : "") +
          (p.connected === false ? " is-offline" : "");
        const who = document.createElement("span");
        who.className = "lobby-player-name";
        who.textContent = (p.host ? "👑 " : "🎮 ") + (p.name || "Monigote") +
          (p.id === state.youId ? " (tú)" : "");
        const what = document.createElement("span");
        what.className = "lobby-player-char";
        what.textContent = p.connected === false
          ? "📴 reconectando…"
          : (chars[p.charIdx] || "Monigote") + (p.host ? "" : p.ready ? " · ✅ listo" : " · ⏳ sin listo");
        li.appendChild(who);
        li.appendChild(what);
        list.appendChild(li);
      }
    }

    const chars = catalogNames("char"), maps = catalogNames("map");
    const charName = $("lobby-char-name");
    if (charName) charName.textContent = chars[state.charIdx] || "Monigote";
    const mapName = $("lobby-map-name");
    if (mapName) mapName.textContent = maps[state.config.mapIdx] || "Arena";

    const host = state.isHost;
    for (const id of ["btn-map-prev", "btn-map-next"]) {
      const el = $(id);
      if (el) el.disabled = !host;
    }
    if (typeof document !== "undefined") {
      document.querySelectorAll("[data-lobby-mode]").forEach((b) => {
        b.classList.toggle("selected", b.dataset.lobbyMode === state.config.mode);
        b.disabled = !host;
      });
      document.querySelectorAll("[data-lobby-difficulty]").forEach((b) => {
        b.classList.toggle("selected", b.dataset.lobbyDifficulty === state.config.difficulty);
        b.disabled = !host;
      });
    }
    const botsName = $("lobby-bots-name");
    if (botsName) botsName.textContent = state.config.botCount === null ? "Rellenar" : String(state.config.botCount);
    const livesName = $("lobby-lives-name");
    if (livesName) livesName.textContent = String(state.config.lives || 1);
    for (const id of ["btn-bots-prev", "btn-bots-next", "btn-lives-prev", "btn-lives-next"]) {
      const el = $(id); if (el) el.disabled = !host;
    }
    const note = $("lobby-host-note");
    if (note) {
      note.textContent = host
        ? "Eres el anfitrión 👑 Elige arena y modo y pulsa Empezar: los huecos los rellenan bots."
        : "La arena y el modo los elige el anfitrión 👑 Tú elige tu monigote y espera a que empiece.";
    }
    const me = state.players.find((p) => p.id === state.youId);
    const readyBtn = $("btn-ready-room");
    if (readyBtn) {
      readyBtn.classList.toggle("hidden", host);
      readyBtn.textContent = me && me.ready ? "✅ ¡Listo! (toca para cancelar)" : "✅ ¡Listo!";
      readyBtn.disabled = !state.connected;
    }
    const waiting = state.players.filter((p) => p.connected !== false && !p.host && !p.ready);
    const startBtn = $("btn-start-room");
    if (startBtn) {
      startBtn.classList.toggle("hidden", !host);
      startBtn.disabled = !state.connected || waiting.length > 0;
      startBtn.textContent = waiting.length
        ? "⏳ Esperando a " + waiting.map((p) => p.name).join(", ")
        : "▶ ¡Empezar partida!";
    }
  }
  function showLobby() {
    const lobby = $("lobby");
    if (lobby) lobby.classList.remove("hidden");
    const end = $("end"); if (end) end.classList.add("hidden");
    const hud = $("hud"); if (hud) hud.classList.add("hidden");
    renderLobby();
  }
  function hideLobby() {
    const lobby = $("lobby");
    if (lobby) lobby.classList.add("hidden");
  }
  function syncEndButtons(online) {
    const again = $("btn-again"), rematchBtn = $("btn-rematch"), note = $("end-online-note");
    if (again) again.classList.toggle("hidden", !!online);
    if (rematchBtn) { rematchBtn.classList.toggle("hidden", !online); rematchBtn.disabled = false; }
    if (note) {
      note.classList.toggle("hidden", !online);
      if (online) {
        note.textContent = "Sigues en la sala " + (state.code || "") +
          " con tus amigos 👥 Pide revancha o sal al menú.";
      }
    }
  }
  function setUrlCode(code) {
    try {
      const url = new URL(location.href);
      if (code) url.searchParams.set("sala", code);
      else url.searchParams.delete("sala");
      history.replaceState(null, "", url.toString());
    } catch (e) { /* file:// u otros: sin URL bonita, no pasa nada */ }
  }

  /* ---------------- WebSocket ---------------- */
  function send(obj) {
    if (!ws || ws.readyState !== 1) return false; // 1 = OPEN
    try { ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }
  function settleJoin(ok) {
    if (joinSettle) { const r = joinSettle; joinSettle = null; r(ok); }
  }
  function clearTimers() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    if (inputTimer) { clearTimeout(inputTimer); inputTimer = null; }
  }
  function startPing() {
    if (pingTimer) clearInterval(pingTimer);
    lastMessageAt = Date.now();
    pingTimer = setInterval(() => {
      if (!ws || ws.readyState !== 1) return;
      if (Date.now() - lastMessageAt > PONG_TIMEOUT_MS) {
        try { ws.close(); } catch (e) { /* el onclose reconecta */ }
        return;
      }
      send({ t: "ping" });
    }, PING_INTERVAL_MS);
  }

  function connect(code) {
    return new Promise((resolve) => {
      joinSettle = resolve;
      state.code = code;
      state.phase = reconnectAttempts > 0 ? "reconnecting" : "connecting";
      setBusy(true);
      status(reconnectAttempts > 0
        ? "Reconectando con la sala " + code + "… 📶"
        : "Entrando en la sala " + code + "…", "info");

      let socket;
      try {
        socket = new WebSocket(wsBase() + "/api/rooms/" + encodeURIComponent(code) + "/ws");
      } catch (e) {
        onSocketDown(code);
        return;
      }
      ws = socket;
      socket.onopen = () => {
        if (ws !== socket) return;
        state.connected = true;
        startPing();
        const token = store.get("sessionStorage", "monigotes:token:" + code);
        const join = { t: "join", name: state.name || playerName(), charIdx: state.charIdx };
        if (token) join.token = token;
        send(join);
      };
      socket.onmessage = (ev) => {
        if (ws !== socket) return;
        lastMessageAt = Date.now();
        let msg = null;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (msg && typeof msg.t === "string") handleMessage(msg);
      };
      socket.onclose = () => {
        if (ws !== socket) return;
        ws = null;
        state.connected = false;
        if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
        if (!intentionalClose) onSocketDown(code);
      };
      socket.onerror = () => { /* onclose viene detrás y decide */ };
    });
  }

  function onSocketDown(code) {
    settleJoin(false);
    if (intentionalClose || !state.code) return;
    reconnectAttempts++;
    const limit = everWelcomed ? MAX_RECONNECT : MAX_RECONNECT_NEW;
    if (reconnectAttempts > limit) {
      giveUp(code);
      return;
    }
    state.phase = "reconnecting";
    renderLobby();
    status("Se cortó la conexión… reconectando (intento " + reconnectAttempts + ") 📶", "warn");
    const delay = Math.min(15000, 1000 * Math.pow(2, reconnectAttempts - 1)) +
      Math.floor(Math.random() * 250);
    reconnectTimer = setTimeout(() => { if (!intentionalClose && state.code) connect(code); }, delay);
  }

  function giveUp(code) {
    const wasPlaying = state.phase === "playing" || state.phase === "reconnecting";
    clearTimers();
    store.del("sessionStorage", "monigotes:lastRoom");
    state.phase = "error";
    state.connected = false;
    setBusy(false);
    hideLobby();
    syncEndButtons(false);
    const joinInput = $("join-code");
    if (joinInput && code) joinInput.value = code;
    status(everWelcomed
      ? "No he podido reconectar con la sala " + code + ". Comprueba tu conexión y vuelve a unirte con el código."
      : "No he podido entrar en la sala " + code + ". Revisa el código o pide otro enlace a tu amigo.",
      "error");
    if (wasPlaying) callGame("showMenu");
    state.code = null;
    everWelcomed = false;
    reconnectAttempts = 0;
  }

  function fatalRoomError(msg) {
    intentionalClose = true;
    clearTimers();
    if (ws) { try { ws.close(); } catch (e) { /* nada */ } ws = null; }
    if (state.code) store.del("sessionStorage", "monigotes:token:" + state.code);
    store.del("sessionStorage", "monigotes:lastRoom");
    state.phase = "idle";
    state.connected = false;
    state.code = null;
    everWelcomed = false;
    reconnectAttempts = 0;
    setBusy(false);
    hideLobby();
    syncEndButtons(false);
    setUrlCode(null);
    status(msg, "error");
    settleJoin(false);
  }

  function handleMessage(msg) {
    switch (msg.t) {
      case "welcome": {
        state.youId = msg.id != null ? msg.id : state.youId;
        state.isHost = !!msg.host;
        if (state.isHost) state.hostId = state.youId;
        everWelcomed = true;
        reconnectAttempts = 0;
        state.connected = true;
        if (msg.token && state.code) {
          store.set("sessionStorage", "monigotes:token:" + state.code, String(msg.token));
        }
        if (state.code) {
          store.set("sessionStorage", "monigotes:lastRoom", state.code);
          setUrlCode(state.code);
        }
        if (state.phase !== "playing" && state.phase !== "ended") state.phase = "lobby";
        setBusy(false);
        if (pendingInitialConfig && state.isHost) {
          pendingInitialConfig = false;
          send({ t: "config", mode: state.config.mode,
                 mapIdx: state.config.mapIdx, difficulty: state.config.difficulty,
                 botCount: state.config.botCount, lives: state.config.lives });
        }
        if (state.phase === "lobby") {
          showLobby();
          status("¡Dentro! Comparte el enlace y a esperar a tus amigos 👥", "ok");
        } else {
          status("Conexión recuperada 📶", "ok");
        }
        settleJoin(true);
        break;
      }
      case "lobby": {
        if (Array.isArray(msg.players)) state.players = msg.players;
        if (msg.config) {
          state.config = {
            mode: msg.config.mode === "duos" ? "duos" : "solo",
            mapIdx: Number.isInteger(msg.config.mapIdx) ? msg.config.mapIdx : state.config.mapIdx,
            difficulty: ["facil", "normal", "dificil"].includes(msg.config.difficulty)
              ? msg.config.difficulty : state.config.difficulty,
            botCount: msg.config.botCount === null || Number.isInteger(msg.config.botCount)
              ? msg.config.botCount : state.config.botCount,
            lives: Number.isInteger(msg.config.lives) ? msg.config.lives : state.config.lives,
          };
        }
        if (msg.hostId != null) state.hostId = msg.hostId;
        const me = state.players.find((p) => p.id === state.youId);
        if (me) {
          state.isHost = !!me.host || state.hostId === state.youId;
          if (Number.isInteger(me.charIdx)) state.charIdx = me.charIdx;
        } else if (state.hostId != null) {
          state.isHost = state.hostId === state.youId;
        }
        const backToLobby = state.phase === "ended";
        if (state.phase !== "playing") {
          state.phase = "lobby";
          if (backToLobby) callGame("backToLobby");
          showLobby();
          if (backToLobby) status("De vuelta en la sala. ¡Otra ronda cuando queráis! 👥", "ok");
        } else {
          renderLobby();
        }
        callGame("applyLobby", {
          code: state.code, youId: state.youId, isHost: state.isHost,
          hostId: state.hostId, config: state.config, players: state.players,
        });
        break;
      }
      case "start": {
        if (msg.you != null) state.youId = msg.you;
        if (msg.config) {
          state.config = {
            mode: msg.config.mode === "duos" ? "duos" : "solo",
            mapIdx: Number.isInteger(msg.config.mapIdx) ? msg.config.mapIdx : state.config.mapIdx,
            difficulty: ["facil", "normal", "dificil"].includes(msg.config.difficulty)
              ? msg.config.difficulty : state.config.difficulty,
            botCount: msg.config.botCount === null || Number.isInteger(msg.config.botCount)
              ? msg.config.botCount : state.config.botCount,
            lives: Number.isInteger(msg.config.lives) ? msg.config.lives : state.config.lives,
          };
        }
        if (Array.isArray(msg.players)) state.players = msg.players;
        beginOnlineMatch(false);
        break;
      }
      case "snap": {
        if (state.phase !== "playing") beginOnlineMatch(true); // reconexión a mitad
        callGame("applySnapshot", msg);
        break;
      }
      case "end": {
        state.phase = "ended";
        syncEndButtons(true);
        callGame("onOnlineEnd", msg.results, {
          code: state.code, youId: state.youId, isHost: state.isHost,
          winnerTeam: msg.winnerTeam,
        });
        if (!(game() && typeof game().onOnlineEnd === "function")) {
          /* Respaldo sin integración en game.js: fin genérico. */
          const hud = $("hud"); if (hud) hud.classList.add("hidden");
          const end = $("end"); if (end) end.classList.remove("hidden");
          const title = $("end-title"); if (title) title.textContent = "🏁 ¡Fin de la partida!";
          const stats = $("end-stats");
          if (stats) stats.textContent = "Pide revancha o sal al menú.";
        }
        status("Partida terminada. ¿Revancha? ↻", "ok");
        break;
      }
      case "error": {
        const raw = String(msg.msg || "");
        const fatal = /no existe|not found|llena|full|inv[aá]lid|no such|desconocida/i.test(raw);
        const friendly = /llena|full/i.test(raw)
          ? "Esa sala está llena 😅 Pide a tu amigo que cree otra o espera a que se vacíe."
          : /no existe|not found|no such|desconocida/i.test(raw)
            ? "Esa sala no existe. Revisa el código: es tipo MONI-4821."
            : raw || "Algo ha fallado en la sala. Inténtalo otra vez.";
        if (fatal) fatalRoomError(friendly);
        else status(friendly, "error");
        break;
      }
      case "pong":
        break;
      default:
        break; // mensajes futuros: ignorar sin romper
    }
  }

  function beginOnlineMatch(resumed) {
    state.phase = "playing";
    lastInputJson = null;
    pendingInput = null;
    pendingQuick = pendingDash = false;
    hideLobby();
    const menu = $("menu"); if (menu) menu.classList.add("hidden");
    const end = $("end"); if (end) end.classList.add("hidden");
    syncEndButtons(false);
    const g = game();
    if (g && typeof g.startOnlineMatch === "function") {
      callGame("startOnlineMatch", state.config, state.youId, state.players,
        { code: state.code, isHost: state.isHost, resumed: !!resumed });
    } else {
      const hud = $("hud"); if (hud) hud.classList.remove("hidden");
      status("¡Partida en línea empezada! 👥", "ok");
    }
  }

  /* ---------------- API pública ---------------- */
  function notReady() {
    status(NOT_READY_MSG, "warn");
    return Promise.resolve(false);
  }
  function prepareJoin() {
    const sel = selection();
    state.charIdx = sel.charIdx;
    state.name = sel.name;
    const nameInput = $("player-name");
    if (nameInput && sanitizeName(nameInput.value)) {
      store.set("localStorage", "monigotes:name", sanitizeName(nameInput.value));
    }
    return sel;
  }

  async function createRoom() {
    if (!isConfigured()) return notReady();
    if (state.code && state.phase !== "idle" && state.phase !== "error") {
      status("Ya estás en la sala " + state.code + " 👥", "info");
      showLobby();
      return true;
    }
    const sel = prepareJoin();
    state.config = { mode: sel.mode, mapIdx: sel.mapIdx, difficulty: sel.difficulty, botCount: null, lives: 1 };
    setBusy(true);
    status("Creando tu sala…", "info");
    let code = null;
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS) : null;
    try {
      const res = await fetch(httpBase() + "/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: sel.name, charIdx: sel.charIdx, config: state.config }),
        signal: ctrl ? ctrl.signal : undefined,
      });
      if (!res.ok) throw new Error("http " + res.status);
      const data = await res.json();
      code = normalizeCode(data && data.code);
      if (!code) throw new Error("sin código");
    } catch (e) {
      setBusy(false);
      status("No he podido crear la sala. Comprueba tu conexión e inténtalo otra vez 📶", "error");
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
    intentionalClose = false;
    everWelcomed = false;
    reconnectAttempts = 0;
    pendingInitialConfig = true;
    return connect(code);
  }

  function joinRoom(rawCode) {
    if (!isConfigured()) return notReady();
    const code = normalizeCode(rawCode);
    if (!code) {
      status("Ese código no parece válido. Es tipo MONI-4821: revísalo y prueba otra vez.", "error");
      const input = $("join-code");
      if (input) input.focus();
      return Promise.resolve(false);
    }
    if (state.code === code && state.phase !== "idle" && state.phase !== "error") {
      if (state.phase === "lobby") showLobby();
      return Promise.resolve(true);
    }
    if (state.code) leave(true); // salir de la anterior sin ruido
    prepareJoin();
    intentionalClose = false;
    everWelcomed = false;
    reconnectAttempts = 0;
    pendingInitialConfig = false;
    return connect(code);
  }

  function leave(silent) {
    if (leaving) return; // showMenu()->toMenu() puede volver a llamar a leave()
    leaving = true;
    try { leaveInner(silent); } finally { leaving = false; }
  }
  function leaveInner(silent) {
    const wasOnline = !!state.code || state.phase === "playing" || state.phase === "ended";
    intentionalClose = true;
    clearTimers();
    settleJoin(false);
    if (ws) { try { ws.close(); } catch (e) { /* nada */ } ws = null; }
    if (state.code) store.del("sessionStorage", "monigotes:token:" + state.code);
    store.del("sessionStorage", "monigotes:lastRoom");
    state.phase = "idle";
    state.code = null;
    state.youId = null;
    state.isHost = false;
    state.hostId = null;
    state.players = [];
    state.connected = false;
    everWelcomed = false;
    reconnectAttempts = 0;
    pendingInitialConfig = false;
    setBusy(false);
    hideLobby();
    syncEndButtons(false);
    setUrlCode(null);
    if (!silent) {
      status(isConfigured() ? "" : NOT_READY_MSG, "info");
      if (wasOnline) callGame("showMenu");
      const menu = $("menu");
      if (menu && !(game() && typeof game().showMenu === "function")) {
        menu.classList.remove("hidden");
        const hud = $("hud"); if (hud) hud.classList.add("hidden");
        const end = $("end"); if (end) end.classList.add("hidden");
      }
    }
  }

  function setChar(i) {
    if (!Number.isInteger(i)) return;
    const names = catalogNames("char");
    state.charIdx = ((i % names.length) + names.length) % names.length;
    renderLobby();
    callGame("setSelection", { charIdx: state.charIdx });
    if (state.code) send({ t: "char", charIdx: state.charIdx });
  }
  function cycleChar(dir) {
    const names = catalogNames("char");
    let i = state.charIdx;
    for (let n = 0; n < names.length; n++) {
      i = ((i + dir) % names.length + names.length) % names.length;
      if (!charLocked(i)) break;
    }
    setChar(i);
  }
  function setConfig(partial) {
    if (!partial || typeof partial !== "object") return;
    if (partial.mode === "solo" || partial.mode === "duos") state.config.mode = partial.mode;
    if (Number.isInteger(partial.mapIdx)) {
      const maps = catalogNames("map");
      state.config.mapIdx = ((partial.mapIdx % maps.length) + maps.length) % maps.length;
    }
    if (["facil", "normal", "dificil"].includes(partial.difficulty)) {
      state.config.difficulty = partial.difficulty;
    }
    if (partial.botCount === null || Number.isInteger(partial.botCount)) {
      state.config.botCount = partial.botCount === null ? null
        : Math.max(0, Math.min(14, partial.botCount));
    }
    if (Number.isInteger(partial.lives)) {
      state.config.lives = Math.max(1, Math.min(9, partial.lives));
    }
    renderLobby();
    if (state.code && state.isHost) {
      send({ t: "config", mode: state.config.mode,
             mapIdx: state.config.mapIdx, difficulty: state.config.difficulty,
             botCount: state.config.botCount, lives: state.config.lives });
    }
  }
  function startMatch() {
    if (!state.code) { status("Primero crea una sala o únete a una 👥", "warn"); return false; }
    if (!state.isHost) {
      status("Solo el anfitrión puede empezar la partida 👑", "warn");
      return false;
    }
    if (!send({ t: "start" })) {
      status("Sin conexión con la sala… espera a que reconecte 📶", "warn");
      return false;
    }
    status("¡Empezando! Los huecos los rellenan bots 🤖", "ok");
    return true;
  }
  function rematch() {
    if (!state.code) { status("Ya no estás en ninguna sala 👥", "warn"); return false; }
    if (!send({ t: "rematch" })) {
      status("Sin conexión con la sala… espera a que reconecte 📶", "warn");
      return false;
    }
    const btn = $("btn-rematch");
    if (btn) btn.disabled = true;
    const note = $("end-online-note");
    if (note) note.textContent = "Revancha pedida ↻ Esperando a tus amigos…";
    status("Revancha pedida ↻ Esperando a tus amigos…", "info");
    return true;
  }

  function copyText(text) {
    if (typeof navigator !== "undefined" && navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => copyFallback(text));
    }
    return Promise.resolve(copyFallback(text));
  }
  function copyFallback(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  async function shareRoom() {
    if (!state.code) {
      status("Primero crea una sala y luego comparte el enlace 👥", "warn");
      return false;
    }
    const url = roomLink(state.code);
    const text = "¡Ven a jugar a Monigotes disparando conmigo! 🔫 " +
      "Entra en mi sala " + state.code + ":";
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Monigotes disparando", text, url });
        status("¡Enlace compartido! A esperar a tus amigos 👥", "ok");
        return true;
      } catch (e) {
        if (e && e.name === "AbortError") return false; // canceló: sin ruido
        /* si compartir falla, copiamos */
      }
    }
    const copied = await copyText(url);
    status(copied
      ? "¡Enlace copiado! 📲 Pégalo en WhatsApp o donde quieras."
      : "Copia este enlace y mándaselo a tus amigos: " + url,
      copied ? "ok" : "warn");
    return copied;
  }

  /* Inputs a ~20 Hz: solo si cambian, con latido cada 250 ms.
     quick/dash se encolan y salen en el siguiente envío (o ya, si toca). */
  function sendInput(input) {
    if (!input || state.phase !== "playing" || !state.connected) return false;
    if (input.quick) pendingQuick = true;
    if (input.dash) { pendingDash = true; pendingDashX = input.dashX || 0; pendingDashY = input.dashY || 0; }
    pendingInput = {
      mx: clamp(Number(input.mx != null ? input.mx : input.moveX) || 0, -1, 1),
      my: clamp(Number(input.my != null ? input.my : input.moveY) || 0, -1, 1),
      aim: (input.aim != null ? input.aim : input.aimAngle) == null
        ? null : Number(input.aim != null ? input.aim : input.aimAngle),
      firing: !!input.firing,
    };
    if (pendingInput.aim != null && !isFinite(pendingInput.aim)) pendingInput.aim = null;
    const now = Date.now();
    const edge = pendingQuick || pendingDash;
    if (now - lastInputAt >= INPUT_INTERVAL_MS || (edge && now - lastInputAt >= 16)) {
      return flushInput(now);
    }
    if (!inputTimer) {
      inputTimer = setTimeout(() => {
        inputTimer = null;
        flushInput(Date.now());
      }, INPUT_INTERVAL_MS - (now - lastInputAt));
    }
    return true; // encolado
  }
  function flushInput(now) {
    if (!pendingInput) return false;
    const body = {
      t: "input",
      mx: Math.round(pendingInput.mx * 1000) / 1000,
      my: Math.round(pendingInput.my * 1000) / 1000,
      aim: pendingInput.aim == null ? null : Math.round(pendingInput.aim * 10000) / 10000,
      firing: pendingInput.firing,
      quick: pendingQuick,
      dash: pendingDash, dashX: pendingDashX, dashY: pendingDashY,
    };
    const json = JSON.stringify(body);
    const changed = json !== lastInputJson;
    if (!changed && now - lastInputAt < INPUT_HEARTBEAT_MS) return false;
    if (!send(body)) return false;
    lastInputJson = json;
    lastInputAt = now;
    pendingQuick = pendingDash = false;
    return true;
  }

  async function refreshRooms() {
    const list = $("rooms-list");
    if (!list || !isConfigured()) return;
    try {
      const res = await fetch(httpBase() + "/api/rooms");
      const data = await res.json();
      const rooms = (data && data.rooms) || [];
      list.textContent = "";
      if (!rooms.length) {
        const li = document.createElement("li");
        li.className = "room-empty";
        li.textContent = "No hay salas ahora. Crea una y aparecerá aquí 👥";
        list.appendChild(li);
        return;
      }
      const maps = catalogNames("map");
      for (const room of rooms) {
        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button"; btn.className = "room-item";
        btn.textContent = "👑 " + (room.host || "Monigote") + " · " + room.players + " jugador" + (room.players === 1 ? "" : "es") +
          " · " + (maps[room.mapIdx] || "Arena") + " · " + (room.mode === "duos" ? "Dúos" : "Solo") +
          (room.state === "playing" ? " · ▶ en partida (puedes entrar)" : " · en espera") +
          " · " + room.code;
        btn.addEventListener("click", () => joinRoom(room.code));
        li.appendChild(btn);
        list.appendChild(li);
      }
    } catch (e) {
      list.innerHTML = "<li class='room-empty'>No se pudieron cargar las salas.</li>";
    }
  }

  /* ---------------- Enganche con la interfaz ---------------- */
  function bindUI() {
    const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
    on("btn-create-room", "click", () => { createRoom(); });
    on("btn-join-room", "click", () => {
      const input = $("join-code");
      joinRoom(input && input.value);
    });
    on("join-code", "keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); joinRoom(ev.target.value); }
    });
    on("join-code", "blur", (ev) => {
      const code = normalizeCode(ev.target.value);
      if (code) ev.target.value = code;
    });
    on("player-name", "change", (ev) => {
      const name = sanitizeName(ev.target.value);
      ev.target.value = name;
      if (name) store.set("localStorage", "monigotes:name", name);
      else store.del("localStorage", "monigotes:name");
    });
    on("lobby-code", "click", async () => {
      if (!state.code) return;
      const ok = await copyText(state.code);
      status(ok ? "Código " + state.code + " copiado 📋" : "Tu código es " + state.code,
             ok ? "ok" : "info");
    });
    on("btn-share-room", "click", () => { shareRoom(); });
    on("btn-leave-room", "click", () => { leave(); });
    on("btn-start-room", "click", () => { startMatch(); });
    on("btn-ready-room", "click", () => {
      const me = state.players.find((p) => p.id === state.youId);
      send({ t: "ready", ready: !(me && me.ready) });
    });
    on("btn-rematch", "click", () => { rematch(); });
    on("btn-char-prev", "click", () => cycleChar(-1));
    on("btn-char-next", "click", () => cycleChar(1));
    on("btn-map-prev", "click", () => setConfig({ mapIdx: state.config.mapIdx - 1 }));
    on("btn-map-next", "click", () => setConfig({ mapIdx: state.config.mapIdx + 1 }));
    on("btn-bots-prev", "click", () => setConfig({ botCount: state.config.botCount === null ? 14 : state.config.botCount - 1 < 0 ? null : state.config.botCount - 1 }));
    on("btn-bots-next", "click", () => setConfig({ botCount: state.config.botCount === null ? 0 : state.config.botCount + 1 > 14 ? null : state.config.botCount + 1 }));
    on("btn-lives-prev", "click", () => setConfig({ lives: (state.config.lives || 1) - 1 }));
    on("btn-lives-next", "click", () => setConfig({ lives: (state.config.lives || 1) + 1 }));
    on("btn-refresh-rooms", "click", () => refreshRooms());
    if (typeof document !== "undefined") {
      document.querySelectorAll("[data-lobby-mode]").forEach((b) => {
        b.addEventListener("click", () => setConfig({ mode: b.dataset.lobbyMode }));
      });
      document.querySelectorAll("[data-lobby-difficulty]").forEach((b) => {
        b.addEventListener("click", () => setConfig({ difficulty: b.dataset.lobbyDifficulty }));
      });

      /* Con sala activa, los botones de fin/salir no deben arrancar
         partidas locales (game.js los tiene enganchados a play/toMenu). */
      document.addEventListener("click", (ev) => {
        if (!state.code) return;
        const btn = ev.target && ev.target.closest
          ? ev.target.closest("#btn-quit,#btn-again,#btn-menu") : null;
        if (!btn) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (btn.id === "btn-again") rematch();
        else leave();
      }, true);

      window.addEventListener("online", () => {
        if (state.code && !ws && !intentionalClose && !reconnectTimer) {
          reconnectAttempts = 0;
          connect(state.code);
        }
      });
      window.addEventListener("offline", () => {
        if (state.code) status("Sin internet… en cuanto vuelva, reconecto solo 📶", "warn");
      });
    }
  }

  function init() {
    if (inited || typeof document === "undefined") return api;
    inited = true;
    bindUI();

    const nameInput = $("player-name");
    const savedName = sanitizeName(store.get("localStorage", "monigotes:name"));
    if (nameInput) {
      if (savedName) nameInput.value = savedName;
      nameInput.placeholder = "Tu nombre (opcional): " + funnyName();
    }
    const sel = selection();
    state.charIdx = sel.charIdx;
    state.config = { mode: sel.mode, mapIdx: sel.mapIdx, difficulty: sel.difficulty, botCount: null, lives: 1 };
    state.name = sel.name;
    renderLobby();
    refreshRooms();
    setInterval(() => { if (!state.code) refreshRooms(); }, 15000);

    let salaParam = null;
    try { salaParam = new URLSearchParams(location.search).get("sala"); } catch (e) { /* nada */ }
    const fromLink = normalizeCode(salaParam);
    const lastRoom = normalizeCode(store.get("sessionStorage", "monigotes:lastRoom"));
    const joinInput = $("join-code");

    if (fromLink) {
      if (joinInput) joinInput.value = fromLink;
      if (isConfigured()) {
        status("Te han invitado a la sala " + fromLink + " 👥 Entrando…", "info");
        setTimeout(() => joinRoom(fromLink), 0);
      } else {
        status(NOT_READY_MSG, "warn");
      }
    } else if (lastRoom && store.get("sessionStorage", "monigotes:token:" + lastRoom)) {
      /* Recarga de página a mitad de sala/partida: volver solo. */
      if (joinInput) joinInput.value = lastRoom;
      if (isConfigured()) setTimeout(() => joinRoom(lastRoom), 0);
      else status(NOT_READY_MSG, "warn");
    } else {
      if (lastRoom && joinInput) joinInput.value = lastRoom;
      if (!isConfigured()) status(NOT_READY_MSG, "warn");
    }
    return api;
  }

  const api = {
    init, createRoom, joinRoom, leave, sendInput,
    setChar, setConfig, startMatch, rematch, shareRoom,
    state, // solo lectura por convención: phase, code, youId, isHost, players, config…
    SERVER_URL,
    isConfigured,
    normalizeCode,
    roomLink: (code) => roomLink(code),
  };
  globalThis.MonigotesNet = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }
})();
