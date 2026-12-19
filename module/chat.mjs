import { loc } from "./config.mjs";

/** El HTML de los mensajes se escribe a mano: escapa siempre los nombres y textos libres. */
export const esc = value => foundry.utils.escapeHTML(value ?? "");

/** Mensaje privado para los DJ. */
export function whisperGM(content) {
  return ChatMessage.create({ content, whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id) });
}

/** Botón "Aplicar N a <objetivo>" de un mensaje de daño. Solo lo usa el DJ (ver searchers.mjs). */
export function applyButton(total, targetUuid, targetName, attackerUuid) {
  return `<button type="button" data-sotu-apply="${total}" data-target-uuid="${targetUuid}" data-actor-uuid="${attackerUuid}">`
    + `${loc("SOTU.Chat.ApplyDamage", { n: total, name: esc(targetName) })}</button>`;
}

/** Botón de moral de un token (aviso de primera baja). Solo lo usa el DJ (ver searchers.mjs). */
export function moraleButton(tokenUuid, tokenId, name, hd) {
  return `<button type="button" data-sotu-morale data-token-uuid="${esc(tokenUuid)}" data-token-id="${esc(tokenId)}">`
    + `${loc("SOTU.Chat.MoraleButton", { name: esc(name), hd })}</button>`;
}

/** Botón de capturar a un PJ inconsciente (resumen de fin de combate). Solo lo usa el DJ (ver searchers.mjs). */
export function captureButton(actor) {
  return `<button type="button" data-sotu-capture data-actor-uuid="${esc(actor.uuid)}" data-actor-id="${esc(actor.id)}">`
    + `${loc("SOTU.Chat.CaptureButton", { name: esc(actor.name) })}</button>`;
}
