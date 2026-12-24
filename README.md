# Monigotes disparando

Battle royale de arena **twin-stick** con estilo retro pixel art. Quince monigotes entran en un escenario circular que se va cerrando; gana el último en pie. Partidas de unos 3 minutos.

**Versión 1.3**: sin power-up de invisibilidad (rompía el juego), cámara algo más alejada para ver más arriba y abajo en móvil horizontal, secuencia de muerte con los píxeles del monigote explotando hacia la cámara, menú inicial animado (monigotes vivos, arenas en carrusel con vista previa viva), recarga completa al vaciar el cargador, iconos pixel propios de power-up y efectos de iluminación (flash de disparo, chispas de impacto) con presupuesto de partículas adaptativo. Jugable en web contra bots (solo y dúos). Sin dependencias ni build: HTML, CSS y JavaScript vanilla, todo dibujado por código en canvas.

## Cómo jugar

Abre `index.html` en el navegador, o sirve la carpeta con cualquier servidor estático:

```bash
python3 -m http.server 8000
# y entra en http://localhost:8000
```

En el menú eliges monigote, escenario y modo, y a disparar. Los monigotes están vivos en su tarjeta (el elegido gira, anda en el sitio y salta) y las arenas se desplazan en carrusel con vista previa animada: terreno real, círculo que respira, pájaros cruzando y su monigote botando en la esquina. En móvil horizontal el menú va en dos columnas sin scroll incómodo. Todas las arenas se pueden jugar siempre: ganar en una arena es requisito para desbloquear a su monigote.

### Modos

- **Solo**: tú contra 14 bots. Gana el último en pie.
- **Dúos**: tú y un compañero bot contra otras 7 parejas. Si tu compañero cae, queda como espectador (y tú también si caes antes que él: la cámara le sigue). No hay revivir. Gana el último equipo, aunque solo quede uno de los dos.

### Controles

- **Móvil (horizontal)**: joysticks virtuales flotantes. Pulgar en la mitad izquierda para moverte. En la mitad derecha:
  - **Toque corto** (menos de ~260 ms y sin arrastrar): disparo rápido asistido al enemigo **visible** más cercano.
  - **Mantener y arrastrar**: joystick de apuntado y disparo dirigido, sin retraso al empezar a arrastrar.
- **Escritorio**: WASD o flechas para moverte, ratón para apuntar; **clic corto** = disparo rápido asistido, **clic mantenido** (o arrastrado) = disparo dirigido.
- **Sin botón de recarga**: si te quedan balas, se regeneran solas al dejar de disparar un instante; si vacías el cargador a cero, entra una recarga completa más lenta que devuelve todas las balas de golpe (ver cálculo abajo). El arco rojo con ↻ sobre la cabeza y el aviso «RECARGA COMPLETA» en el HUD lo distinguen de la regeneración parcial ámbar.

### Reglas clave

- **El círculo se cierra por fases** (empieza a los ~45 s y luego a los ~100, ~145 y ~172 s). Fuera del círculo recibes daño continuo, y cada vez duele más.
- **Escenario destructible pixel a pixel**: los muros y obstáculos son una rejilla de celdas de 15 unidades con vida propia, con silueta oscura y textura para distinguirse del suelo. Cada impacto erosiona la celda que toca (se agrieta y oscurece) hasta abrir un hueco real por el que se ve y se pasa. En la v1.2 las masas son **grandes y continuas** (muros largos en L, arcos de rocas/árboles, entre 2.400 y 3.100 celdas sólidas por arena) y **más frágiles**: abrir un atajo o una tronera es una decisión viable, no un proyecto.
- **Línea de visión real**: los muros bloquean la visión y las balas, incluidos los huecos que abras. No ves a los enemigos tras un muro, y los bots tampoco te ven a ti: esconderse y emboscar funciona. Disparar delata tu posición aproximada con un destello rojo en el minimapa.
- **Fauna que delata**: pájaros (y murciélagos en la cueva) levantan el vuelo cuando un monigote pasa cerca y se ven por encima de los muros, con su sombra en el suelo; conejos, ranas, cangrejos, ratones y lagartos huyen por tierra según la arena. Si los pájaros salen volando tras un muro, alguien pasa por ahí. Los bots **no** usan esta información: solo la ves tú. La vegetación se mece con el viento, sin molestar.
- **Power-ups temporales** con iconos pixel propios (rayo, escudo, corazón, ladrillos, bomba, flecha), medallón oscuro con halo, columna de luz, rayos giratorios y flotación, para que se lean de lejos y no se confundan con balas ni fauna. Reaparecen; al cogerlos hay anillo de luz, icono y texto con lo que has cogido y un flash de pantalla si eres tú:
  - ⚡ **Velocidad** (+45 % durante 6 s)
  - 🛡️ **Escudo** (invulnerable 8 s)
  - ❤️ **Curación** (+45 de vida; los monigotes caídos también dejan una)
  - 🧱 **Disparos-muro** (9 s): tus impactos levantan celdas de muro donde pegan. Esos muros también se pueden destruir.
  - 💥 **Demoledor** (9 s): tus disparos destruyen el escenario en área y con mucha más fuerza.
  - 🏹 **Perforante** (9 s): tus balas atraviesan muros y monigotes, perdiendo fuerza en cada celda.
  - ~~Invisibilidad~~: eliminada en la v1.3 porque rompía el juego. Su probabilidad se reparte con pesos (velocidad y curación algo más frecuentes; escudo y demoledor algo menos).
- **Muerte con píxeles hacia la cámara**: al caer, el sprite explota en sus píxeles, que vuelan hacia el espectador creciendo con parallax, con sombra que se desvanece y onda de choque (dorada si eres tú, verde si es tu compañero, roja si es un enemigo). Si un enemigo muere tras un muro no se ve: no delata posiciones. La cámara se queda un instante en tu muerte antes de pasar a tu compañero.
- La vida es generosa: aguantas varios impactos, y hay curaciones para remontar.

## Equilibrio (los cálculos)

### Arena y duración

El radio es de **1.350 unidades** (2,25× la superficie original), con spawns en anillo al 66–84 % del radio (vecinos a ~400 unidades, fuera de alcance cómodo), 14 power-ups iniciales (máx. 12 en mapa) y el círculo cerrando desde los **45 s** hasta los ~188 s. En simulación automática de partidas completas solo con bots la duración varía entre **~1,5 y 2,7 minutos** según la arena; con un jugador humano, que se cubre y cura, lo normal es acercarse a los 3 minutos.

### Cámara v1.3

La vista pasa de 1.140 a **1.275 unidades de ancho (+11,8 %)**. En una pantalla 16:9 se ven **717 unidades de alto** (antes 641, +76 u entre arriba y abajo); en un móvil 20:9, **574 u** (antes 513). Es un alejamiento mínimo a propósito: se gana campo vertical sin que los monigotes se vuelvan ilegibles (pierden ~11 % de tamaño en pantalla).

### Munición: regeneración parcial y recarga completa

Dos vías, sin botón de recarga:

- **Si te quedan balas**: tras una pausa sin disparar (`regenDelay`), la munición se regenera bala a bala (`regenRate`/s). Puedes disparar en cuanto vuelve la primera. En la v1.3 las tasas suben ~18 % porque la munición se hacía escasa.
- **Si vacías a cero**: recarga completa de `fullReload` segundos durante la que **no puedes disparar nada**, y al terminar el cargador vuelve entero de golpe. Indicador distinto: arco rojo con ↻ sobre la cabeza y «↻ RECARGA COMPLETA» con cuenta atrás en el HUD, frente al arco ámbar de la regeneración parcial. Los bots siguen la misma regla y retroceden a cubrirse mientras recargan.

¿Es buena idea? Sí, con estos números: la recarga completa tarda más que esperar la primera bala parcial (ventana real de vulnerabilidad: 2,2–3,1 s sin disparar) pero menos que rellenar todo el cargador gota a gota, y el DPS sostenido vaciando queda solo **~5 % por encima** del DPS sostenido sin vaciar. Vaciar compensa si tienes cobertura para aguantar la recarga; en campo abierto, parar con una bala y regenerar es más seguro. No es siempre óptimo ni un castigo absurdo.

| Monigote | Cargador | Pausa | Regen. parcial | 1ª bala | Recarga completa | DPS ráfaga | DPS sostenido parcial | DPS vaciando |
|---|---|---|---|---|---|---|---|---|
| El Vaquero | 6 | 0,65 s | 2,6/s | 1,03 s | **2,35 s** | 41,6 | 17,5 (42 %) | 18,5 |
| Robo-Tanque | 4 | 0,80 s | 1,3/s | 1,57 s | **2,80 s** | 51,7 | 27,3 (53 %) | 28,7 |
| Ninja Veloz | 10 | 0,50 s | 4,7/s | 0,71 s | **2,20 s** | 41,6 | 18,4 (44 %) | 19,4 |
| La Astronauta | 5 | 0,75 s | 1,55/s | 1,40 s | **3,00 s** | 45,0 | 22,5 (50 %) | 23,7 |
| La Pirata | 3 | 0,90 s | 0,95/s | 1,95 s | **2,70 s** | 46,5 | 23,9 (51 %) | 25,1 |
| El Mago | 4 | 0,80 s | 1,2/s | 1,63 s | **3,00 s** | 28,6 | 13,8 (48 %) | 14,5 |
| La Caballera | 4 | 0,70 s | 1,4/s | 1,41 s | **2,60 s** | 40,8 | 18,5 (45 %) | 19,4 |
| El Cavernícola | 4 | 0,85 s | 1,15/s | 1,72 s | **3,10 s** | 28,6 | 14,7 (51 %) | 15,4 |

(DPS de escopeta/trabucazo si todos los perdigones impactan, es decir, de cerca. «1ª bala» = pausa + tiempo hasta recuperar la primera bala en regeneración parcial.)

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

### Iluminación y presupuesto de partículas

Flash de luz radial en cada disparo (ilumina suelo y muros cercanos), chispas direccionales al impactar en muro, monigote o escudo, luz de explosión, de recogida de power-up y de muerte. Para que el móvil no sufra hay presupuesto duro en calidad alta: **máx. 420 partículas, 24 luces dinámicas y 4 secuencias de muerte simultáneas** (cada una ≤ ~90 píxeles de sprite). Si el tiempo de frame medio pasa de ~23 ms, la calidad baja sola en escalones (menos partículas y luces, sin aura degradada en las balas) y se recupera si el frame va sobrado.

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

Lógica pura verificable en Node: sin invisibilidad en la tabla de power-ups ni en el sorteo ponderado, cámara y vista vertical, destrucción granular y línea de visión tras abrir hueco, regeneración parcial vs recarga completa a cero (tiempos, no disparar durante la recarga, cargador entero de golpe, DPS de ambas vías), muerte con píxeles que avanzan hacia la cámara y se limpian, límites de partículas/luces y calidad adaptativa, dispersión y bloom, toque corto vs mantener, inercia y bonus en línea recta, fauna que huye ante proximidad, desbloqueos por nivel + victoria en arena, curva de XP, orientaciones, círculo y simulación de partidas completas solo/dúos que terminan en tiempo razonable:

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
