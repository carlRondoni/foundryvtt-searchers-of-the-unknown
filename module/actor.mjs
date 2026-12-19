import { SYSTEM_ID, loc } from "./config.mjs";
import { esc, whisperGM, moraleButton } from "./chat.mjs";

export class SotuActor extends Actor {

  /** Datos para fórmulas: la iniciativa usa @ac */
  getRollData() {
    const s = this.system;
    return { ac: s.ac ?? 0, mv: s.mv ?? 0, hd: s.hd ?? 1, level: s.hd ?? 1 };
  }

  /** Herido: PJ por debajo de 0 PG. No se recupera con un descanso normal. */
  get wounded() {
    return this.type === "character" && this.system.hp.max > 0 && this.system.hp.value < 0;
  }

  /**
   * Inconsciente: PJ a 0 PG o menos (el PDF: "PC's are knocked out"). Un PJ sin PG tirados
   * (máximo 0) se considera en pie hasta que los tenga.
   */
  get knockedOut() {
    return this.type === "character" && this.system.hp.max > 0 && this.system.hp.value <= 0;
  }

  /** Monstruo en retirada: marcado como derrotado en algún combate (moral fallida) aunque tenga PG. */
  get retreated() {
    return this.type === "monster" && game.combats.some(c => c.getCombatantsByActor(this).some(e => e.defeated));
  }

  /** Muerto: monstruo a 0 PG o menos. */
  get dead() {
    return this.type === "monster" && this.system.hp.value <= 0;
  }

  /** Prisionero: PJ capturado por los monstruos; el DJ lo marca y lo libera. */
  get captured() {
    return this.type === "character" && this.system.captured;
  }

  /** Fuera de combate: ni puede actuar ni se le puede atacar. */
  get outOfCombat() {
    return this.knockedOut || this.dead || this.captured;
  }

  /**
   * En combate: tiene algún combatiente en algún combate (activo o no). Con un token no enlazado cuenta solo
   * el combatiente de ese token (lo resuelve getCombatantsByActor).
   */
  get inCombat() {
    return game.combats.some(c => c.getCombatantsByActor(this).length);
  }

  /** Línea de resumen para el Combat Tracker, al estilo del PDF (solo lo que se usa en combate). */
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

  /* -------------------------------------------- */
  /*  Consecuencias de los cambios de PG          */
  /* -------------------------------------------- */

  /** Guarda los PG anteriores para saber, en _onUpdate, si ha caído o se ha recuperado. */
  async _preUpdate(changes, options, user) {
    if ((await super._preUpdate(changes, options, user)) === false) return false;
    // Red de seguridad: en combate no cambia el número de ataques (nivel del PJ, #AT del monstruo); el resto sí
    const locked = this.type === "character" ? "system.level" : "system.attacks";
    if (foundry.utils.hasProperty(changes, locked) && this.inCombat) {
      const value = foundry.utils.getProperty(changes, locked);
      foundry.utils.setProperty(changes, locked, foundry.utils.getProperty(this._source, locked));
      if (value !== foundry.utils.getProperty(this._source, locked)) {
        ui.notifications.warn(loc("SOTU.Notify.InCombat", { name: this.name }));
      }
    }
    // Si cambia la fórmula de PG de un monstruo, vuelve a poder tirarse
    if (this.type === "monster" && foundry.utils.hasProperty(changes, "system.hpFormula")
      && !foundry.utils.hasProperty(changes, "system.hpRolled")
      && changes.system.hpFormula !== this._source.system.hpFormula) {
      foundry.utils.setProperty(changes, "system.hpRolled", false);
    }
    if (foundry.utils.hasProperty(changes, "system.hp.value")) options.sotuOldHp = this.system.hp.value;
  }

  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    // Solo el cliente que hizo el cambio, para no repetirlo en cada jugador conectado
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
    // El estado de derrota marca también al combatiente como derrotado en el Combat Tracker
    this.toggleStatusEffect(CONFIG.specialStatusEffects.DEFEATED, { active: this.dead, overlay: true });
    if (typeof oldHP === "number") this.#monsterHPChanged(oldHP, options.sotuAttacker);
  }

  /** Monstruo: ataque extra y PX al matarlo; al recuperarse, quita las marcas de derrota. */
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

  /** Prisionero: estado en el token, entradas derrotadas en el tracker y, al capturarlo, aviso privado. */
  async #capturedChanged() {
    await this.toggleStatusEffect("captured", { active: this.captured });
    await this.#syncDowned();
    if (!this.captured) return;
    // Aviso al DJ y a los jugadores dueños del personaje; los demás no lo ven
    const whisper = game.users.filter(u => this.testUserPermission(u, "OWNER")).map(u => u.id);
    await ChatMessage.create({ speaker: this.speaker, whisper, content: loc("SOTU.Chat.Captured", { name: esc(this.name) }) });
  }

  /** Captura o libera al PJ (solo el DJ). */
  setCaptured(on) {
    if (!game.user.isGM || this.type !== "character" || this.captured === on) return;
    return this.update({ "system.captured": on });
  }

  /**
   * PJ inconsciente o prisionero: marca como derrotadas (sin calavera) todas sus entradas en los combates donde
   * está, y las desmarca al curarlo. Solo el DJ; no toca a los monstruos.
   */
  async #syncDowned() {
    if (!game.user.isGM) return;
    const down = this.knockedOut || this.captured;
    for (const combat of this.#combats()) {
      const toggle = combat.getCombatantsByActor(this).filter(c => c.defeated !== down);
      if (toggle.length) await combat.updateEmbeddedDocuments("Combatant", toggle.map(c => ({ _id: c.id, defeated: down })));
    }
  }

  /** Marca como derrotadas las entradas del PJ caído (inconsciente o preso); la usa el hook al añadirlo al combate. */
  syncDowned() { return this.#syncDowned(); }

  /** Combates que contienen a este actor (el activo primero). */
  #combats() {
    return game.combats.filter(c => c.getCombatantsByActor(this).length)
      .sort((a, b) => (b === game.combat) - (a === game.combat));
  }

  /** Primera baja del combate (de un PJ o de un monstruo): aviso privado de moral, una vez por combate. */
  async #firstDeath() {
    const combat = this.#combats()[0];
    if (!game.user.isGM || !combat || combat.getFlag(SYSTEM_ID, "firstDeath")) return;
    await combat.setFlag(SYSTEM_ID, "firstDeath", true);
    await whisperGM(loc("SOTU.Chat.MoraleFirstDeath") + this.#moraleButtons(combat));
  }

  /** Un botón de moral por token de monstruo vivo y no en retirada (las entradas extra de iniciativa comparten tokenId). */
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

  /**
   * Mitad de efectivos: al caer (muerto o en retirada) al menos la mitad de los monstruos del combate,
   * aviso privado de moral, una vez por combate. Solo si queda algún monstruo con botón.
   */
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

  /** Mitad de PG: un monstruo baja a la mitad de su máximo o menos (sin morir); aviso una vez por token. */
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

  /**
   * Anota (o quita) a este monstruo como derrotado en los combates donde está, con sus PX, para
   * que el resumen del final no los pierda aunque se borre su token. Cada token cuenta aparte.
   * Con `markDefeated` (moral fallida) marca además a sus combatientes como derrotados; al quitarlo limpia siempre esa marca (también la de moral).
   */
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
      // Marcar como derrotados solo por moral (la muerte ya pone la calavera); al quitar, siempre
      const toggle = on && !markDefeated ? [] : entries.filter(c => c.defeated !== on);
      if (toggle.length) await combat.updateEmbeddedDocuments("Combatant", toggle.map(c => ({ _id: c.id, defeated: on })));
    }
  }

  /* -------------------------------------------- */
  /*  Tiradas                                     */
  /* -------------------------------------------- */

  /** Tirada de d20 "por debajo": éxito si el resultado es <= objetivo. */
  async rollUnder(label, target, formula = "1d20", strict = false) {
    const roll = await new Roll(formula).evaluate();
    const ok = strict ? roll.total < target : roll.total <= target;
    await roll.toMessage({
      speaker: this.speaker,
      flavor: loc(strict ? "SOTU.Chat.RollBelow" : "SOTU.Chat.RollUnder", { label, target, result: loc(ok ? "SOTU.Chat.Success" : "SOTU.Chat.Failure") })
    });
    return ok;
  }

  /** Sigilo y proezas: d20 <= CA + nivel. Si el DJ la considera fácil, 1d10. */
  stealth(easy = false) {
    if (!this.#notCaptured()) return;
    const label = loc(easy ? "SOTU.Chat.StealthEasy" : "SOTU.Chat.Stealth");
    return this.rollUnder(label, this.system.ac + this.system.hd, easy ? "1d10" : "1d20");
  }

  /** Salvación: d20 < nivel + 4 (estricto) */
  save() {
    if (!this.#notCaptured()) return;
    return this.rollUnder(loc("SOTU.Chat.Save"), this.system.hd + 4, "1d20", true);
  }

  /** ¿Puede actuar? Un PJ inconsciente o prisionero o un monstruo muerto, no. */
  #canAct() {
    if (!this.outOfCombat) return true;
    ui.notifications.warn(loc(this.captured ? "SOTU.Notify.Captured" : "SOTU.Notify.CannotAct", { name: this.name }));
    return false;
  }

  /** Acciones que un PJ inconsciente sí puede hacer (descansar, tiradas) pero un prisionero no. */
  #notCaptured() {
    if (!this.captured) return true;
    ui.notifications.warn(loc("SOTU.Notify.Captured", { name: this.name }));
    return false;
  }

  /** Objetivo del ataque: exactamente un token marcado (T), con CA y aún en pie. */
  #combatTarget() {
    const targets = game.user.targets;
    if (targets.size > 1) return void ui.notifications.warn(loc("SOTU.Notify.OneTarget"));
    const target = targets.first()?.actor;
    if (!Number.isFinite(target?.system?.ac)) return void ui.notifications.warn(loc("SOTU.Notify.NoTarget"));
    if (target.outOfCombat || target.retreated) return void ui.notifications.warn(loc("SOTU.Notify.TargetDown", { name: target.name }));
    return target;
  }

  /** Ataque: d20 <= CA del objetivo + nivel. Sin impacto no hay botón de daño. */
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
      // El objetivo queda guardado en el botón, aunque luego se marque otro
      flavor += `<br><button type="button" data-sotu-damage="${esc(damage)}" data-actor-uuid="${this.uuid}"`
        + ` data-target-uuid="${target.uuid}" data-target-name="${esc(target.name)}">`
        + `${loc("SOTU.Chat.DamageButton", { dice: esc(damage) })}</button>`;
    }
    await roll.toMessage({ speaker: this.speaker, flavor });
  }

  /** Peligros: 1d8 (mata a un hombre), 2d8 (caballo), 4d8 (ogro) */
  async danger(formula) {
    if (!this.#notCaptured()) return;
    const roll = await new Roll(formula).evaluate();
    await roll.toMessage({ speaker: this.speaker, flavor: loc("SOTU.Chat.DangerFlavor", { formula }) });
  }

  /** Pergamino: un solo uso, si el nivel del conjuro es <= nivel del PJ. Su efecto se resuelve a mano. */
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

  /** Moral del monstruo: 1d10 > DG => se retira o se rinde, y queda derrotado en el combate. */
  async morale() {
    const hd = this.system.hd;
    const roll = await new Roll("1d10").evaluate();
    const fails = roll.total > hd;
    let flavor = loc("SOTU.Chat.MoraleFlavor", { hd, result: loc(fails ? "SOTU.Chat.MoraleRetreat" : "SOTU.Chat.MoraleFight") });

    // Todas sus entradas, en el combate que lo contiene (también las extra de la iniciativa por
    // ataque), sin calavera: no ha muerto
    const retreats = fails && game.user.isGM && this.#combats().length;
    if (retreats) {
      await this.#syncBeaten(true, true);
      flavor += `<br>${loc("SOTU.Chat.MoraleDefeated")}`;
    }
    await roll.toMessage({ speaker: this.speaker, flavor });
    if (retreats) await this.#halfForces();
  }

  /* -------------------------------------------- */
  /*  Descanso y niveles                          */
  /* -------------------------------------------- */

  /** Descanso: todos los PG se restauran al máximo, salvo si el PJ está por debajo de 0 PG. */
  rest() {
    if (!this.#notCaptured()) return;
    if (this.wounded) return ui.notifications.warn(loc("SOTU.Notify.Wounded"));
    return this.update({ "system.hp.value": this.system.hp.max });
  }

  /** Descanso largo: el DJ decide cuándo ha pasado; recupera todos los PG de un PJ herido. */
  async longRest() {
    if (!this.wounded || !this.#notCaptured()) return;
    await ChatMessage.create({ speaker: this.speaker, content: loc("SOTU.Chat.LongRest", { name: this.name }) });
    return this.update({ "system.hp.value": this.system.hp.max });
  }

  /** PG: nivel d8, quedándose con el mejor entre el nuevo total y el anterior. */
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

  /** Monstruo: tira su fórmula de PG una vez; PG actuales y máximos pasan a ser el total. */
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

  /** Subir de nivel: +1 nivel y reactiva la tirada de PG. */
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
