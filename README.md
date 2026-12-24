# Monigotes disparando

Battle royale de arena **twin-stick** con estilo retro pixel art. Quince monigotes entran en un escenario circular que se va cerrando; gana el último en pie. Partidas frenéticas de unos 3 minutos.

**Versión 1.1**: escenario destructible pixel a pixel, recarga por cargador, 8 monigotes y 8 arenas asociadas (desbloqueo = nivel + ganar en su arena), power-ups de terreno y sprites con 16 orientaciones. Jugable en web contra bots (solo y dúos). Sin dependencias ni build: HTML, CSS y JavaScript vanilla, con los monigotes dibujados por código en canvas.

## Cómo jugar

Abre `index.html` en el navegador, o sirve la carpeta con cualquier servidor estático:

```bash
python3 -m http.server 8000
# y entra en http://localhost:8000
```

En el menú eliges monigote, escenario y modo, y a disparar. Todas las arenas se pueden jugar siempre: ganar en una arena es requisito para desbloquear a su monigote.

### Modos

- **Solo**: tú contra 14 bots. Gana el último en pie.
- **Dúos**: tú y un compañero bot contra otras 7 parejas. Si tu compañero cae, queda como espectador (y tú también si caes antes que él: la cámara le sigue). No hay revivir. Gana el último equipo, aunque solo quede uno de los dos.

### Controles

- **Móvil (horizontal)**: joysticks virtuales flotantes. Pulgar en la mitad izquierda para moverte, pulgar en la mitad derecha para apuntar y disparar: el joystick aparece donde pongas el dedo.
- **Botón 🎯 AUTO**: fuego asistido al enemigo **visible** más cercano mientras lo mantienes pulsado. Su cadencia es algo menor que apuntando a mano, y respeta el cargador y la recarga.
- **Botón 🔄 RECARGA**: recarga manual. Al vaciar el cargador la recarga es automática. Mientras recargas no puedes disparar: busca cobertura.
- **Escritorio**: WASD o flechas para moverte, ratón para apuntar, clic mantenido para disparar, **R** para recargar.

### Reglas clave

- **El círculo se cierra por fases** (a los ~35 s, 85 s, 130 s y 165 s). Fuera del círculo recibes daño continuo, y cada vez duele más.
- **Escenario destructible pixel a pixel**: los muros y obstáculos son una rejilla de celdas con vida propia. Cada impacto erosiona la celda que toca (se agrieta y oscurece) hasta abrir un hueco real por el que se ve y se pasa. Cada arma demuele a su ritmo: la escopeta y el trabucazo deshacen muros a perdigonazos, el plasma y las pedradas abren boquetes, los shurikens apenas arañan. Los materiales también cuentan: el bambú del templo cae enseguida; la piedra del castillo aguanta mucho. El minimapa refleja la destrucción.
- **Recarga**: cada arma tiene su cargador (de 3 a 10 balas) y su tiempo de recarga (0,9–2,2 s). La munición se ve en el HUD y bajo tu barra de vida; un arco sobre la cabeza marca el progreso. Los bots también recargan y retroceden a cubrirse mientras tanto.
- **Línea de visión real**: los muros bloquean la visión y las balas, incluidos los huecos que abras. No ves a los enemigos tras un muro, y los bots tampoco te ven a ti: esconderse y emboscar funciona. Eso sí, disparar delata tu posición aproximada con un destello rojo en el minimapa.
- **Power-ups temporales** repartidos por el mapa, que reaparecen:
  - ⚡ **Velocidad** (+45 % durante 6 s)
  - 🛡️ **Escudo** (invulnerable 8 s)
  - ❤️ **Curación** (+45 de vida; los monigotes caídos también dejan una)
  - 👻 **Invisibilidad** (4 s; se rompe al disparar)
  - 🧱 **Disparos-muro** (9 s): tus impactos levantan celdas de muro donde pegan, para crear cobertura al vuelo. Esos muros también se pueden destruir.
  - 💥 **Demoledor** (9 s): tus disparos destruyen el escenario en área y con mucha más fuerza.
  - 🏹 **Perforante** (9 s): tus balas atraviesan muros y monigotes, perdiendo fuerza en cada celda.
- La vida es generosa: aguantas varios impactos, y hay curaciones para remontar.

## Monigotes y sus arenas

Cada monigote tiene su arma única, su cargador y **su arena**. Para desbloquearlo necesitas **el nivel indicado y ganar al menos una vez en su arena** (el menú te dice qué te falta). El Vaquero y Robo-Tanque son iniciales.

| Monigote | Arma | Cargador | Estilo | Desbloqueo |
|---|---|---|---|---|
| El Vaquero | Revólver | 6 | Equilibrado en todo | Inicial · Cañón del Desierto |
| Robo-Tanque | Escopeta de chatarra | 4 | Lento, mucha vida, devastador de cerca | Inicial · Estación Orbital |
| Ninja Veloz | Shurikens | 10 | Rapidísimo y frágil, cadencia alta | Nivel 3 + ganar en el Templo de Bambú |
| La Astronauta | Rifle de plasma | 5 | Disparo lento y muy potente, demuele muros | Nivel 4 + ganar en la Base Lunar |
| La Pirata | Trabucazo | 3 | Metralla brutal y recarga larga | Nivel 5 + ganar en la Isla del Tesoro |
| El Mago | Orbe arcano | 4 | Explosiones en área que abren boquetes | Nivel 6 + ganar en el Bosque Encantado |
| La Caballera | Ballesta pesada | 4 | Virotes que atraviesan monigotes y muros | Nivel 7 + ganar en el Castillo del Reino |
| El Cavernícola | Pedradas | 4 | Piedras enormes, mucha vida, destroza escenario | Nivel 8 + ganar en la Cueva Volcánica |

Los monigotes se giran en **16 orientaciones** según hacia donde miran o apuntan (de frente, de perfil, de espaldas…), con fogonazos, estelas y esquirlas pixel al romper el escenario.

## Escenarios

Ocho arenas circulares, una por monigote, con materiales de distinta dureza y muchos obstáculos destructibles: Cañón del Desierto, Estación Orbital, Templo de Bambú, Base Lunar, Isla del Tesoro, Bosque Encantado, Castillo del Reino y Cueva Volcánica.

## Progresión

Ganas experiencia en cada partida (por jugar, por eliminaciones, por posición y un bonus por victoria). La curva de niveles de la v1.1 es bastante más exigente que la de la v1: desbloquear a los últimos monigotes lleva unas cuantas partidas, y además hay que ganar en su arena. El nivel, la XP y las victorias por arena se guardan en el navegador (`localStorage`); si venías de la v1, conservas tu XP y tu nivel. Desbloquear da más opciones, no ventajas de estadísticas: nadie gana por tener más nivel.

## Publicarlo en GitHub Pages

El juego es estático y vive en la raíz del repositorio, así que:

1. Sube el código a tu repositorio de GitHub.
2. En el repo: **Settings → Pages → Build and deployment → Deploy from a branch**, rama `main`, carpeta `/ (root)`.
3. En un minuto estará en `https://TU-USUARIO.github.io/TU-REPO/`.

También funciona igual en GitLab Pages o cualquier hosting estático.

## Tests

Lógica pura (destrucción granular y línea de visión tras abrir hueco, recarga, desbloqueos por nivel + victoria en arena, curva de XP, orientaciones, círculo) verificable en Node:

```bash
node --check game.js
node test/logic.test.js
```

## Roadmap

- **Salas online con amigos**: crear sala con código y jugar contra personas, manteniendo bots para rellenar huecos.
- **Dúos online**: compañero humano en vez de bot.
- **Matchmaking público** si el juego gusta.
- **App Android**: empaquetar la web (PWA/APK) reutilizando el mismo código.
- Más monigotes, escenarios y aspectos desbloqueables por nivel.
