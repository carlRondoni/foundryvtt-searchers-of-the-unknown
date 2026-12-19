import { SotuActor } from "./module/actor.mjs";
import { CharacterData, MonsterData, WeaponData, ScrollData } from "./module/data.mjs";
import { SotuActorSheet, SotuItemSheet } from "./module/sheets.mjs";
import { SYSTEM_ID, loc } from "./module/config.mjs";
import { esc, whisperGM, applyButton, captureButton } from "./module/chat.mjs";

/** Combate: un PJ prisionero no tira iniciativa (ni solo ni con "tirar todos"). */
class SotuCombat extends Combat {
  async rollInitiative(ids, options) {
    const list = typeof ids === "string" ? [ids] : ids;
    const allowed = list.filter(id => !this.combatants.get(id)?.actor?.captured);
    if (allowed.length < list.length && !allowed.length) {
      const actor = this.combatants.get(list[0])?.actor;
      ui.notifications.warn(loc("SOTU.Notify.Captured", { name: actor?.name }));
    }
    return allowed.length ? super.rollInitiative(allowed, options) : this;
  }
}

Hooks.once("init", () => {
  console.log("Searchers of the Unknown | Inicializando / Initializing");

  CONFIG.Actor.documentClass = SotuActor;
  CONFIG.Combat.documentClass = SotuCombat;
  CONFIG.Actor.dataModels = { character: CharacterData, monster: MonsterData };
  CONFIG.Item.dataModels = { weapon: WeaponData, scroll: ScrollData };

  // Estado propio del PJ prisionero (el nombre es una clave de idioma: Foundry la traduce al mostrarla)
  CONFIG.statusEffects.push({ id: "captured", name: "SOTU.Status.Captured", img: "icons/svg/net.svg" });

  // Iniciativa: 1d10 + CA. "decimals" solo indica los decimales que se muestran.
  CONFIG.Combat.initiative = { formula: "1d10 + @ac", decimals: 2 };

  const { DocumentSheetConfig } = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, SotuActorSheet, {
    types: ["character", "monster"], makeDefault: true, label: "SOTU.SheetLabel"
  });
  DocumentSheetConfig.registerSheet(Item, SYSTEM_ID, SotuItemSheet, {
    types: ["weapon", "scroll"], makeDefault: true, label: "SOTU.SheetLabel"
  });
});

/* -------------------------------------------- */
/*  Combate                                     */
/* -------------------------------------------- */

// Iniciativa por ataque: quien tiene varios #AT entra en el combate una vez por ataque
Hooks.on("createCombatant", (combatant, options, userId) => {
  if (userId !== game.user.id || options.sotuExtra) return;
  const actor = combatant.actor;
  const attacks = actor?.system.attacks ?? 1;
  const { tokenId, sceneId, actorId, hidden } = combatant;
  const base = combatant.name;
  const extra = Array.from({ length: attacks - 1 }, (_, i) => ({
    tokenId, sceneId, actorId, hidden,
    name: loc("SOTU.Combat.AttackN", { name: base, n: i + 2 })
  }));
  (async () => {
    if (extra.length) await combatant.parent.createEmbeddedDocuments("Combatant", extra, { sotuExtra: true });
    // Un PJ que entra ya inconsciente o preso queda derrotado en todas sus entradas
    if (actor?.type === "character") await actor.syncDowned();
  })();
});

// La ficha bloquea nivel y #AT mientras el actor está en combate: se redibuja al entrar o salir
const refreshSheets = combatant => {
  const actor = combatant.actor;
  if (actor) Object.values(actor.apps ?? {}).forEach(app => app.render());
};
Hooks.on("createCombatant", refreshSheets);
Hooks.on("deleteCombatant", refreshSheets);
Hooks.on("deleteCombat", combat => combat.combatants.forEach(refreshSheets));

// Línea de resumen (CA · DG · #AT · D) bajo el nombre de cada combatiente
Hooks.on("renderCombatTracker", (app, html) => {
  const combat = app.viewed;
  if (!combat) return;
  html.querySelectorAll("li.combatant[data-combatant-id]").forEach(li => {
    const actor = combat.combatants.get(li.dataset.combatantId)?.actor;
    const name = li.querySelector(".token-name .name");
    if (!actor || !name || li.querySelector(".sotu-combat-line")) return;
    const line = document.createElement("div");
    line.className = "sotu-combat-line";
    line.textContent = actor.combatSummary;
    name.after(line);
  });
});

// La línea depende de la armadura, el nivel y las armas: redibuja el tracker si cambian
const refreshTracker = actor => {
  if (actor && ui.combat?.viewed?.getCombatantsByActor(actor).length) ui.combat.render();
};
Hooks.on("updateActor", actor => refreshTracker(actor));
for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, item => refreshTracker(item.parent));

// Fin del combate: resumen privado para el DJ con los PX y el descanso del grupo
Hooks.on("deleteCombat", (combat, options, userId) => {
  if (userId === game.user.id && game.user.isGM) combatEndSummary(combat);
});

async function combatEndSummary(combat) {
  // Personajes: un actor puede tener varias entradas (iniciativa por ataque), se agrupan por actor
  const all = [...new Map(combat.combatants
    .filter(c => c.actor?.type === "character").map(c => [c.actor.uuid, c.actor])).values()];
  // Los prisioneros no cuentan para el reparto de PX ni el descanso
  const pcs = all.filter(a => !a.captured);

  // Monstruos derrotados: los anotados al caer (con sus PX, por si se borró el token) más los que
  // siguen en el combate. Cada token cuenta aparte; las entradas extra comparten tokenId.
  const beaten = new Map(Object.entries(combat.getFlag(SYSTEM_ID, "beaten") ?? {}));
  for (const c of combat.combatants) {
    const actor = c.actor;
    if (actor?.type !== "monster" || beaten.has(c.tokenId) || !(actor.dead || c.defeated)) continue;
    beaten.set(c.tokenId, { name: c.token?.name ?? actor.name, xp: actor.system.xpValue });
  }
  const list = [...beaten.values()];
  const xp = list.reduce((sum, m) => sum + m.xp, 0);

  let content = `${loc("SOTU.Chat.CombatEnd")}<br>`;
  // TPK: sin personajes en el combate o todos a 0 PG o menos. Sin botones.
  const tpk = !pcs.length || pcs.every(a => a.knockedOut);
  if (tpk) content += `${loc("SOTU.Chat.CombatTPK")}<br>`;
  content += list.length
    ? loc("SOTU.Chat.CombatDefeated", { list: list.map(m => esc(m.name)).join(", "), xp })
    : loc("SOTU.Chat.CombatNoDefeated");
  // Un botón para capturar a cada PJ inconsciente (también en el TPK)
  const downed = pcs.filter(a => a.knockedOut);
  if (downed.length) content += `<br>${downed.map(captureButton).join("<br>")}`;
  if (tpk) return void await whisperGM(content);

  const share = Math.floor(xp / pcs.length);
  const remainder = xp - share * pcs.length;
  const ids = pcs.map(a => a.uuid).join(",");
  if (remainder) content += `<br>${loc("SOTU.Chat.XPRemainder", { n: remainder })}`;
  if (share) {
    content += `<br><button type="button" data-sotu-xp="${share}" data-total="${xp}" data-pcs="${ids}">`
      + `${loc("SOTU.Chat.XPShare", { xp: share, n: pcs.length })}</button>`;
  }
  content += `<br><button type="button" data-sotu-rest data-pcs="${ids}">${loc("SOTU.Chat.PartyRest")}</button>`;
  await whisperGM(content);
}

/** Actores a partir de la lista de uuid de un botón. */
const actorsOf = async btn => (await Promise.all(btn.dataset.pcs.split(",").map(uuid => fromUuid(uuid)))).filter(a => a);

/** Igual, pero sin los prisioneros de ahora (se pudo capturar después de terminar el combate). */
const freePcsOf = async btn => (await actorsOf(btn)).filter(a => !a.captured);

/* -------------------------------------------- */
/*  Botones de los mensajes de chat             */
/* -------------------------------------------- */

/**
 * Prepara un botón que solo se usa una vez. Si ya está usado lo desactiva con el texto indicado.
 * Al pulsarlo reclama el uso ANTES de actuar (así dos pulsaciones casi simultáneas no ejecutan la
 * acción dos veces) y lo deshace si la acción falla o devuelve false.
 * - `canUse`: comprobación previa (async); si devuelve false no se reclama nada.
 * - `actorUuid`: el uso se guarda en el mensaje; si quien pulsa no puede editarlo (es dueño del
 *   actor pero no autor), se guarda en un flag del actor (`spent.<id del mensaje>`), que sí puede editar.
 */
/** Botones de un solo uso en curso (clave mensaje:flag). */
const ONCE_LOCKS = new Set();

function onceButton(message, btn, flag, doneText, action, { gmOnly = false, canUse, actorUuid } = {}) {
  const spentKey = `spent.${message.id}`;
  const spent = () => message.getFlag(SYSTEM_ID, flag)
    || (actorUuid && fromUuidSync(actorUuid)?.getFlag(SYSTEM_ID, spentKey));
  const markDone = () => { btn.disabled = true; btn.textContent = loc(doneText); };

  if (spent()) return markDone();
  if (gmOnly && !game.user.isGM) {
    btn.disabled = true;
    btn.textContent = `${btn.textContent} · ${loc("SOTU.Chat.ApplyGMOnly")}`;
    return;
  }

  const claim = async on => {
    if (message.isOwner || !actorUuid) {
      return on ? message.setFlag(SYSTEM_ID, flag, true) : message.unsetFlag(SYSTEM_ID, flag);
    }
    const actor = await fromUuid(actorUuid);
    const path = `flags.${SYSTEM_ID}.${spentKey}`;
    return actor.update({ [path]: on ? true : new foundry.data.operators.ForcedDeletion() });
  };

  // Cerrojo síncrono compartido por todas las copias del botón (notificación, barra lateral...):
  // el flag solo cambia tras un await, así que dos pulsaciones en el mismo tick lo verían libre.
  const lockKey = `${message.id}:${flag}`;
  btn.addEventListener("click", async () => {
    if (spent()) return markDone();
    if (ONCE_LOCKS.has(lockKey)) return;
    ONCE_LOCKS.add(lockKey);
    let claimed = false;
    try {
      btn.disabled = true;
      if (canUse && await canUse() === false) return void (btn.disabled = false);
      await claim(true);
      claimed = true;
      const result = await action();
      if (result === false) {
        await claim(false);
        claimed = false;
        btn.disabled = false;
        return;
      }
      markDone();
    } catch (err) {
      if (claimed) await claim(false).catch(() => {});
      btn.disabled = false;
      throw err;
    } finally {
      ONCE_LOCKS.delete(lockKey);
    }
  });
}

Hooks.on("renderChatMessageHTML", (message, html) => {
  // Daño: solo el dueño del atacante, y una sola vez. Si el actor ya no existe, nadie.
  html.querySelectorAll("[data-sotu-damage]").forEach(btn => {
    const { targetUuid, targetName, actorUuid } = btn.dataset;
    let actor;
    onceButton(message, btn, "damageRolled", "SOTU.Chat.DamageRolled", async () => {
      const roll = await new Roll(btn.dataset.sotuDamage).evaluate();
      // Los ataques de antes de la 0.8.0 no guardan el objetivo: sin botón Aplicar
      const flavor = targetUuid
        ? `${loc("SOTU.Chat.DamageTo", { name: esc(targetName) })}<br>${applyButton(roll.total, targetUuid, targetName, actorUuid)}`
        : loc("SOTU.Chat.DamageFlavor");
      await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor });
    }, {
      actorUuid,
      canUse: async () => {
        actor = await fromUuid(actorUuid);
        if (actor?.captured) {
          ui.notifications.warn(loc("SOTU.Notify.Captured", { name: actor.name }));
          return false;
        }
        if (actor?.isOwner) return true;
        ui.notifications.warn(loc("SOTU.Notify.NotYourAttack"));
        return false;
      }
    });
  });

  // Aplicar el daño: solo el DJ, una vez. Pasa el atacante para el ataque extra al matar.
  html.querySelectorAll("[data-sotu-apply]").forEach(btn => {
    onceButton(message, btn, "applied", "SOTU.Chat.DamageApplied", async () => {
      const target = await fromUuid(btn.dataset.targetUuid);
      if (!target) return false;
      await target.update(
        { "system.hp.value": target.system.hp.value - Number(btn.dataset.sotuApply) },
        { sotuAttacker: btn.dataset.actorUuid }
      );
    }, { gmOnly: true });
  });

  // Primera baja: moral de un monstruo (un botón por token), solo el DJ y una vez
  html.querySelectorAll("[data-sotu-morale]").forEach(btn => {
    let actor, token;
    onceButton(message, btn, `moraleRolled-${btn.dataset.tokenId}`, "SOTU.Chat.MoraleRolled", () => actor.morale(), {
      gmOnly: true,
      canUse: async () => {
        token = await fromUuid(btn.dataset.tokenUuid);
        actor = token?.actor;
        if (actor && !actor.dead && !actor.retreated) return true;
        ui.notifications.warn(loc("SOTU.Notify.MoraleDown", { name: token?.name ?? btn.dataset.tokenId }));
        return false;
      }
    });
  });

  // Fin del combate: capturar a un PJ inconsciente (solo el DJ, una vez por personaje)
  html.querySelectorAll("[data-sotu-capture]").forEach(btn => {
    onceButton(message, btn, `captureDone-${btn.dataset.actorId}`, "SOTU.Chat.CaptureDone", async () => {
      const actor = await fromUuid(btn.dataset.actorUuid);
      if (!actor || actor.captured) return false;
      await actor.setCaptured(true);
    }, { gmOnly: true });
  });

  // Fin del combate: repartir PX
  html.querySelectorAll("[data-sotu-xp]").forEach(btn => {
    let pcs = [];
    onceButton(message, btn, "xpGiven", "SOTU.Chat.XPGiven", async () => {
      // Reparto a partes iguales entre los que no son prisioneros en este momento
      const xp = Math.floor(Number(btn.dataset.total) / pcs.length);
      for (const actor of pcs) await actor.update({ "system.xp": actor.system.xp + xp });
    }, {
      gmOnly: true,
      canUse: async () => {
        pcs = await freePcsOf(btn);
        if (pcs.length) return true;
        ui.notifications.warn(loc("SOTU.Notify.NoFreePcs"));
        return false;
      }
    });
  });

  // Fin del combate: descanso del grupo (los heridos necesitan descanso largo)
  html.querySelectorAll("[data-sotu-rest]").forEach(btn => {
    let pcs = [];
    onceButton(message, btn, "restDone", "SOTU.Chat.Done", async () => {
      const rested = pcs.filter(a => !a.wounded);
      const needLong = pcs.filter(a => a.wounded);
      for (const actor of rested) await actor.rest();
      let content = rested.length
        ? loc("SOTU.Chat.PartyRested", { list: rested.map(a => esc(a.name)).join(", ") })
        : loc("SOTU.Chat.PartyRestedNone");
      if (needLong.length) content += `<br>${loc("SOTU.Chat.PartyNeedLongRest", { list: needLong.map(a => esc(a.name)).join(", ") })}`;
      await ChatMessage.create({ content });
    }, {
      gmOnly: true,
      canUse: async () => {
        pcs = await freePcsOf(btn);
        if (pcs.length) return true;
        ui.notifications.warn(loc("SOTU.Notify.NoFreePcs"));
        return false;
      }
    });
  });
});
