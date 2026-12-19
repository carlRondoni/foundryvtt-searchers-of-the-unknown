import { loc } from "./config.mjs";

/** Chat HTML is hand-written: always escape names and free text. */
export const esc = value => foundry.utils.escapeHTML(value ?? "");

export function whisperGM(content) {
  return ChatMessage.create({ content, whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id) });
}

/** Apply-damage button; GM only (see searchers.mjs). */
export function applyButton(total, targetUuid, targetName, attackerUuid) {
  return `<button type="button" data-sotu-apply="${total}" data-target-uuid="${targetUuid}" data-actor-uuid="${attackerUuid}">`
    + `${loc("SOTU.Chat.ApplyDamage", { n: total, name: esc(targetName) })}</button>`;
}

/** Morale button; GM only (see searchers.mjs). */
export function moraleButton(tokenUuid, tokenId, name, hd) {
  return `<button type="button" data-sotu-morale data-token-uuid="${esc(tokenUuid)}" data-token-id="${esc(tokenId)}">`
    + `${loc("SOTU.Chat.MoraleButton", { name: esc(name), hd })}</button>`;
}

/** Capture-PC button; GM only (see searchers.mjs). */
export function captureButton(actor) {
  return `<button type="button" data-sotu-capture data-actor-uuid="${esc(actor.uuid)}" data-actor-id="${esc(actor.id)}">`
    + `${loc("SOTU.Chat.CaptureButton", { name: esc(actor.name) })}</button>`;
}
