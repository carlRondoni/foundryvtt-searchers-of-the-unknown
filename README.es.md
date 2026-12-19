# Searchers of the Unknown para Foundry VTT

**Español** · [English](README.md)

![Foundry VTT](https://img.shields.io/badge/Foundry-v13%20%E2%80%93%20v14-orange)
![Versión](https://img.shields.io/badge/versi%C3%B3n-0.8.0-blue)
![Licencia](https://img.shields.io/badge/licencia-MIT-green)

Sistema de juego para [Foundry VTT](https://foundryvtt.com) basado en **Searchers of the Unknown**, la forma mínima de jugar D&D old-school de Nicolas Dessaux: CA descendente, d20 por debajo, PG = dados de golpe y fichas que caben en una línea.

La interfaz es **bilingüe (español / inglés)** y sigue el idioma de Foundry de cada usuario.

## Características

- **CA y MV calculados** a partir de la armadura y el escudo.
- Los personajes empiezan en **nivel 1 y tiran 1d8 PG**. Al subir de nivel se vuelven a tirar todos los dados de golpe y se conserva el mejor total.
- Número de ataques según el nivel (1, 2 en nivel 5, 3 en nivel 9...).
- Tiradas integradas: **ataque** (d20 ≤ CA del objetivo + nivel; primero marca un token con **T**, que sustituye al objetivo anterior, o con la herramienta de diana), **sigilo y proezas** (con versión **fácil** de 1d10), **salvación** (d20 menor que nivel + 4), **peligros** (1d8 / 2d8 / 4d8) y **moral** de monstruos.
- **Descansar** restaura todos los PG. Un personaje por debajo de 0 PG necesita un **descanso largo**, y se marca como herido en la ficha y en el token (*Sangrando*).
- **Combate**: el botón de daño solo aparece con un impacto, y el DJ lo aplica al objetivo desde el chat. Un personaje a 0 PG o menos queda **inconsciente**; un monstruo a 0 PG o menos, **muerto** (calavera y derrotado en el *Combat Tracker*). Al matar a un monstruo, el chat recuerda el ataque extra. El DJ recibe un aviso privado de moral con la primera baja de cada combate (con un botón de moral por monstruo vivo; también cuando cae la mitad de los monstruos y cuando un monstruo baja a la mitad de sus PG), y una moral fallida marca al monstruo como derrotado (y ya no se le puede atacar). El DJ puede hacer **prisionero** a un personaje (Capturar/Liberar en la ficha, o desde el resumen de fin de combate): no puede actuar y queda fuera del reparto de PX y del descanso del grupo.
- **Bienvenida**: un diario *Bienvenido / Welcome* en el compendio del sistema y un cuadro para el DJ una sola vez tras cada actualización.
- **Monstruos de ejemplo**: un compendio con 30 criaturas listas para usar (cifras, fórmula de PG, un arma por ataque y notas de sus habilidades en la biografía).
- **Monstruos**: las armas de la ficha de un monstruo pueden tener su propio daño libre (ej. `1d6+1d6`), y la ficha guarda una fórmula de PG con un botón **Tirar PG** de una sola vez.
- **Fin del combate**: un resumen privado para el DJ con los monstruos derrotados y botones para repartir los PX y para el descanso del grupo (sin botones y con una línea **TPK** si no queda ningún personaje en pie).
- **PX que faltan para subir de nivel** junto al campo de PX de la ficha.
- **Línea en el *Combat Tracker*** bajo cada combatiente: CA · DG · #AT · D.
- **Iniciativa** `1d10 + CA`. Los personajes y monstruos con varios ataques entran en el combate una vez por ataque, así que tiran la iniciativa varias veces. Mientras un personaje o monstruo está en un combate, su nivel (personajes) y sus #AT (monstruos) están bloqueados.
- Armas como objetos (pequeña d4, distancia d6, cuerpo a cuerpo d8, dos manos d10). La ficha las cuenta frente al equipo inicial: tres armas, o dos y un escudo.
- **Pergaminos**: un solo uso, y solo si el nivel del conjuro no supera al del personaje. Su efecto se resuelve a mano.
- Selector de **raza** (humano, enano, hobbit, elfo), sin efecto en las reglas.
- Ficha con dos pestañas: **Ficha** y **Trasfondo**.

## Módulos recomendados

Se declaran como recomendados en el manifiesto; el sistema funciona sin ellos.

| Módulo | Para qué |
|---|---|
| [Dice So Nice](https://foundryvtt.com/packages/dice-so-nice) | Dados 3D animados en todas las tiradas |
| [Dice Tray](https://foundryvtt.com/packages/dice-calculator) | Atajos de dados en el chat (d4, d6, d8, d10, d20) |

## Instalación

**Con la URL del manifiesto** (cuando haya una *release* publicada):

1. En Foundry: *Game Systems → Install System*.
2. Pega en *Manifest URL*:
   ```
   https://github.com/carlRondoni/foundryvtt-searchers-of-the-unknown/releases/latest/download/system.json
   ```

**Manual:**

1. Descarga el `.zip` de la última *release*.
2. Descomprímelo en `Data/systems/` de modo que quede `Data/systems/searchers-of-the-unknown/system.json`.
3. Reinicia Foundry y crea un mundo con este sistema.

> La carpeta del sistema debe llamarse **`searchers-of-the-unknown`** (el `id` del sistema), aunque el repositorio se llame distinto.

## Estructura del proyecto

```
searchers-of-the-unknown/
├── system.json          manifiesto
├── searchers.mjs        punto de entrada (registro, hooks)
├── lang/                en.json, es.json
├── module/
│   ├── config.mjs       armaduras, armas, razas
│   ├── data.mjs         modelos de datos (personaje, monstruo, arma, pergamino)
│   ├── actor.mjs        tiradas y reglas
│   ├── chat.mjs         mensajes y botones del chat
│   └── sheets.mjs       fichas de actor y de objeto
├── templates/           plantillas Handlebars
├── packs/               compendio de monstruos de ejemplo (+ _source/ JSON)
├── scripts/             check.mjs (comprobaciones), build-packs.mjs
├── docs/                resumen de reglas, notas de combate, registro de tareas
└── styles/              CSS
```

## Créditos y licencias

- **Searchers of the Unknown** es obra de Nicolas Dessaux. Este proyecto es un trabajo de aficionado, sin ánimo de lucro y no afiliado a su autor. Este repositorio no incluye el texto del juego: para jugar necesitas el manual original.
- *Dungeons & Dragons* es marca registrada de Wizards of the Coast. Este proyecto no está afiliado a ellos ni reclama derechos sobre la marca.
- *Foundry Virtual Tabletop* es marca de Foundry Gaming LLC. Este proyecto no está afiliado a ellos.
- El **código** se publica bajo licencia [MIT](LICENSE).
