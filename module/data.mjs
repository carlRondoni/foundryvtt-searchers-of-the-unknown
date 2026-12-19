import { ARMORS, SHIELD, WEAPONS, RACES } from "./config.mjs";

const { NumberField, StringField, BooleanField, SchemaField } = foundry.data.fields;
const { TypeDataModel } = foundry.abstract;

const int = (initial, min = 0) => new NumberField({ required: true, integer: true, min, initial });

export class CharacterData extends TypeDataModel {
  static defineSchema() {
    return {
      level: int(1, 1),
      xp: int(0),
      hp: new SchemaField({
        value: new NumberField({ required: true, integer: true, initial: 0 }), // can be <= 0
        max: int(0) // set by the first 1d8 roll
      }),
      hpRolled: new BooleanField({ initial: false }),
      captured: new BooleanField({ initial: false }), // captive: disabled until the GM frees them
      armor: new StringField({ required: true, initial: "none", choices: Object.keys(ARMORS) }),
      shield: new BooleanField({ initial: false }),
      race: new StringField({ required: true, initial: "human", choices: Object.keys(RACES) }),
      biography: new StringField({ initial: "" })
    };
  }

  static migrateData(source) {
    const legacy = { halfling: "hobbit", darkelf: "elf", halfelf: "elf", halforc: "human" };
    if (source.race in legacy) source.race = legacy[source.race];
    else if (source.race && !(source.race in RACES)) source.race = "human";
    // Level 0 no longer exists: its HP are kept as the previous total for the 1d8 roll
    if (source.level === 0) source.level = 1;
    return super.migrateData(source);
  }

  prepareDerivedData() {
    const armor = ARMORS[this.armor] ?? ARMORS.none;
    this.ac = armor.ac + (this.shield ? SHIELD.ac : 0);
    this.mv = armor.mv + (this.shield ? SHIELD.mv : 0);
    this.hd = this.level;
    this.attacks = 1 + Math.floor(Math.max(0, this.level - 1) / 4);
    this.saveTarget = this.level + 4;
    this.xpNeeded = 2000 * this.level;
  }
}

export class MonsterData extends TypeDataModel {
  static defineSchema() {
    return {
      ac: new NumberField({ required: true, integer: true, initial: 6 }),
      mv: int(9),
      hd: int(1, 1),
      hp: new SchemaField({
        value: new NumberField({ required: true, integer: true, initial: 4 }),
        max: int(4)
      }),
      attacks: int(1, 1),
      damage: new StringField({ required: true, initial: "1d6" }),
      hpFormula: new StringField({ required: true, initial: "" }), // HP formula (e.g. 4d8+4), rolled by hand
      hpRolled: new BooleanField({ initial: false }),
      biography: new StringField({ initial: "" })
    };
  }

  prepareDerivedData() {
    this.saveTarget = this.hd + 4;
    this.xpValue = 100 * this.hd;
  }
}

export class WeaponData extends TypeDataModel {
  static defineSchema() {
    return {
      category: new StringField({ required: true, initial: "melee", choices: Object.keys(WEAPONS) }),
      damageFormula: new StringField({ required: true, initial: "" }), // monster weapons only; empty = the category's
      description: new StringField({ initial: "" })
    };
  }

  prepareDerivedData() {
    const free = this.damageFormula?.trim();
    this.damage = free && this.parent?.parent?.type === "monster"
      ? free
      : (WEAPONS[this.category] ?? WEAPONS.melee).die;
  }
}

export class ScrollData extends TypeDataModel {
  static defineSchema() {
    return {
      level: int(1, 1),
      description: new StringField({ initial: "" })
    };
  }
}
