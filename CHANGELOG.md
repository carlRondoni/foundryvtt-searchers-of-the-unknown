# Changelog

[Español](CHANGELOG.es.md) · **English**

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow `0.MINOR.PATCH` (new feature → minor, fix → patch).

## [0.8.0] - Combat, prisoners and example monsters

### Added
- **Welcome**: a *Welcome* journal in its own compendium (Spanish and English pages: what the system is, what is new and where to find it, fan-project notice) and a short box for the GM the first time they enter after updating to a new version, with a button that opens the journal. It does not show again until the version changes.
- **Example monsters compendium** (*Monsters (examples)*): 30 ready-to-use creatures (spider, dragons, orc, troll, vampire, zombie...) as monster actors with bilingual names ("Orc / Orco"), AC, MV, HD, average HP plus HP formula (to use **Roll HP**), one weapon per attack with its own damage, and a short bilingual note on special abilities in the biography. Open it from the Compendium sidebar, drag a creature to the scene, or use *Import All Content* to create the whole folder in your world.
- **Apply damage**: the damage roll of an attack shows an **Apply N to <target>** button that subtracts it from the target's HP. Only the GM can use it, once.
- **Unconscious characters**: a character at 0 HP or less (once its HP have been rolled) gets the *Unconscious* status and "Unconscious" on the sheet (plus *Bleeding* and "Wounded" below 0).
- **Unconscious characters are defeated in the Combat Tracker**: while at 0 HP or less, all the character's entries (also the extra ones from several attacks) are marked as defeated, without a skull, in every combat that has them; healing above 0 HP clears the mark. Note: Foundry only skips the turn of defeated combatants if the Combat Tracker setting to skip defeated is enabled; otherwise the entry is just shown struck through.
- **Dead monsters**: a monster at 0 HP or less gets a skull over its token, is defeated in the Combat Tracker and shows "Dead" on its sheet. The mark is removed if it gets back above 0 HP. Any healing also clears the defeated mark set by a failed morale.
- **Extra attack**: when a character kills a monster with applied damage, the chat reminds them they can make another attack at the end of the round.
- **First death prompt** for the GM (private): the first character or monster to fall in each combat reminds the GM that the monsters check morale (once per combat), with a morale button for each living monster (single use, GM only). Two more private prompts with the same buttons: when **half of the monsters** of the combat have fallen (dead or retreated; once per combat) and when a monster drops to **half its HP or less** (once per token, one button).
- **Failed morale** marks all of the monster's entries as defeated in the Combat Tracker of the combat it is in, without a skull, and a monster retreating this way can no longer be attacked.
- **End of combat summary** for the GM (private): defeated monsters and their XP (100 per HD), with buttons to **give the XP** to the characters of the combat and for a **party rest** (characters below 0 HP still need a long rest). The XP of a dead monster is kept even if its token is deleted before the end, and each token counts separately. If no character is left standing (or there were none in the combat) the summary says **TPK**, lists the defeated monsters and their XP, and has no buttons.
- **Prisoners**: the GM can take a character prisoner (the monsters may do so instead of killing) with the **Capture** button on the sheet (only the GM sees it; **Release** undoes it), or from the end of combat summary, which offers a button per unconscious character. The token gets the *Prisoner* status, the player who owns it and the GM get a private notice (the system creates no new character), all its Combat Tracker entries are defeated (no skull; on release they are restored unless it is still at 0 HP or less) and it cannot attack, roll damage from the chat button, roll initiative, use scrolls, roll stealth, saves, dangers or HP, level up, or rest. A prisoner does not count for the XP split or the party rest, and if every character is unconscious or captured the summary says TPK. If you capture a character from the summary, **Give XP** and **Party rest** still leave them out (the list is filtered again on click; XP is split among those left, and if nobody is left it warns and the button is not spent; the button text is not refreshed).
- **XP to level up**: next to the XP field the character sheet shows how many XP are missing ("1500 to go") or "ready to level up!".
- **Monster weapons with free damage**: a weapon on a monster sheet has an optional **Damage (free)** field (e.g. `1d6+1d6`, `3d10`); its attack button and the chat damage button use it. Empty: the category damage. Character weapons do not change.
- **Monster HP formula** (e.g. `4d8+4`) on the monster sheet, with a **Roll HP** button that posts the roll and sets current and max HP to the total. The button disappears once rolled and comes back if the formula is changed.
- **Combat Tracker line** under each combatant, in the style of the rules: AC · HD · #AT · D.

### Changed
- **Level and #AT are locked in combat**: while a character or monster has an entry in any combat (also not started), the level field, the **Level up** button and the monster **#AT** field cannot change, GM included (read-only fields and a warning; an API update gets those two values reverted with the same warning). Take the actor out of the combat, change it and add it back. Weapons and the rest of the sheet stay editable. A character joining combat already unconscious or captured is marked defeated in all its entries.
- **Attacking requires one target**: without a targeted token (hover over it and press T), with several targets, or against a target already out of the fight, the attack is not rolled and a warning explains why. A character at 0 HP or less, or a dead monster, cannot attack.
- The attack message shows the target's name, and the **damage button only appears on a hit**. It can be rolled once, by the attacker's owner or the GM (nobody if the attacker no longer exists).
- Chat buttons that can be used once now claim their use before acting, so two quick clicks do not repeat the action.
- **Saving throw is strict**: it succeeds only on a d20 **lower than** level + 4 (equal fails), as in the rules. Stealth, stunts and attacks are unchanged.
- **Scrolls no longer roll damage**: they keep name, spell level and description, and their effect is resolved by hand. An unconscious character cannot use them.
- **Maintenance** (no effect on play): code comments are now short and in English; `release.sh` accepts the version as an argument and ships the `packs` folder; a `.gitignore` for build and test leftovers; rules summary (`docs/reglas.md`), combat notes (`docs/combate.md`) and a hand-testing guide in `docs/`; `scripts/build-packs.mjs` builds the compendium from `packs/_source`, and `scripts/check.mjs` validates it.
- The end-of-combat XP button updates its text when a character is captured from the summary, and the HP fields stay readable on narrow sheets (the stats wrap).

## [0.7.0] - Easy actions, initiative per attack, scrolls and starting weapons

### Added
- **Easy (1d10)** button next to stealth and stunts, for actions the GM considers easy.
- **Initiative per attack**: a character or monster with several attacks joins combat once per attack ("Orc · attack 2"), and each entry rolls its own initiative. Removing the token from combat removes all its entries.
- **Scrolls**, a new item type with spell level, optional danger damage (1d8 / 2d8 / 4d8) and description. A character can use one only if the spell level is not above their own; it is posted to the chat and used up.
- The weapons header shows the starting gear count (three weapons, or two with a shield) and turns red when it is exceeded. Adding more weapons is still allowed.

## [0.6.4] - Level up button

### Changed
- The **Level up** button only appears when the character has the XP needed.

## [0.6.3] - Rest below 0 HP

### Fixed
- **Rest** no longer restores the HP of a character below 0 HP, as the rules require. A **Long rest** button replaces it while the character is wounded, restores all HP and posts it to the chat.

### Added
- Wounded characters (below 0 HP) are shown in red with "Wounded" on the sheet, and their token gets the *Bleeding* status.

## [0.6.2] - Manifest URLs

### Added
- `url`, `manifest` and `download` in `system.json`, so Foundry can install and update the system from GitHub releases.

## [0.6.1] - Translations fix

### Fixed
- The interface showed raw keys (`SOTU.Sheet.Name`…) instead of text. The key `SOTU.Sheet` was both a text and the parent of other keys, which made Foundry discard the whole language file. It is now `SOTU.SheetLabel`.

## [0.6.0] - Initial version

### Added
- Foundry VTT system manifest (compatible with v13, verified on v14), based on the rules of *Searchers of the Unknown* by Nicolas Dessaux.
- Actor types **character** and **monster**, and Item type **weapon**.
- Character **AC and MV calculated** from armor and shield; number of attacks by level; XP needed to level up (2000 × level).
- Characters **start at level 1 and roll 1d8 HP**. After each level up, a button re-rolls all hit dice and the better total is kept.
- Rolls: **attack** (d20 ≤ target AC + level, uses the targeted token, with a damage button), **stealth and stunts**, **saving throw**, **dangers** (1d8 / 2d8 / 4d8), monster **morale**, **rest** and **level up**.
- **Initiative** `1d10 + AC`.
- Weapons as items, with damage by category (d4, d6, d8, d10).
- **Race** selector (human, dwarf, hobbit, elf), with no effect on the rules.
- **Two-tab sheet**: Sheet and Background (monsters get Sheet and Description).
- Full **English and Spanish** support: `lang/en.json` and `lang/es.json`, with localized sheets, chat messages, notifications and document types. Other languages fall back to English.
- `README.md` and `README.es.md`, `LICENSE` (MIT) and this changelog.
- Dice So Nice and Dice Tray declared as recommended modules.
