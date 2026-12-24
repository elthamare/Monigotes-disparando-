# Monigotes disparando

Battle royale de arena **twin-stick** con estilo retro pixel art. Quince monigotes entran en un escenario circular que se va cerrando; gana el último en pie. Partidas de unos 3 minutos.

**Versión 1.2**: arenas mucho más grandes con masas continuas destructibles y más frágiles, munición que se regenera al dejar de disparar (sin botón de recarga), dispersión de disparo, toque corto = disparo rápido, inercia sutil en el movimiento, fauna que se asusta y delata posiciones, animación de andar con peso en 16 orientaciones sin tubo-arma y un salto gráfico (halos en las balas, luz ambiental, partículas, viñeta, power-ups animados). Jugable en web contra bots (solo y dúos). Sin dependencias ni build: HTML, CSS y JavaScript vanilla, todo dibujado por código en canvas.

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

- **Móvil (horizontal)**: joysticks virtuales flotantes. Pulgar en la mitad izquierda para moverte. En la mitad derecha:
  - **Toque corto** (menos de ~260 ms y sin arrastrar): disparo rápido asistido al enemigo **visible** más cercano.
  - **Mantener y arrastrar**: joystick de apuntado y disparo dirigido, sin retraso al empezar a arrastrar.
- **Escritorio**: WASD o flechas para moverte, ratón para apuntar; **clic corto** = disparo rápido asistido, **clic mantenido** (o arrastrado) = disparo dirigido.
- **Sin botón de recarga**: la munición se regenera sola si dejas de disparar un instante (ver cálculo abajo).

### Reglas clave

- **El círculo se cierra por fases** (empieza a los ~45 s y luego a los ~100, ~145 y ~172 s). Fuera del círculo recibes daño continuo, y cada vez duele más.
- **Escenario destructible pixel a pixel**: los muros y obstáculos son una rejilla de celdas de 15 unidades con vida propia, con silueta oscura y textura para distinguirse del suelo. Cada impacto erosiona la celda que toca (se agrieta y oscurece) hasta abrir un hueco real por el que se ve y se pasa. En la v1.2 las masas son **grandes y continuas** (muros largos en L, arcos de rocas/árboles, entre 2.400 y 3.100 celdas sólidas por arena) y **más frágiles**: abrir un atajo o una tronera es una decisión viable, no un proyecto.
- **Línea de visión real**: los muros bloquean la visión y las balas, incluidos los huecos que abras. No ves a los enemigos tras un muro, y los bots tampoco te ven a ti: esconderse y emboscar funciona. Disparar delata tu posición aproximada con un destello rojo en el minimapa.
- **Fauna que delata**: pájaros (y murciélagos en la cueva) levantan el vuelo cuando un monigote pasa cerca y se ven por encima de los muros, con su sombra en el suelo; conejos, ranas, cangrejos, ratones y lagartos huyen por tierra según la arena. Si los pájaros salen volando tras un muro, alguien pasa por ahí. Los bots **no** usan esta información: solo la ves tú. La vegetación se mece con el viento, sin molestar.
- **Power-ups temporales** animados (flotan, brillan, anillo giratorio), que reaparecen; al cogerlos hay anillo de luz, texto con lo que has cogido y un flash de pantalla si eres tú:
  - ⚡ **Velocidad** (+45 % durante 6 s)
  - 🛡️ **Escudo** (invulnerable 8 s)
  - ❤️ **Curación** (+45 de vida; los monigotes caídos también dejan una)
  - 👻 **Invisibilidad** (4 s; se rompe al disparar)
  - 🧱 **Disparos-muro** (9 s): tus impactos levantan celdas de muro donde pegan. Esos muros también se pueden destruir.
  - 💥 **Demoledor** (9 s): tus disparos destruyen el escenario en área y con mucha más fuerza.
  - 🏹 **Perforante** (9 s): tus balas atraviesan muros y monigotes, perdiendo fuerza en cada celda.
- La vida es generosa: aguantas varios impactos, y hay curaciones para remontar.

## Equilibrio v1.2 (los cálculos)

### Arena y duración

El radio pasa de 900 a **1.350 unidades** (+50 % de radio, **2,25× superficie**), con spawns en anillo al 66–84 % del radio (vecinos a ~400 unidades, fuera de alcance cómodo), 14 power-ups iniciales (máx. 12 en mapa) y cámara algo más ancha (1.140 unidades de vista). El círculo no empieza a cerrar hasta los **45 s** y las fases terminan a los ~188 s. En simulación automática de partidas completas solo con bots (8 partidas, solo y dúos, distintas arenas) la duración fue de **83 a 200 s, media ≈ 154 s**; con un jugador humano, que se cubre y cura, lo normal es acercarse a los 3 minutos sin que los primeros encuentros sean inmediatos ni el final se eternice.

### Munición regenerativa

Disparar gasta 1 bala del cargador. Si dejas de disparar durante `regenDelay` segundos, la munición se regenera a `regenRate` balas/s hasta llenarse. El cálculo para que no esté rota: el DPS sostenido óptimo (vaciar el cargador, esperar la pausa y rellenar) queda entre el **39 % y el 50 % del DPS de ráfaga**, así que disparar sin parar te deja vendido y hay ventanas reales de vulnerabilidad; a cambio, nunca te quedas bloqueado recargando.

| Monigote | Cargador | Pausa | Regen. | DPS ráfaga | DPS sostenido |
|---|---|---|---|---|---|
| El Vaquero | 6 | 0,65 s | 2,2/s | 41,6 | 16,3 (39 %) |
| Robo-Tanque | 4 | 0,80 s | 1,1/s | 51,7 | 25,7 (50 %) |
| Ninja Veloz | 10 | 0,50 s | 4,0/s | 41,6 | 17,1 (41 %) |
| La Astronauta | 5 | 0,75 s | 1,3/s | 45,0 | 20,9 (47 %) |
| La Pirata | 3 | 0,90 s | 0,8/s | 46,5 | 22,4 (48 %) |
| El Mago | 4 | 0,80 s | 1,0/s | 28,6 | 12,8 (45 %) |
| La Caballera | 4 | 0,70 s | 1,2/s | 40,8 | 17,3 (42 %) |
| El Cavernícola | 4 | 0,85 s | 0,95/s | 28,6 | 13,6 (48 %) |

(DPS de escopeta/trabucazo si todos los perdigones impactan, es decir, de cerca.)

### Destrucción: disparos para abrir paso

La vida por celda baja de 34–64 (v1.1) a **12–26** según material (bambú 12, adobe/madera 15–16, lunar 19, volcánica 21, metal orbital 24, piedra de castillo 26; rocas y árboles ×1,35). Disparos para destruir **una celda** de dureza típica (16):

- **1 disparo**: Vaquero (16 de daño al muro), Astronauta (34, con explosión en área), Caballera (20), Cavernícola (40, en área), Mago (26, en área).
- **2–3 impactos de perdigón**: Robo-Tanque y Pirata (8–9 por perdigón; de cerca varios perdigones pegan en la misma zona y el muro se deshace).
- **3 disparos**: Ninja (7 por shuriken; 2 en el bambú del templo).

Un **paso** para un monigote son unas 3 celdas de ancho por 3 de fondo (≈9 celdas): con armas de 1 disparo/celda son ~9 disparos concentrados (un cargador y medio del Vaquero, menos con explosiones en área), y con el power-up 💥 Demoledor se abre en 2–3. Los muros siguen protegiendo —un disparo suelto no te deja vendido—, pero atravesarlos ya es una táctica real.

### Dispersión

Cada arma tiene dispersión base (semiancho en grados): Caballera 0,9°, Astronauta 1,3°, Mago 2,3°, Vaquero 3,2°, Ninja 4,3°, Cavernícola 4,9°, Robo-Tanque 9,7° y Pirata 13,8° (más la apertura de perdigones). Además crece con el **fuego sostenido** (hasta ×2,1) y se enfría al dejar de disparar: apuntar y pausar es más certero que rociar. Los bots tienen imprecisión coherente con esto.

### Inercia y peso

Los jugadores son algo más lentos que en la v1.1 (velocidades base 148–252 u/s). La velocidad tiene aceleración limitada por masa (el Ninja arranca casi al instante; Robo-Tanque y Cavernícola tardan en ponerse en marcha y en frenar/girar). Mantener la **línea recta** da un bonus sutil de hasta **+8 %** de velocidad que se pierde al cambiar de dirección. La animación de andar acompaña: rebote, balanceo, pies y aplastamiento según el peso de cada monigote, en las 16 orientaciones, y ya no hay tubo-arma: la dirección se lee por la mirada, los ojos y la pose de disparo con su fogonazo.

## Monigotes y sus arenas

Cada monigote tiene su arma única, su cargador y **su arena**. Para desbloquearlo necesitas **el nivel indicado y ganar al menos una vez en su arena** (el menú te dice qué te falta). El Vaquero y Robo-Tanque son iniciales.

| Monigote | Arma | Cargador | Estilo | Desbloqueo |
|---|---|---|---|---|
| El Vaquero | Revólver | 6 | Equilibrado en todo | Inicial · Cañón del Desierto |
| Robo-Tanque | Escopeta de chatarra | 4 | Lento, mucha vida, devastador de cerca | Inicial · Estación Orbital |
| Ninja Veloz | Shurikens | 10 | Rapidísimo y frágil, cadencia alta | Nivel 3 + ganar en el Templo de Bambú |
| La Astronauta | Rifle de plasma | 5 | Disparo lento y muy potente, demuele muros | Nivel 4 + ganar en la Base Lunar |
| La Pirata | Trabucazo | 3 | Metralla brutal, munición escasa | Nivel 5 + ganar en la Isla del Tesoro |
| El Mago | Orbe arcano | 4 | Explosiones en área que abren boquetes | Nivel 6 + ganar en el Bosque Encantado |
| La Caballera | Ballesta pesada | 4 | Virotes que atraviesan monigotes y muros | Nivel 7 + ganar en el Castillo del Reino |
| El Cavernícola | Pedradas | 4 | Piedras enormes, mucha vida, destroza escenario | Nivel 8 + ganar en la Cueva Volcánica |

## Escenarios

Ocho arenas circulares grandes, una por monigote, con materiales de distinta dureza, masas continuas destructibles, vegetación que se mece y fauna que se asusta: Cañón del Desierto, Estación Orbital, Templo de Bambú, Base Lunar, Isla del Tesoro, Bosque Encantado, Castillo del Reino y Cueva Volcánica.

## Progresión

Ganas experiencia en cada partida (por jugar, por eliminaciones, por posición y un bonus por victoria). La curva de niveles es exigente: desbloquear a los últimos monigotes lleva unas cuantas partidas, y además hay que ganar en su arena. El nivel, la XP y las victorias por arena se guardan en el navegador (`localStorage`); si venías de versiones anteriores conservas tu XP y tu nivel. Desbloquear da más opciones, no ventajas de estadísticas: nadie gana por tener más nivel.

## Publicarlo en GitHub Pages

El juego es estático y vive en la raíz del repositorio, así que:

1. Sube el código a tu repositorio de GitHub.
2. En el repo: **Settings → Pages → Build and deployment → Deploy from a branch**, rama `main`, carpeta `/ (root)`.
3. En un minuto estará en `https://TU-USUARIO.github.io/TU-REPO/`.

También funciona igual en GitLab Pages o cualquier hosting estático.

## Tests

Lógica pura verificable en Node: destrucción granular y línea de visión tras abrir hueco, munición regenerativa (no regenera mientras disparas, sí tras la pausa, con techo), DPS sostenido vs ráfaga, dispersión y bloom, toque corto vs mantener, inercia y bonus en línea recta, fauna que huye ante proximidad, desbloqueos por nivel + victoria en arena, curva de XP, orientaciones, círculo y simulación de partidas completas solo/dúos que terminan en tiempo razonable:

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
