# Servidor multijugador de «Monigotes disparando»

Servidor autoritativo en **Cloudflare Workers + Durable Objects**, pensado para
el **plan gratuito (coste cero, sin tarjeta)**. Cada sala con código
(`MONI-XXXX`) es un Durable Object que corre la misma simulación del juego
(`../sim.js`) a 25 Hz y envía snapshots a 20 Hz. El modo local contra bots no
necesita este servidor ni conexión: esto solo hace falta para jugar con amigos.

Archivos:

- `worker.js` — rutas HTTP/WebSocket y la clase Durable Object `Room`
  (WebSocket Hibernation API: en el lobby la sala duerme y no consume).
- `room.js` — lógica de sala (lobby, anfitrión, reconexión con token,
  saneamiento de inputs), sin dependencias de Cloudflare y testeable en Node.
- `wrangler.toml` — configuración de despliegue para el plan gratuito.

> Importante: despliega desde esta carpeta **sin moverla del repo**.
> `worker.js` importa `../sim.js` y wrangler lo empaqueta todo junto;
> si copias `server/` a otro sitio sin `sim.js` al lado, el despliegue falla.

## Paso a paso para desplegarlo (una sola vez)

### 1. Cuenta gratuita de Cloudflare

1. Entra en <https://dash.cloudflare.com/sign-up> y crea la cuenta con tu
   email. **No pide tarjeta** para el plan Workers Free.
2. Verifica el email si te lo pide.
3. En el panel, entra en **Workers & Pages**. La primera vez te pedirá elegir
   tu subdominio `*.workers.dev` (algo como `ithmn.workers.dev`); elige el que
   quieras, se usa en la URL del servidor.
4. Si te ofrece planes de pago, quédate en **Workers Free**. No actives
   Workers Paid: con el gratuito sobra para jugar con amigos (ver límites).

### 2. Instalar wrangler (la herramienta de despliegue)

Necesitas Node.js LTS instalado (<https://nodejs.org>). No hay que instalar
nada más ni ejecutar `npm install`: wrangler se usa con `npx` y este servidor
no tiene dependencias.

### 3. Iniciar sesión y desplegar

Desde la raíz del repo:

```bash
cd server
npx wrangler login    # abre el navegador para autorizar tu cuenta
npx wrangler deploy   # sube el Worker y crea la clase Durable Object
```

Al terminar, wrangler imprime la URL pública, algo como:

```
https://monigotes-server.TU-SUBDOMINIO.workers.dev
```

Esa es la dirección de tu servidor. Comprueba que responde abriéndola en el
navegador: debe devolver un JSON con `"ok": true`. También puedes crear una
sala de prueba desde la terminal:

```bash
curl -X POST https://monigotes-server.TU-SUBDOMINIO.workers.dev/api/rooms
# -> {"code":"MONI-AB3D"}
```

(¿Y desde el panel web de Cloudflare, sin terminal? No lo recomendamos:
el servidor son varios archivos y lleva una migración de Durable Objects;
con `wrangler deploy` queda todo hecho en un paso.)

### 4. Conectar el cliente del juego

Abre **`net.js`** (en la raíz del repo) y busca la constante **`SERVER_URL`**.
Pega ahí la URL que te dio wrangler, **sin barra al final**:

```js
const SERVER_URL = "https://monigotes-server.TU-SUBDOMINIO.workers.dev";
```

El cliente convierte esa dirección `https://` a `wss://` para el WebSocket.
Después sube el cambio a GitHub como siempre (GitHub Pages sirve el juego) y
ya se pueden crear salas desde el juego.

Para actualizar el servidor en el futuro (por ejemplo si cambia `sim.js`),
repite solo `npx wrangler deploy` desde `server/`. No cambies el nombre de la
clase `Room` ni borres la migración `v1` de `wrangler.toml`: Cloudflare las
usa para saber qué salas ya existen.

## Cómo probar las salas

1. Abre el juego en dos ventanas (una normal y otra de incógnito, o el móvil
   y el ordenador).
2. En una, crea una sala: te dará un código tipo `MONI-AB3D`.
3. En la otra, únete con ese código. La primera persona es la anfitriona:
   solo ella puede cambiar modo/mapa/dificultad y pulsar empezar.
4. Empieza la partida: los huecos se rellenan con bots. En dúos, los humanos
   se emparejan como compañeros en orden de llegada (1º con 2º, 3º con 4º…).
5. Prueba la reconexión: recarga la página en plena partida; tu monigote lo
   lleva la IA mientras tanto y lo recuperas al volver (el cliente guarda un
   token de sesión; si cierras la pestaña del todo y vuelves a entrar con el
   código sin token, tendrás que esperar a la siguiente partida).
6. Al terminar, cualquiera puede pedir revancha y volvéis al lobby.

Para desarrollo local también sirve `npx wrangler dev` desde `server/`
(levanta el Worker y los Durable Objects en tu máquina), pero para jugar con
amigos usa siempre la URL `*.workers.dev` desplegada.

## Límites del plan gratuito y qué pasa si se superan

Cifras del plan Workers Free (se reinician cada día a las 00:00 UTC):

| Recurso | Límite gratuito | Qué consume este servidor |
| --- | --- | --- |
| Peticiones a Durable Objects | 100.000 / día | Cada conexión cuenta 1; los mensajes WebSocket entrantes cuentan 20:1 (los salientes, gratis). Con inputs a 20/s por jugador, una partida de 8 humanos y 3 min gasta ~1.500 peticiones: caben decenas de partidas al día. |
| Duración de Durable Objects | 13.000 GB-s / día | Solo cuenta con la sala **despierta**: en partida, no en el lobby (hiberna). Equivale a unas **28 horas de sala en partida al día**; si hay varias salas a la vez, se suman. |
| Peticiones HTTP al Worker | 100.000 / día | Crear salas y comprobar salud: insignificante. |
| Almacenamiento SQLite | 5 GB en total | Solo se guarda el lobby de cada sala (unos bytes). |

Si algún día se supera un límite, **no hay cargo ni factura**: en el plan
gratuito las operaciones de ese tipo simplemente empiezan a fallar (las salas
no se crean o las partidas no arrancan) hasta el reinicio de las 00:00 UTC.
Como no hay tarjeta asociada, es imposible que te cobren por sorpresa.

Consejos para no acercarse a los límites: no dejes partidas corriendo sin
nadie (si todos se desconectan, la sala se cierra sola tras 1 minuto), y el
código de sala es la única llave de acceso, así que compártelo solo con quien
quieras que entre.

## Si algo falla

- **La URL del servidor no devuelve `{"ok": true}`** → el despliegue no se
  hizo o la URL está mal copiada. Repite `npx wrangler deploy` y copia la URL
  exacta que imprime.
- **El juego no crea salas** → revisa que `SERVER_URL` en `net.js` sea esa
  URL, con `https://` y sin barra final, y que el cambio esté subido a
  GitHub Pages.
- **«Código de sala no válido»** → el formato es `MONI-XXXX` con letras y
  números sin caracteres ambiguos (no hay I, L, O, 0 ni 1 que confundir).
- **«La partida ya ha empezado»** → a una partida en marcha solo se puede
  volver con el token de quien ya estaba dentro; los demás esperan a la
  revancha en el lobby.
- **Ver registros en directo**: `npx wrangler tail` desde `server/` muestra
  errores del Worker mientras juegas.

## Protocolo (para quien toque el cliente)

JSON por WebSocket. Cliente → servidor: `join {name, charIdx, token?}`,
`config {mode, mapIdx, difficulty}` (anfitrión), `char {charIdx}`,
`start` (anfitrión), `input {mx, my, aim, firing, quick, dash}`,
`rematch`, `ping {ts?}`. Servidor → cliente: `welcome {id, token, host,
lobby}`, `lobby {players, config, hostId}`, `start {you, config, players}`,
`snap {...snapshot de sim.js}`, `end {results, winnerTeam}`,
`pong {ts, now}`, `error {msg}`. El cliente debería enviar inputs como
mucho a 20 Hz y guardar el `token` del `welcome` para reconectar.
