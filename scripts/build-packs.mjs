#!/usr/bin/env node
// Builds the LevelDB compendium from packs/_source/<pack>/*.json; close the world first (LevelDB locks the folder)
import { readFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SYSTEM_ID = "searchers-of-the-unknown";
const CORE_VERSION = "14.369";
// classic-level ships with Foundry; FOUNDRY_APP points to another install
const APP = process.env.FOUNDRY_APP ?? join(homedir(), "foundryvtt/resources/app");
const { ClassicLevel } = createRequire(join(APP, "package.json"))("classic-level");

const manifest = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));
const stats = { coreVersion: CORE_VERSION, systemId: SYSTEM_ID, systemVersion: manifest.version, createdTime: null, modifiedTime: null, lastModifiedBy: null };
const withStats = doc => ({ ...doc, _stats: { ...stats } });

// Optional pack names as arguments build only those (a pack Foundry has open must not be rebuilt)
const only = process.argv.slice(2);
for (const pack of (manifest.packs ?? []).filter(p => !only.length || only.includes(p.name))) {
  const src = join(ROOT, "packs/_source", pack.name);
  const dest = join(ROOT, pack.path);
  if (existsSync(dest)) rmSync(dest, { recursive: true });
  const db = new ClassicLevel(dest, { keyEncoding: "utf8", valueEncoding: "json" });
  await db.open();
  const batch = db.batch();
  const collection = pack.type === "Actor" ? "actors" : "journal";
  const embedded = pack.type === "Actor" ? "items" : "pages";
  let n = 0;
  for (const file of readdirSync(src).filter(f => f.endsWith(".json")).sort()) {
    const doc = JSON.parse(readFileSync(join(src, file), "utf8"));
    if (file.startsWith("_")) { batch.put(`!folders!${doc._id}`, withStats(doc)); continue; }
    // Embedded docs go in a sublevel (!actors.items!ACTOR.ITEM); the actor keeps only their ids
    const children = doc[embedded] ?? [];
    for (const child of children) batch.put(`!${collection}.${embedded}!${doc._id}.${child._id}`, withStats(child));
    batch.put(`!${collection}!${doc._id}`, withStats({ ...doc, [embedded]: children.map(c => c._id) }));
    n++;
  }
  await batch.write();
  await db.close();
  console.log(`✔ ${pack.name}: ${n} documentos -> ${pack.path}`);
}
