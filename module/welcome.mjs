import { SYSTEM_ID, loc } from "./config.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class SotuWelcome extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "sotu-welcome",
    classes: ["sotu", "sotu-welcome-window"],
    position: { width: 520, height: 600 },
    window: { resizable: true, icon: "fa-solid fa-book-open" },
    actions: { close: SotuWelcome.#close }
  };

  static PARTS = { body: { template: `systems/${SYSTEM_ID}/templates/welcome.hbs` } };

  get title() {
    return loc("SOTU.Welcome.Title");
  }

  async _prepareContext(options) {
    const ctx = await super._prepareContext(options);
    // Lists of lang keys: localized by the template
    const keys = (prefix, n) => Array.from({ length: n }, (_, i) => `SOTU.Welcome.${prefix}${i + 1}`);
    return Object.assign(ctx, {
      version: game.system.version,
      hidden: game.settings.get(SYSTEM_ID, "welcomeHidden") === game.system.version,
      gmSteps: keys("GM", 5),
      news: keys("New", 6)
    });
  }

  _onRender(context, options) {
    super._onRender(context, options);
    // Save at once: the version it is hidden for, or empty to show it again
    this.element.querySelector("input[name=hide]")?.addEventListener("change", ev =>
      game.settings.set(SYSTEM_ID, "welcomeHidden", ev.currentTarget.checked ? game.system.version : ""));
  }

  static #close() {
    this.close();
  }
}
