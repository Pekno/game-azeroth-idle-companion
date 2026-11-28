import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { exportM2, exportRaw, exportTexture, start, stop } from '../bake-models/wowexport.ts';
import { textureIds } from './m2.ts';

/*
 * The spell models a reference needs, exported from the client by the bake's own wow.export (tools/bake-models/wowexport.ts:
 * its clone, its profile, its control server; never the owner's own wow.export): into local/client/spells/<model>/ the glTF with
 * batches.json (how the client blends each mesh), the raw .m2 (the particles, ribbons and bones the glTF drops: m2.ts reads
 * them) and every texture of its table as a PNG with its alpha (the particles' too, in textures/). A model already there is
 * skipped unless `force`.
 */

export interface ExportReport {
  [model: string]: { files?: string[]; error?: string; textures?: Array<{ id: number; tex?: string; png?: string; error?: string }> };
}

/** The folder a model's export lives in. */
export const modelDir = (spells: string, model: string) => join(spells, model.split('/').pop()!.replace(/\.m2$/, ''));

export async function exportModels(spells: string, models: readonly string[], names: ReadonlyMap<number, string>, force = false): Promise<ExportReport> {
  const todo = models.filter((m) => force || !existsSync(join(modelDir(spells, m), m.split('/').pop()!)));
  const reportFile = join(spells, 'export-report.json');
  const report: ExportReport = existsSync(reportFile) ? JSON.parse(readFileSync(reportFile, 'utf8')) : {};
  if (!todo.length) return report;
  console.log(`exporting ${todo.length} model(s) from the client (wow.export)…`);
  await start();
  try {
    for (const m of todo) {
      const path = m.includes('/') ? m : `spells/${m}`;
      const dir = modelDir(spells, m);
      mkdirSync(dir, { recursive: true });
      const entry: ExportReport[string] = {};
      try {
        entry.files = (await exportM2(path, dir, true)).files;
      } catch (e) {
        entry.error = String(e);
      }
      try {
        const raw = (await exportRaw(path, dir)).files[0];
        entry.textures = [];
        for (const id of textureIds(raw)) {
          const tex = names.get(id);
          if (!id || !tex) {
            entry.textures.push({ id });
            continue;
          }
          try {
            entry.textures.push({ id, tex, png: (await exportTexture(tex, join(dir, 'textures'), true)).files[0] });
          } catch (e) {
            entry.textures.push({ id, tex, error: String(e) });
          }
        }
      } catch (e) {
        entry.error = `${entry.error ?? ''} raw: ${String(e)}`.trim();
      }
      report[m] = entry;
      console.log(`  ${m}: ${entry.textures?.length ?? 0} textures${entry.error ? ` (${entry.error})` : ''}`);
    }
  } finally {
    writeFileSync(reportFile, JSON.stringify(report, null, 1));
    await stop();
  }
  return report;
}
