# Registro de cambios

**Español** · [English](CHANGELOG.md)

Aquí se documentan los cambios importantes del proyecto. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y las versiones siguen `0.MINOR.PATCH` (función nueva → minor, corrección → patch).

## [0.8.0] - Combate, prisioneros y monstruos de ejemplo

### Añadido
- **Bienvenida**: un diario *Bienvenido / Welcome* en un compendio propio (páginas en español e inglés: qué es el sistema, novedades y dónde encontrarlas, aviso de proyecto de aficionado) y un cuadro breve para el DJ la primera vez que entra tras actualizar a una versión nueva, con un botón que abre el diario. No vuelve a salir hasta que cambia la versión.
- **Compendio de monstruos de ejemplo** (*Monstruos (ejemplos)*): 30 criaturas listas para usar (araña, dragones, orco, troll, vampiro, zombi...) como actores de tipo monstruo con nombre bilingüe («Orc / Orco»), CA, MV, DG, PG medios y fórmula de PG (para usar **Tirar PG**), un arma por ataque con su propio daño y una breve nota bilingüe de habilidades especiales en la biografía. Ábrelo desde la barra de Compendios, arrastra una criatura a la escena o usa *Importar todo el contenido* para crear la carpeta completa en tu mundo.
- **Aplicar daño**: la tirada de daño de un ataque muestra un botón **Aplicar N a <objetivo>** que lo resta de los PG del objetivo. Solo puede usarlo el DJ, y una vez.
- **Personajes inconscientes**: un personaje a 0 PG o menos (una vez tirados sus PG) recibe el estado *Inconsciente* y "Inconsciente" en la ficha (y además *Sangrando* y "Herido" por debajo de 0).
- **PJ inconscientes derrotados en el Combat Tracker**: mientras tiene 0 PG o menos, todas las entradas del personaje (también las extra por varios ataques) se marcan como derrotadas, sin calavera, en cada combate que las contenga; al curarlo a más de 0 PG se quita la marca. Aviso: Foundry solo salta el turno de los derrotados si está activado el ajuste del Combat Tracker de saltar derrotados; si no, la entrada solo aparece tachada.
- **Monstruos muertos**: un monstruo a 0 PG o menos recibe una calavera sobre su token, queda derrotado en el *Combat Tracker* y muestra "Muerto" en su ficha. La marca se quita si vuelve a tener más de 0 PG. Cualquier curación quita también la marca de derrotado puesta por una moral fallida.
- **Ataque extra**: cuando un personaje mata a un monstruo con daño aplicado, el chat le recuerda que puede hacer otro ataque al final del asalto.
- **Aviso de primera baja** para el DJ (en privado): el primer personaje o monstruo que cae en cada combate recuerda al DJ que los monstruos comprueban moral (una vez por combate), con un botón de moral por cada monstruo vivo (un solo uso, solo el DJ). Otros dos avisos privados con los mismos botones: cuando cae **la mitad de los monstruos** del combate (muertos o en retirada; una vez por combate) y cuando un monstruo baja a **la mitad de sus PG o menos** (una vez por token, con un solo botón).
- **Moral fallida**: marca todas las entradas del monstruo como derrotadas en el *Combat Tracker* del combate en que está, sin calavera, y un monstruo en retirada así ya no puede ser atacado.
- **Resumen de fin de combate** para el DJ (en privado): monstruos derrotados y sus PX (100 por DG), con botones para **repartir los PX** entre los personajes del combate y para el **descanso del grupo** (los que están por debajo de 0 PG siguen necesitando descanso largo). Los PX de un monstruo muerto no se pierden aunque se borre su token antes del final, y cada token cuenta por separado. Si no queda ningún personaje en pie (o no había ninguno en el combate), el resumen dice **TPK**, lista los monstruos derrotados y sus PX, y no lleva botones.
- **Prisioneros**: el DJ puede hacer prisionero a un personaje (los monstruos pueden tomar prisioneros en vez de matar) con el botón **Capturar** de la ficha (solo lo ve el DJ; **Liberar** lo deshace) o desde el resumen de fin de combate, que ofrece un botón por cada personaje inconsciente. El token recibe el estado *Prisionero*, el jugador dueño y el DJ reciben un aviso privado (el sistema no crea ningún personaje nuevo), todas sus entradas del Combat Tracker quedan derrotadas (sin calavera; al liberarlo se restauran salvo que siga a 0 PG o menos) y no puede atacar, tirar el daño desde el botón del chat, tirar iniciativa, usar pergaminos, tirar sigilo, salvación, peligros o PG, subir de nivel ni descansar. Un prisionero no cuenta para el reparto de PX ni el descanso del grupo, y si todos los personajes están inconscientes o presos el resumen dice TPK. Si capturas a un personaje desde el resumen, **Dar PX** y **Descanso del grupo** lo excluyen igualmente (se vuelve a filtrar al pulsar; los PX se reparten entre los que quedan, y si no queda ninguno avisa y no gasta el botón; el texto del botón no se actualiza).
- **PX que faltan para subir de nivel**: junto al campo de PX la ficha muestra cuántos faltan («faltan 1500») o «¡listo para subir!».
- **Armas de monstruo con daño libre**: un arma en la ficha de un monstruo tiene un campo opcional **Daño (libre)** (ej. `1d6+1d6`, `3d10`); su botón de ataque y el botón de daño del chat lo usan. Vacío: el daño de la categoría. Las armas de personaje no cambian.
- **Fórmula de PG del monstruo** (ej. `4d8+4`) en su ficha, con un botón **Tirar PG** que publica la tirada y fija PG actuales y máximos al total. El botón desaparece tras tirar y vuelve si se cambia la fórmula.
- **Línea en el Combat Tracker** bajo cada combatiente, al estilo de las reglas: CA · DG · #AT · D.

### Cambiado
- **Nivel y #AT bloqueados en combate**: mientras un personaje o monstruo tenga una entrada en cualquier combate (también sin empezar), el campo nivel, el botón **Subir de nivel** y el campo **#AT** del monstruo no pueden cambiar, ni siquiera el DJ (campos de solo lectura y un aviso; una actualización por API revierte esos dos valores con el mismo aviso). Hay que sacar al actor del combate, cambiarlo y volver a meterlo. Las armas y el resto de la ficha siguen editables. Un personaje que entra al combate ya inconsciente o preso queda derrotado en todas sus entradas.
- **Atacar exige un objetivo**: sin un token marcado (pasa el ratón por encima y pulsa T), con varios objetivos o contra uno que ya está fuera de combate, el ataque no se tira y un aviso explica por qué. Un personaje a 0 PG o menos, o un monstruo muerto, no puede atacar.
- El mensaje de ataque muestra el nombre del objetivo, y el **botón de daño solo aparece con un impacto**. Se tira una vez, y solo puede hacerlo el dueño del atacante o el DJ (nadie si el atacante ya no existe).
- Los botones del chat de un solo uso reclaman su uso antes de actuar, así que dos pulsaciones rápidas no repiten la acción.
- **La salvación es estricta**: solo se supera con un d20 **menor que** nivel + 4 (igual falla), como dicen las reglas. Sigilo, proezas y ataque no cambian.
- **Los pergaminos ya no tiran daño**: conservan nombre, nivel del conjuro y descripción, y su efecto se resuelve a mano. Un personaje inconsciente no puede usarlos.
- **Mantenimiento** (sin efecto en el juego): comentarios del código cortos y en inglés; `release.sh` acepta la versión como argumento e incluye la carpeta `packs`; un `.gitignore` para restos de compilación y pruebas; resumen de reglas (`docs/reglas.md`), notas de combate (`docs/combate.md`) y guía de pruebas a mano en `docs/`; `scripts/build-packs.mjs` construye el compendio desde `packs/_source` y `scripts/check.mjs` lo valida.
- El botón de PX del resumen de fin de combate actualiza su texto al capturar a un personaje desde el resumen, y los campos de PG siguen legibles en fichas estrechas (las estadísticas se envuelven).

## [0.7.0] - Acciones fáciles, iniciativa por ataque, pergaminos y armas iniciales

### Añadido
- Botón **Fácil (1d10)** junto a sigilo y proezas, para las acciones que el DJ considere fáciles.
- **Iniciativa por ataque**: un personaje o monstruo con varios ataques entra en el combate una vez por ataque ("Orco · ataque 2") y cada entrada tira su propia iniciativa. Al quitar el token del combate se quitan todas sus entradas.
- **Pergaminos**, un nuevo tipo de objeto con nivel del conjuro, daño opcional como peligro (1d8 / 2d8 / 4d8) y descripción. Un personaje solo puede usarlo si el nivel del conjuro no supera el suyo; se publica en el chat y se gasta.
- El encabezado de las armas muestra el recuento del equipo inicial (tres armas, o dos con escudo) y se pone en rojo si se supera. Se pueden seguir añadiendo armas.

## [0.6.4] - Botón de subir de nivel

### Cambiado
- El botón **Subir de nivel** solo aparece cuando el personaje tiene los PX necesarios.

## [0.6.3] - Descanso por debajo de 0 PG

### Corregido
- **Descansar** ya no restaura los PG de un personaje por debajo de 0 PG, como piden las reglas. Mientras está herido, lo sustituye un botón **Descanso largo** que restaura todos los PG y lo anuncia en el chat.

### Añadido
- Los personajes heridos (por debajo de 0 PG) se ven en rojo con "Herido" en la ficha, y su token recibe el estado *Sangrando*.

## [0.6.2] - URLs del manifiesto

### Añadido
- `url`, `manifest` y `download` en `system.json`, para que Foundry pueda instalar y actualizar el sistema desde las *releases* de GitHub.

## [0.6.1] - Corrección de las traducciones

### Corregido
- La interfaz mostraba las claves (`SOTU.Sheet.Name`…) en vez del texto. La clave `SOTU.Sheet` era a la vez un texto y el padre de otras claves, lo que hacía que Foundry descartara todo el archivo de idioma. Ahora es `SOTU.SheetLabel`.

## [0.6.0] - Versión inicial

### Añadido
- Manifiesto del sistema para Foundry VTT (compatible con v13, verificado en v14), basado en las reglas de *Searchers of the Unknown* de Nicolas Dessaux.
- Tipos de actor **personaje** y **monstruo**, y tipo de objeto **arma**.
- **CA y MV calculados** a partir de la armadura y el escudo; número de ataques según el nivel; XP necesaria para subir de nivel (2000 × nivel).
- Los personajes **empiezan en nivel 1 y tiran 1d8 PG**. Tras cada subida de nivel, un botón vuelve a tirar todos los dados de golpe y se conserva el mejor total.
- Tiradas: **ataque** (d20 ≤ CA del objetivo + nivel, usa el token marcado, con botón de daño), **sigilo y proezas**, **salvación**, **peligros** (1d8 / 2d8 / 4d8), **moral** de monstruos, **descanso** y **subida de nivel**.
- **Iniciativa** `1d10 + CA`.
- Armas como objetos, con daño según la categoría (d4, d6, d8, d10).
- Selector de **raza** (humano, enano, hobbit, elfo), sin efecto en las reglas.
- **Ficha con dos pestañas**: Ficha y Trasfondo (los monstruos tienen Ficha y Descripción).
- Soporte completo en **español e inglés**: `lang/en.json` y `lang/es.json`, con fichas, mensajes del chat, avisos y tipos de documento localizados. Otros idiomas usan el inglés.
- `README.md` y `README.es.md`, `LICENSE` (MIT) y este registro de cambios.
- Dice So Nice y Dice Tray declarados como módulos recomendados.
