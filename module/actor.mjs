import { loc } from "./config.mjs";

export class SotuActor extends Actor {

  /** Datos para fórmulas: la iniciativa usa @ac */
  getRollData() {
    const s = this.system;
    return { ac: s.ac ?? 0, mv: s.mv ?? 0, hd: s.hd ?? 1, level: s.hd ?? 1 };
  }

  /** Herido: PJ por debajo de 0 PG. No se recupera con un descanso normal. */
  get wounded() {
    return this.type === "character" && this.system.hp.value < 0;
  }

  /** Muerto: monstruo a 0 PG o menos. */
  get dead() {
    return this.type === "monster" && this.system.hp.value <= 0;
  }

  /** Estados del token según los PG: PJ herido → "Sangrando"; monstruo a 0 PG → muerto (derrotado). */
  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    // Solo el cliente que hizo el cambio, para no repetirlo en cada jugador conectado
    if (userId !== game.user.id || changed.system?.hp === undefined) return;
    if (this.type === "character") this.toggleStatusEffect("bleeding", { active: this.wounded });
    // El estado de derrota marca también al combatiente como derrotado en el Combat Tracker
    else this.toggleStatusEffect(CONFIG.specialStatusEffects.DEFEATED, { active: this.dead, overlay: true });
  }

  get speaker() {
    return ChatMessage.getSpeaker({ actor: this });
  }

  /** Tirada de d20 "por debajo": éxito si el resultado es <= objetivo. */
  async rollUnder(label, target, formula = "1d20") {
    const roll = await new Roll(formula).evaluate();
    const ok = roll.total <= target;
    await roll.toMessage({
      speaker: this.speaker,
      flavor: loc("SOTU.Chat.RollUnder", { label, target, result: loc(ok ? "SOTU.Chat.Success" : "SOTU.Chat.Failure") })
    });
    return ok;
  }

  /** Sigilo y proezas: d20 <= CA + nivel. Si el DJ la considera fácil, 1d10. */
  stealth(easy = false) {
    const label = loc(easy ? "SOTU.Chat.StealthEasy" : "SOTU.Chat.Stealth");
    return this.rollUnder(label, this.system.ac + this.system.hd, easy ? "1d10" : "1d20");
  }

  /** Salvación: d20 <= nivel + 4 */
  save() {
    return this.rollUnder(loc("SOTU.Chat.Save"), this.system.hd + 4);
  }

  /** Ataque: d20 <= CA del objetivo + nivel. Exige un token marcado como objetivo (T). */
  async attack(weapon = null) {
    const target = game.user.targets.first()?.actor;
    const targetAC = target?.system?.ac;
    if (!Number.isFinite(targetAC)) return ui.notifications.warn(loc("SOTU.Notify.NoTarget"));

    const hd = this.system.hd;
    const need = targetAC + hd;
    const roll = await new Roll("1d20").evaluate();
    const damage = weapon?.system.damage ?? this.system.damage ?? "1d4";
    const esc = foundry.utils.escapeHTML;
    const label = weapon ? loc("SOTU.Chat.AttackWith", { weapon: esc(weapon.name) }) : loc("SOTU.Chat.Attack");
    const result = loc("SOTU.Chat.HitNeed", {
      ac: targetAC, hd, need, result: loc(roll.total <= need ? "SOTU.Chat.Hit" : "SOTU.Chat.Miss")
    });
    // El objetivo queda guardado en el botón, aunque luego se marque otro
    const btn = `<button type="button" data-sotu-damage="${damage}" data-actor-uuid="${this.uuid}"`
      + ` data-target-uuid="${target.uuid}" data-target-name="${esc(target.name)}">`
      + `${loc("SOTU.Chat.DamageButton", { dice: damage })}</button>`;
    await roll.toMessage({ speaker: this.speaker, flavor: `<b>${label}</b> → ${esc(target.name)}<br>${result}<br>${btn}` });
  }

  /** Peligros: 1d8 (mata a un hombre), 2d8 (caballo), 4d8 (ogro) */
  async danger(formula) {
    const roll = await new Roll(formula).evaluate();
    await roll.toMessage({ speaker: this.speaker, flavor: loc("SOTU.Chat.DangerFlavor", { formula }) });
  }

  /** Pergamino: un solo uso, si el nivel del conjuro es <= nivel del PJ. Su daño es un peligro. */
  async useScroll(item) {
    const { level, danger, description } = item.system;
    if (level > this.system.level) {
      return ui.notifications.warn(loc("SOTU.Notify.ScrollLevel", { level, actorLevel: this.system.level }));
    }
    const esc = foundry.utils.escapeHTML;
    let text = loc("SOTU.Chat.ScrollUse", { name: esc(this.name), scroll: esc(item.name), level });
    if (description?.trim()) text += `<br>${esc(description.trim())}`;
    if (danger) {
      const roll = await new Roll(danger).evaluate();
      await roll.toMessage({ speaker: this.speaker, flavor: `${text}<br>${loc("SOTU.Chat.DangerFlavor", { formula: danger })}` });
    } else {
      await ChatMessage.create({ speaker: this.speaker, content: text });
    }
    return item.delete();
  }

  /** Moral del monstruo: 1d10 > DG => se retira o se rinde */
  async morale() {
    const hd = this.system.hd;
    const roll = await new Roll("1d10").evaluate();
    await roll.toMessage({
      speaker: this.speaker,
      flavor: loc("SOTU.Chat.MoraleFlavor", { hd, result: loc(roll.total > hd ? "SOTU.Chat.MoraleRetreat" : "SOTU.Chat.MoraleFight") })
    });
  }

  /** Descanso: todos los PG se restauran al máximo, salvo si el PJ está por debajo de 0 PG. */
  rest() {
    if (this.wounded) return ui.notifications.warn(loc("SOTU.Notify.Wounded"));
    return this.update({ "system.hp.value": this.system.hp.max });
  }

  /** Descanso largo: el DJ decide cuándo ha pasado; recupera todos los PG de un PJ herido. */
  async longRest() {
    if (!this.wounded) return;
    await ChatMessage.create({ speaker: this.speaker, content: loc("SOTU.Chat.LongRest", { name: this.name }) });
    return this.update({ "system.hp.value": this.system.hp.max });
  }

  /** PG: nivel d8, quedándose con el mejor entre el nuevo total y el anterior. */
  async rollHP() {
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

  /** Subir de nivel: +1 nivel y reactiva la tirada de PG. */
  async levelUp() {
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
