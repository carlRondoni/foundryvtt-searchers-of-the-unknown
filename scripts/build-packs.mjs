#!/usr/bin/env node
// Genera el compendio LevelDB a partir de las fuentes JSON. Uso: node scripts/build-packs.mjs
// Cierra antes el mundo (o el servidor) si tiene abierto el compendio: LevelDB bloquea la carpeta.
// Fuente: packs/_source/<pack>/*.json (un actor por archivo, con sus armas en `items`).
// Los archivos que empiezan por "_" son carpetas del compendio.
import { readFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SYSTEM_ID = "searchers-of-the-unknown";
const CORE_VERSION = "14.369";
// classic-level viene con Foundry; FOUNDRY_APP permite indicar otra instalación.
const APP = process.env.FOUNDRY_APP ?? join(homedir(), "foundryvtt/resources/app");
const { ClassicLevel } = createRequire(join(APP, "package.json"))("classic-level");

const manifest = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));
const stats = { coreVersion: CORE_VERSION, systemId: SYSTEM_ID, systemVersion: manifest.version, createdTime: null, modifiedTime: null, lastModifiedBy: null };
const withStats = doc => ({ ...doc, _stats: { ...stats } });

for (const pack of manifest.packs ?? []) {
  const src = join(ROOT, "packs/_source", pack.name);
  const dest = join(ROOT, pack.path);
  if (existsSync(dest)) rmSync(dest, { recursive: true });
  const db = new ClassicLevel(dest, { keyEncoding: "utf8", valueEncoding: "json" });
  await db.open();
  const batch = db.batch();
  const collection = pack.type === "Actor" ? "actors" : pack.type.toLowerCase() + "s";
  let n = 0;
  for (const file of readdirSync(src).filter(f => f.endsWith(".json")).sort()) {
    const doc = JSON.parse(readFileSync(join(src, file), "utf8"));
    if (file.startsWith("_")) { batch.put(`!folders!${doc._id}`, withStats(doc)); continue; }
    // Foundry guarda los documentos incrustados en sub-bases (!actors.items!ACTOR.ITEM) y el actor solo lleva sus ids.
    const items = doc.items ?? [];
    for (const item of items) batch.put(`!${collection}.items!${doc._id}.${item._id}`, withStats(item));
    batch.put(`!${collection}!${doc._id}`, withStats({ ...doc, items: items.map(i => i._id) }));
    n++;
  }
  await batch.write();
  await db.close();
  console.log(`✔ ${pack.name}: ${n} documentos -> ${pack.path}`);
}
