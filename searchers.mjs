import { SotuActor } from "./module/actor.mjs";
import { CharacterData, MonsterData, WeaponData, ScrollData } from "./module/data.mjs";
import { SotuActorSheet, SotuItemSheet } from "./module/sheets.mjs";
import { SYSTEM_ID, loc } from "./module/config.mjs";
import { esc, whisperGM, applyButton, captureButton } from "./module/chat.mjs";

/** A captured PC does not roll initiative (alone or with roll-all). */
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

  // The name is a lang key: Foundry localizes it when showing it
  CONFIG.statusEffects.push({ id: "captured", name: "SOTU.Status.Captured", img: "icons/svg/net.svg" });

  // "decimals" only sets the displayed decimals
  CONFIG.Combat.initiative = { formula: "1d10 + @ac", decimals: 2 };

  // Last version whose welcome box this client has seen
  game.settings.register(SYSTEM_ID, "welcomeSeen", { scope: "client", config: false, type: String, default: "" });

  const { DocumentSheetConfig } = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, SotuActorSheet, {
    types: ["character", "monster"], makeDefault: true, label: "SOTU.SheetLabel"
  });
  DocumentSheetConfig.registerSheet(Item, SYSTEM_ID, SotuItemSheet, {
    types: ["weapon", "scroll"], makeDefault: true, label: "SOTU.SheetLabel"
  });
});


// Initiative per attack: one combatant per #AT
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
    // A PC joining already unconscious or captured is defeated in all its entries
    if (actor?.type === "character") await actor.syncDowned();
  })();
});

// The sheet locks level and #AT while in combat: redraw on enter/leave
const refreshSheets = combatant => {
  const actor = combatant.actor;
  if (actor) Object.values(actor.apps ?? {}).forEach(app => app.render());
};
Hooks.on("createCombatant", refreshSheets);
Hooks.on("deleteCombatant", refreshSheets);
Hooks.on("deleteCombat", combat => combat.combatants.forEach(refreshSheets));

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

// The line depends on armor, level and weapons: redraw the tracker on change
const refreshTracker = actor => {
  if (actor && ui.combat?.viewed?.getCombatantsByActor(actor).length) ui.combat.render();
};
Hooks.on("updateActor", actor => refreshTracker(actor));
for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, item => refreshTracker(item.parent));

Hooks.on("deleteCombat", (combat, options, userId) => {
  if (userId === game.user.id && game.user.isGM) combatEndSummary(combat);
});

async function combatEndSummary(combat) {
  // A PC may have several entries (initiative per attack): group by actor
  const all = [...new Map(combat.combatants
    .filter(c => c.actor?.type === "character").map(c => [c.actor.uuid, c.actor])).values()];
  // Captured PCs do not count for XP or rest
  const pcs = all.filter(a => !a.captured);

  // Defeated monsters: those noted when they fell (XP kept if the token is deleted) plus those still in combat; extra entries share tokenId
  const beaten = new Map(Object.entries(combat.getFlag(SYSTEM_ID, "beaten") ?? {}));
  for (const c of combat.combatants) {
    const actor = c.actor;
    if (actor?.type !== "monster" || beaten.has(c.tokenId) || !(actor.dead || c.defeated)) continue;
    beaten.set(c.tokenId, { name: c.token?.name ?? actor.name, xp: actor.system.xpValue });
  }
  const list = [...beaten.values()];
  const xp = list.reduce((sum, m) => sum + m.xp, 0);

  let content = `${loc("SOTU.Chat.CombatEnd")}<br>`;
  // TPK: no PCs in combat, or all at 0 HP or less; no buttons
  const tpk = !pcs.length || pcs.every(a => a.knockedOut);
  if (tpk) content += `${loc("SOTU.Chat.CombatTPK")}<br>`;
  content += list.length
    ? loc("SOTU.Chat.CombatDefeated", { list: list.map(m => esc(m.name)).join(", "), xp })
    : loc("SOTU.Chat.CombatNoDefeated");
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

const actorsOf = async btn => (await Promise.all(btn.dataset.pcs.split(",").map(uuid => fromUuid(uuid)))).filter(a => a);

/** Same, minus current captives (one may be captured after the combat ended). */
const freePcsOf = async btn => (await actorsOf(btn)).filter(a => !a.captured);


// One-use button: claims the use BEFORE acting (so double clicks cannot run it twice) and undoes it if the action fails
// One-use buttons in flight (message:flag)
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

  // Sync lock shared by all copies of the button: the flag only changes after an await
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
  // Damage: only the attacker's owner, once
  html.querySelectorAll("[data-sotu-damage]").forEach(btn => {
    const { targetUuid, targetName, actorUuid } = btn.dataset;
    let actor;
    onceButton(message, btn, "damageRolled", "SOTU.Chat.DamageRolled", async () => {
      const roll = await new Roll(btn.dataset.sotuDamage).evaluate();
      // Attacks from before 0.8.0 have no target: no Apply button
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

  // Apply damage: GM only, once; passes the attacker for the extra attack on a kill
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

  // First casualty: monster morale (one button per token), GM only, once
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

  html.querySelectorAll("[data-sotu-capture]").forEach(btn => {
    onceButton(message, btn, `captureDone-${btn.dataset.actorId}`, "SOTU.Chat.CaptureDone", async () => {
      const actor = await fromUuid(btn.dataset.actorUuid);
      if (!actor || actor.captured) return false;
      await actor.setCaptured(true);
      // The once-flag re-rendered the message: refresh the live XP buttons, not the stale ones
      document.querySelectorAll(`[data-message-id="${message.id}"] [data-sotu-xp]`).forEach(b => b.refreshXpLabel?.());
    }, { gmOnly: true });
  });

  html.querySelectorAll("[data-sotu-xp]").forEach(btn => {
    let pcs = [];
    // Label follows the current free characters (a capture can happen after the summary)
    btn.refreshXpLabel = async () => {
      if (btn.disabled && message.getFlag(SYSTEM_ID, "xpGiven")) return;
      const free = await freePcsOf(btn);
      btn.textContent = free.length
        ? loc("SOTU.Chat.XPShare", { xp: Math.floor(Number(btn.dataset.total) / free.length), n: free.length })
        : loc("SOTU.Chat.XPShareNone");
    };
    onceButton(message, btn, "xpGiven", "SOTU.Chat.XPGiven", async () => {
      // Split equally among the non-captives at this moment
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
    if (!message.getFlag(SYSTEM_ID, "xpGiven")) btn.refreshXpLabel();
  });

  // Party rest (wounded need a long rest)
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

// Welcome box for the GM, once per system version
Hooks.once("ready", async () => {
  if (!game.user.isGM || game.settings.get(SYSTEM_ID, "welcomeSeen") === game.system.version) return;
  await game.settings.set(SYSTEM_ID, "welcomeSeen", game.system.version);
  const items = ["SOTU.Welcome.Item1", "SOTU.Welcome.Item2", "SOTU.Welcome.Item3", "SOTU.Welcome.Item4"].map(k => `<li>${esc(loc(k))}</li>`).join("");
  await foundry.applications.api.DialogV2.wait({
    window: { title: loc("SOTU.Welcome.Title") },
    content: `<p>${esc(loc("SOTU.Welcome.Intro", { version: game.system.version }))}</p><p><b>${esc(loc("SOTU.Welcome.Highlights"))}</b></p><ul>${items}</ul>`,
    buttons: [
      {
        action: "open", label: loc("SOTU.Welcome.Open"), icon: "fa-solid fa-book-open", default: true,
        callback: async () => {
          // Open the first entry of the welcome compendium
          const pack = game.packs.get(`${SYSTEM_ID}.welcome`);
          const id = pack?.index.contents[0]?._id ?? (await pack?.getIndex())?.contents[0]?._id;
          const doc = id ? await pack.getDocument(id) : null;
          if (doc) doc.sheet.render(true);
          else ui.notifications.warn(loc("SOTU.Welcome.Missing"));
        }
      },
      { action: "close", label: loc("SOTU.Welcome.Close"), icon: "fa-solid fa-xmark" }
    ],
    rejectClose: false
  });
});
