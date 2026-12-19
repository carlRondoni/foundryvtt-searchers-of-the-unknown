import { SYSTEM_ID, loc } from "./config.mjs";
import { esc, whisperGM, moraleButton } from "./chat.mjs";

export class SotuActor extends Actor {

  /** Roll data: initiative uses @ac. */
  getRollData() {
    const s = this.system;
    return { ac: s.ac ?? 0, mv: s.mv ?? 0, hd: s.hd ?? 1, level: s.hd ?? 1 };
  }

  /** Wounded: PC below 0 HP; a normal rest does not heal it. */
  get wounded() {
    return this.type === "character" && this.system.hp.max > 0 && this.system.hp.value < 0;
  }

  /** Unconscious: PC at 0 HP or less; a PC with no HP rolled yet (max 0) counts as standing. */
  get knockedOut() {
    return this.type === "character" && this.system.hp.max > 0 && this.system.hp.value <= 0;
  }

  /** Retreating monster: defeated in some combat (failed morale) despite having HP. */
  get retreated() {
    return this.type === "monster" && game.combats.some(c => c.getCombatantsByActor(this).some(e => e.defeated));
  }

  get dead() {
    return this.type === "monster" && this.system.hp.value <= 0;
  }

  get captured() {
    return this.type === "character" && this.system.captured;
  }

  get outOfCombat() {
    return this.knockedOut || this.dead || this.captured;
  }

  /** In combat: has a combatant in any combat; an unlinked token counts only its own (getCombatantsByActor). */
  get inCombat() {
    return game.combats.some(c => c.getCombatantsByActor(this).length);
  }

  get combatSummary() {
    const s = this.system;
    const damage = this.type === "character"
      ? [...new Set(this.itemTypes.weapon.map(w => w.system.damage))].join(", ") || "—"
      : s.damage;
    return loc("SOTU.Combat.Summary", { ac: s.ac, hd: s.hd, attacks: s.attacks, damage });
  }

  get speaker() {
    return ChatMessage.getSpeaker({ actor: this });
  }


  /** Stores the previous HP so _onUpdate knows if it fell or recovered. */
  async _preUpdate(changes, options, user) {
    if ((await super._preUpdate(changes, options, user)) === false) return false;
    // Safety net: the number of attacks cannot change in combat
    const locked = this.type === "character" ? "system.level" : "system.attacks";
    if (foundry.utils.hasProperty(changes, locked) && this.inCombat) {
      const value = foundry.utils.getProperty(changes, locked);
      foundry.utils.setProperty(changes, locked, foundry.utils.getProperty(this._source, locked));
      if (value !== foundry.utils.getProperty(this._source, locked)) {
        ui.notifications.warn(loc("SOTU.Notify.InCombat", { name: this.name }));
      }
    }
    // A changed monster HP formula can be rolled again
    if (this.type === "monster" && foundry.utils.hasProperty(changes, "system.hpFormula")
      && !foundry.utils.hasProperty(changes, "system.hpRolled")
      && changes.system.hpFormula !== this._source.system.hpFormula) {
      foundry.utils.setProperty(changes, "system.hpRolled", false);
    }
    if (foundry.utils.hasProperty(changes, "system.hp.value")) options.sotuOldHp = this.system.hp.value;
  }

  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    // Only the client that made the change, so it is not repeated per connected player
    if (userId !== game.user.id) return;
    if (this.type === "character" && changed.system?.captured !== undefined) this.#capturedChanged();
    if (changed.system?.hp === undefined) return;
    const oldHP = options.sotuOldHp;
    if (this.type === "character") {
      this.toggleStatusEffect("unconscious", { active: this.knockedOut });
      this.toggleStatusEffect("bleeding", { active: this.wounded });
      this.#syncDowned();
      if (typeof oldHP === "number" && oldHP > 0 && this.knockedOut) this.#firstDeath();
      return;
    }
    // The defeated status also marks the combatant as defeated in the tracker
    this.toggleStatusEffect(CONFIG.specialStatusEffects.DEFEATED, { active: this.dead, overlay: true });
    if (typeof oldHP === "number") this.#monsterHPChanged(oldHP, options.sotuAttacker);
  }

  async #monsterHPChanged(oldHP, attackerUuid) {
    const { value } = this.system.hp;

    if (oldHP > 0 && value <= 0) {
      await this.#syncBeaten(true);
      const attacker = attackerUuid ? await fromUuid(attackerUuid) : null;
      if (attacker?.type === "character") {
        await ChatMessage.create({
          speaker: ChatMessage.getSpeaker({ actor: attacker }),
          content: loc("SOTU.Chat.ExtraAttack", { name: esc(attacker.name), target: esc(this.name) })
        });
      }
      await this.#firstDeath();
      await this.#halfForces();
    } else if ((oldHP <= 0 && value > 0) || (value > oldHP && this.retreated)) {
      await this.#syncBeaten(false);
    }
    if (value > 0 && value < oldHP) await this.#halfHP(oldHP);
  }

  async #capturedChanged() {
    await this.toggleStatusEffect("captured", { active: this.captured });
    await this.#syncDowned();
    if (!this.captured) return;
    // Notify the GM and the character's owners only
    const whisper = game.users.filter(u => this.testUserPermission(u, "OWNER")).map(u => u.id);
    await ChatMessage.create({ speaker: this.speaker, whisper, content: loc("SOTU.Chat.Captured", { name: esc(this.name) }) });
  }

  setCaptured(on) {
    if (!game.user.isGM || this.type !== "character" || this.captured === on) return;
    return this.update({ "system.captured": on });
  }

  /** Fallen PC (unconscious or captive): marks its entries defeated (no skull) in its combats, unmarks on heal; GM only. */
  async #syncDowned() {
    if (!game.user.isGM) return;
    const down = this.knockedOut || this.captured;
    for (const combat of this.#combats()) {
      const toggle = combat.getCombatantsByActor(this).filter(c => c.defeated !== down);
      if (toggle.length) await combat.updateEmbeddedDocuments("Combatant", toggle.map(c => ({ _id: c.id, defeated: down })));
    }
  }

  syncDowned() { return this.#syncDowned(); }

  #combats() {
    return game.combats.filter(c => c.getCombatantsByActor(this).length)
      .sort((a, b) => (b === game.combat) - (a === game.combat));
  }

  async #firstDeath() {
    const combat = this.#combats()[0];
    if (!game.user.isGM || !combat || combat.getFlag(SYSTEM_ID, "firstDeath")) return;
    await combat.setFlag(SYSTEM_ID, "firstDeath", true);
    await whisperGM(loc("SOTU.Chat.MoraleFirstDeath") + this.#moraleButtons(combat));
  }

  /** One morale button per live, non-retreating monster token (extra initiative entries share tokenId). */
  #moraleButtons(combat, onlyTokenIds = null) {
    const seen = new Set();
    let html = "";
    for (const c of combat.combatants) {
      const actor = c.actor;
      if (actor?.type !== "monster" || !c.tokenId || seen.has(c.tokenId)) continue;
      seen.add(c.tokenId);
      if (onlyTokenIds && !onlyTokenIds.includes(c.tokenId)) continue;
      if (actor.dead || actor.retreated || c.defeated) continue;
      html += `<br>${moraleButton(c.token.uuid, c.tokenId, c.token.name ?? actor.name, actor.system.hd)}`;
    }
    return html;
  }

  /** Half the monsters fallen (dead or retreating): private morale prompt, once per combat. */
  async #halfForces() {
    const combat = this.#combats()[0];
    if (!game.user.isGM || !combat || combat.getFlag(SYSTEM_ID, "halfForces")) return;
    const tokens = new Map();
    for (const c of combat.combatants) {
      if (c.actor?.type !== "monster" || !c.tokenId) continue;
      tokens.set(c.tokenId, (tokens.get(c.tokenId) ?? false) || c.actor.dead || c.defeated);
    }
    const fallen = [...tokens.values()].filter(Boolean).length;
    if (!tokens.size || fallen * 2 < tokens.size) return;
    const buttons = this.#moraleButtons(combat);
    if (!buttons) return;
    await combat.setFlag(SYSTEM_ID, "halfForces", true);
    await whisperGM(loc("SOTU.Chat.MoraleHalfForces") + buttons);
  }

  async #halfHP(oldHP) {
    const { value, max } = this.system.hp;
    if (!game.user.isGM || max <= 0 || value <= 0 || value > max / 2 || oldHP <= max / 2) return;
    const combat = this.#combats()[0];
    if (!combat) return;
    const ids = [...new Set(combat.getCombatantsByActor(this).map(c => c.tokenId).filter(Boolean))]
      .filter(id => !combat.getFlag(SYSTEM_ID, "halfHP")?.[id]);
    const buttons = this.#moraleButtons(combat, ids);
    if (!buttons) return;
    await combat.update({ [`flags.${SYSTEM_ID}.halfHP`]: Object.fromEntries(ids.map(id => [id, true])) });
    await whisperGM(loc("SOTU.Chat.MoraleHalfHP", { name: esc(this.token?.name ?? this.name) }) + buttons);
  }

  /** Notes a monster as defeated in its combats, with its XP, so the summary survives a deleted token; markDefeated also marks its combatants (failed morale) and removal always clears that mark. */
  async #syncBeaten(on, markDefeated = false) {
    if (!game.user.isGM) return;
    for (const combat of this.#combats()) {
      const entries = combat.getCombatantsByActor(this);
      const update = {};
      for (const id of new Set(entries.map(c => c.tokenId))) {
        const key = `flags.${SYSTEM_ID}.beaten`;
        if (on) update[`${key}.${id}`] = { name: entries.find(c => c.tokenId === id).token?.name ?? this.name, xp: this.system.xpValue };
        else update[`${key}.${id}`] = new foundry.data.operators.ForcedDeletion();
      }
      await combat.update(update);
      // Mark as defeated only for morale (death already sets the skull); on removal, always
      const toggle = on && !markDefeated ? [] : entries.filter(c => c.defeated !== on);
      if (toggle.length) await combat.updateEmbeddedDocuments("Combatant", toggle.map(c => ({ _id: c.id, defeated: on })));
    }
  }


  /** Roll-under d20: success if result <= target. */
  async rollUnder(label, target, formula = "1d20", strict = false) {
    const roll = await new Roll(formula).evaluate();
    const ok = strict ? roll.total < target : roll.total <= target;
    await roll.toMessage({
      speaker: this.speaker,
      flavor: loc(strict ? "SOTU.Chat.RollBelow" : "SOTU.Chat.RollUnder", { label, target, result: loc(ok ? "SOTU.Chat.Success" : "SOTU.Chat.Failure") })
    });
    return ok;
  }

  /** Stealth and stunts: d20 <= AC + level; 1d10 if the GM deems it easy. */
  stealth(easy = false) {
    if (!this.#notCaptured()) return;
    const label = loc(easy ? "SOTU.Chat.StealthEasy" : "SOTU.Chat.Stealth");
    return this.rollUnder(label, this.system.ac + this.system.hd, easy ? "1d10" : "1d20");
  }

  /** Save: d20 < level + 4 (strict). */
  save() {
    if (!this.#notCaptured()) return;
    return this.rollUnder(loc("SOTU.Chat.Save"), this.system.hd + 4, "1d20", true);
  }

  #canAct() {
    if (!this.outOfCombat) return true;
    ui.notifications.warn(loc(this.captured ? "SOTU.Notify.Captured" : "SOTU.Notify.CannotAct", { name: this.name }));
    return false;
  }

  #notCaptured() {
    if (!this.captured) return true;
    ui.notifications.warn(loc("SOTU.Notify.Captured", { name: this.name }));
    return false;
  }

  #combatTarget() {
    const targets = game.user.targets;
    if (targets.size > 1) return void ui.notifications.warn(loc("SOTU.Notify.OneTarget"));
    const target = targets.first()?.actor;
    if (!Number.isFinite(target?.system?.ac)) return void ui.notifications.warn(loc("SOTU.Notify.NoTarget"));
    if (target.outOfCombat || target.retreated) return void ui.notifications.warn(loc("SOTU.Notify.TargetDown", { name: target.name }));
    return target;
  }

  async attack(weapon = null) {
    if (!this.#canAct()) return;
    const target = this.#combatTarget();
    if (!target) return;

    const hd = this.system.hd;
    const need = target.system.ac + hd;
    const roll = await new Roll("1d20").evaluate();
    const hit = roll.total <= need;
    const damage = weapon?.system.damage ?? this.system.damage ?? "1d4";
    const label = weapon ? loc("SOTU.Chat.AttackWith", { weapon: esc(weapon.name) }) : loc("SOTU.Chat.Attack");
    const result = loc("SOTU.Chat.HitNeed", {
      ac: target.system.ac, hd, need, result: loc(hit ? "SOTU.Chat.Hit" : "SOTU.Chat.Miss")
    });
    let flavor = `<b>${label}</b> → ${esc(target.name)}<br>${result}`;
    if (hit) {
      // The target is stored in the button even if another one is targeted later
      flavor += `<br><button type="button" data-sotu-damage="${esc(damage)}" data-actor-uuid="${this.uuid}"`
        + ` data-target-uuid="${target.uuid}" data-target-name="${esc(target.name)}">`
        + `${loc("SOTU.Chat.DamageButton", { dice: esc(damage) })}</button>`;
    }
    await roll.toMessage({ speaker: this.speaker, flavor });
  }

  /** Dangers: 1d8 (kills a man), 2d8 (horse), 4d8 (ogre). */
  async danger(formula) {
    if (!this.#notCaptured()) return;
    const roll = await new Roll(formula).evaluate();
    await roll.toMessage({ speaker: this.speaker, flavor: loc("SOTU.Chat.DangerFlavor", { formula }) });
  }

  /** Scroll: single use, if the spell level <= PC level; its effect is resolved by hand. */
  async useScroll(item) {
    if (!this.#canAct()) return;
    const { level, description } = item.system;
    if (level > this.system.level) {
      return ui.notifications.warn(loc("SOTU.Notify.ScrollLevel", { level, actorLevel: this.system.level }));
    }
    let content = loc("SOTU.Chat.ScrollUse", { name: esc(this.name), scroll: esc(item.name), level });
    if (description?.trim()) content += `<br>${esc(description.trim())}`;
    await ChatMessage.create({ speaker: this.speaker, content });
    return item.delete();
  }

  /** Morale: 1d10 > HD means retreat or surrender, and defeated in combat. */
  async morale() {
    const hd = this.system.hd;
    const roll = await new Roll("1d10").evaluate();
    const fails = roll.total > hd;
    let flavor = loc("SOTU.Chat.MoraleFlavor", { hd, result: loc(fails ? "SOTU.Chat.MoraleRetreat" : "SOTU.Chat.MoraleFight") });

    // All its entries (including extra initiative ones), no skull: it has not died
    const retreats = fails && game.user.isGM && this.#combats().length;
    if (retreats) {
      await this.#syncBeaten(true, true);
      flavor += `<br>${loc("SOTU.Chat.MoraleDefeated")}`;
    }
    await roll.toMessage({ speaker: this.speaker, flavor });
    if (retreats) await this.#halfForces();
  }


  rest() {
    if (!this.#notCaptured()) return;
    if (this.wounded) return ui.notifications.warn(loc("SOTU.Notify.Wounded"));
    return this.update({ "system.hp.value": this.system.hp.max });
  }

  async longRest() {
    if (!this.wounded || !this.#notCaptured()) return;
    await ChatMessage.create({ speaker: this.speaker, content: loc("SOTU.Chat.LongRest", { name: this.name }) });
    return this.update({ "system.hp.value": this.system.hp.max });
  }

  /** HP: level d8, keeping the better of the new total and the old one. */
  async rollHP() {
    if (this.type === "monster") return this.#rollMonsterHP();
    if (!this.#notCaptured()) return;
    const s = this.system;
    if (s.hpRolled) return ui.notifications.warn(loc("SOTU.Notify.HPAlreadyRolled"));

    const formula = `${s.level}d8`;
    const roll = await new Roll(formula).evaluate();
    const newMax = Math.max(s.hp.max, roll.total);
    await roll.toMessage({
      speaker: this.speaker,
      flavor: loc("SOTU.Chat.HPRoll", { formula, roll: roll.total, old: s.hp.max, max: newMax })
    });
    await this.update({
      "system.hp.max": newMax,
      "system.hp.value": s.hp.value + (newMax - s.hp.max),
      "system.hpRolled": true
    });
  }

  async #rollMonsterHP() {
    const s = this.system;
    const formula = s.hpFormula.trim();
    if (!formula || s.hpRolled) return ui.notifications.warn(loc("SOTU.Notify.MonsterHPAlreadyRolled"));
    if (!Roll.validate(formula)) return ui.notifications.warn(loc("SOTU.Notify.BadFormula", { formula }));
    const roll = await new Roll(formula).evaluate();
    const total = Math.max(1, roll.total);
    await roll.toMessage({
      speaker: this.speaker,
      flavor: loc("SOTU.Chat.MonsterHPRoll", { name: esc(this.name), formula: esc(formula), max: total })
    });
    await this.update({ "system.hp.max": total, "system.hp.value": total, "system.hpRolled": true });
  }

  async levelUp() {
    if (!this.#notCaptured()) return;
    if (this.inCombat) return ui.notifications.warn(loc("SOTU.Notify.InCombat", { name: this.name }));
    const s = this.system;
    if (s.xp < s.xpNeeded) return ui.notifications.warn(loc("SOTU.Notify.NeedXP", { xp: s.xpNeeded }));
    const level = s.level + 1;
    await ChatMessage.create({
      speaker: this.speaker,
      content: loc("SOTU.Chat.LevelUp", { name: this.name, level })
    });
    await this.update({
      "system.level": level,
      "system.xp": s.xp - s.xpNeeded,
      "system.hpRolled": false
    });
  }
}
