# Monigotes disparando

Battle royale de arena **twin-stick** con estilo retro pixel art. Quince monigotes entran en un escenario circular que se va cerrando; gana el último en pie. Partidas frenéticas de unos 3 minutos.

Versión 1: jugable en web contra bots (solo y dúos). Sin dependencias ni build: HTML, CSS y JavaScript vanilla, con los monigotes dibujados por código en canvas.

## Cómo jugar

Abre `index.html` en el navegador, o sirve la carpeta con cualquier servidor estático:

```bash
python3 -m http.server 8000
# y entra en http://localhost:8000
```

En el menú eliges monigote, escenario y modo, y a disparar.

### Modos

- **Solo**: tú contra 14 bots. Gana el último en pie.
- **Dúos**: tú y un compañero bot contra otras 7 parejas. Si tu compañero cae, queda como espectador (y tú también si caes antes que él: la cámara le sigue). No hay revivir. Gana el último equipo, aunque solo quede uno de los dos.

### Controles

- **Móvil (horizontal)**: joysticks virtuales flotantes. Pulgar en la mitad izquierda para moverte, pulgar en la mitad derecha para apuntar y disparar: el joystick aparece donde pongas el dedo.
- **Botón 🎯 AUTO**: fuego asistido al enemigo **visible** más cercano mientras lo mantienes pulsado. Su cadencia es algo menor que apuntando a mano, así que apuntar bien sigue mereciendo la pena.
- **Escritorio**: WASD o flechas para moverte, ratón para apuntar, clic mantenido para disparar.

### Reglas clave

- **El círculo se cierra por fases** (a los ~35 s, 85 s, 130 s y 165 s). Fuera del círculo recibes daño continuo, y cada vez duele más.
- **Línea de visión real**: los muros y obstáculos bloquean la visión y las balas. No ves a los enemigos tras un muro, y los bots tampoco te ven a ti: esconderse y emboscar funciona. Eso sí, disparar delata tu posición aproximada con un destello rojo en el minimapa.
- **Power-ups temporales** repartidos por el mapa, que reaparecen:
  - ⚡ **Velocidad** (+45 % durante 6 s)
  - 🛡️ **Escudo** (invulnerable 8 s)
  - ❤️ **Curación** (+45 de vida; los monigotes caídos también dejan una)
  - 👻 **Invisibilidad** (4 s; se rompe al disparar)
- La vida es generosa: aguantas varios impactos, y hay curaciones para remontar.

## Monigotes

Cada uno tiene su arma única y estadísticas propias:

| Monigote | Arma | Estilo | Desbloqueo |
|---|---|---|---|
| El Vaquero | Revólver | Equilibrado en todo | Nivel 1 |
| Robo-Tanque | Escopeta de chatarra | Lento, mucha vida, devastador de cerca | Nivel 1 |
| Ninja Veloz | Shurikens | Rapidísimo y frágil, cadencia alta | Nivel 2 |
| La Astronauta | Rifle de plasma | Disparo lento y muy potente, largo alcance | Nivel 3 |

## Escenarios

Tres arenas circulares con obstáculos distintos:

- **Cañón del Desierto**: rocas y muros de adobe.
- **Estación Orbital**: pasillos y mamparos de metal, muchas esquinas.
- **Bosque Encantado** (nivel 2): árboles por todas partes; la invisibilidad brilla aquí.

## Progresión

Ganas experiencia en cada partida (por jugar, por eliminaciones, por posición y un bonus por victoria). El nivel y la XP se guardan en el navegador (`localStorage`) y se muestran en el menú. Subir de nivel desbloquea monigotes y escenarios, sin ventajas de estadísticas: nadie gana por tener más nivel, solo tiene más opciones.

## Publicarlo en GitHub Pages

El juego es estático y vive en la raíz del repositorio, así que:

1. Sube el código a tu repositorio de GitHub.
2. En el repo: **Settings → Pages → Build and deployment → Deploy from a branch**, rama `main`, carpeta `/ (root)`.
3. En un minuto estará en `https://TU-USUARIO.github.io/TU-REPO/`.

También funciona igual en GitLab Pages o cualquier hosting estático.

## Tests

Lógica pura (línea de visión, círculo, progresión) verificable en Node:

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
