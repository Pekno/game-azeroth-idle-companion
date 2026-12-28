/*
 * Runs inside wow.export (local/wow.export/app/package.json injects it with inject_js_end; see ../wowexport.ts) and
 * serves the bake tools on 127.0.0.1:GA_CONTROL_PORT. CommonJS, because NW.js loads it as a Node module in the
 * window's context (--mixed-context). It requires wow.export's own modules from the clone: Node caches them by real
 * path, so `core`, `modules`, `log` are the instances app.js uses.
 *
 *   GET  /status                        { ready, busy, version, error }
 *   POST /character { name, data, out } a saved character (wow.export's format) loaded in the Character tab, exported
 *   POST /creature { model, textures, out } an M2 with its skin (texture FileDataIDs), exported
 *   POST /npc { displayId, weapons, out } a humanoid creature display (CreatureDisplayInfoExtra) made a character, exported
 *   POST /item { item, out }            an item's model (a creature's weapon) with its textures, exported alone
 *   POST /wmo { path, out, doodadSet }  a WMO building by client path, with its doodads (doodads.json)
 *   POST /m2 { path, out }              an M2 prop by client path
 *   POST /texture { path, out }         a BLP by client path, as a PNG without its alpha (an opaque wall's alpha is its specular mask)
 *   POST /instance { map }              what an instance's map places: its M2s and WMOs with their counts, each WMO's doodads and textures
 *   POST /wmo-groups { map }            every WMO an instance's map places, with its placement and each group's id and bounding box
 *   POST /retail-maps { maps }          retail's UiMap rows placing those instance maps, from Blizzard's CDN (spends the instance)
 *   POST /locale-tables { product, locales, tables } the text columns of a product's tables in each locale, from Blizzard's CDN (spends the instance)
 *   POST /quit
 *
 * Each export goes to its own folder: config.exportDirectory is set to `out` (emptied first), so the model, its
 * skins and the item textures land together, and two characters of the same race and sex no longer overwrite each other.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');

const SRC = path.resolve(__dirname, '../../../local/wow.export/repo/src');
const wx = (p) => require(path.join(SRC, 'js', p));
const core = wx('core');
const modules = wx('modules');
const log = wx('log');
const ExportHelper = wx('casc/export-helper');
const listfile = wx('casc/listfile');
const M2Exporter = wx('3D/exporters/M2Exporter');
const WMOExporter = wx('3D/exporters/WMOExporter');
const WMOLoader = wx('3D/loaders/WMOLoader');
const ADTLoader = wx('3D/loaders/ADTLoader');
const WDTLoader = wx('3D/loaders/WDTLoader');
const SKELLoader = wx('3D/loaders/SKELLoader');
const M2Loader = wx('3D/loaders/M2Loader');
const InstallType = wx('install-type');
const BLPFile = wx('casc/blp');
const db2 = wx('casc/db2');
const DBCreatures = wx('db/caches/DBCreatures');
const DBExtra = wx('db/caches/DBCreatureDisplayExtra');
const DBNpcEquipment = wx('db/caches/DBNpcEquipment');
const DBItemModels = wx('db/caches/DBItemModels');
const DBChr = wx('db/caches/DBCharacterCustomization');
const EquipmentSlots = wx('wow/EquipmentSlots');

const PORT = Number(process.env.GA_CONTROL_PORT || 17760);
const VERSION = require(path.join(SRC, '../package.json')).version;

let ready = false;
let error = null;
let busy = false;

/* ---------- watching wow.export ---------- */

// Its log is the only trace of the character tab's appearance refreshes (several run at once, from its watchers).
let lastLog = Date.now();
let refreshing = 0;
const write = log.write;
log.write = (...params) => {
	lastLog = Date.now();
	const msg = String(params[0]);
	if (msg === 'Refreshing character appearance...') refreshing++;
	else if (msg === 'Character appearance refresh complete') refreshing = Math.max(0, refreshing - 1);
	return write.apply(log, params);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(test, what, ms) {
	const end = Date.now() + ms;
	while (!test()) {
		if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
		await sleep(100);
	}
}

/** A module's live component (its tab shown), found in the Vue tree from the root. */
function instance(name) {
	const stack = [core.view.$];
	const visit = (v) => {
		if (!v || typeof v !== 'object') return;
		if (v.component) stack.push(v.component);
		else if (Array.isArray(v.children)) v.children.forEach(visit);
	};
	while (stack.length) {
		const inst = stack.pop();
		if (inst.type && inst.type.__name === name) return inst.proxy;
		visit(inst.subTree);
	}
	return null;
}

/** The files under a folder written since `since` (ms), relative to it. */
function filesOf(dir, since, base = dir) {
	if (!fs.existsSync(dir)) return [];
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const p = path.join(dir, e.name);
		if (e.isDirectory()) return filesOf(p, since, base);
		return fs.statSync(p).mtimeMs >= since ? [path.relative(base, p).replaceAll('\\', '/')] : [];
	});
}

/**
 * Exports land in `out` over the previous export, same paths (a hero's name fixes its model): the bake reads only what
 * the glTF references. Not emptied first: on Windows a folder deleted while another process holds a handle on it
 * stays « delete pending », unreadable, until that handle closes.
 */
function exportTo(out) {
	fs.mkdirSync(out, { recursive: true });
	core.view.config.exportDirectory = out;
}

/* ---------- boot: the install, then the Character tab ---------- */

async function boot() {
	await until(() => core.view && core.view.$ && instance('source_select'), 'the source screen', 60_000);
	const recent = core.view.config.recentLocal && core.view.config.recentLocal[0];
	if (!recent) throw new Error('the profile has no recent local install');
	instance('source_select').open_local_install(recent.path, recent.product);
	await until(() => core.view.casc && core.view.installType === InstallType.CASC, `the ${recent.product} install`, 5 * 60_000);
	modules.tab_characters.setActive();
	// Its mounted() loads the tables behind the loading screen, then lists the races and shows a default character.
	const shown = () => instance('tab_characters') && !core.view.isLoading && core.view.chrCustRaces.length > 0;
	await until(() => shown() && core.view.chrModelViewerContext && core.view.chrModelViewerContext.gl_context, 'the Character tab', 5 * 60_000);
	await settle();
	ready = true;
	log.write('bake control: ready on 127.0.0.1:%d', PORT);
}

/* ---------- the exports ---------- */

/** Waits for the character to be loaded and dressed: no model loading, no appearance refresh, a quiet log. */
async function settle() {
	await until(() => !core.view.chrModelLoading && refreshing === 0 && Date.now() - lastLog > 750, 'the character to load', 120_000).catch((e) => {
		// A refresh that threw never logs its end: past a long quiet spell, go on.
		if (Date.now() - lastLog < 5000) throw e;
	});
}

/** A hero: never with the last NPC's baked skin (the Character tab reads it on every refresh). */
async function exportCharacter({ name, data, out }) {
	core.view.chrCustBakedNPCTexture = null;
	return loadAndExport(name, data, out);
}

/** Loads a saved character in the Character tab, waits for it to be dressed, exports it into `out`. */
async function loadAndExport(name, data, out) {
	const tab = instance('tab_characters');
	if (!tab) throw new Error('the Character tab is not open');
	const dir = core.view.config.characterExportPath;
	const file_name = `${name}.json`;
	fs.writeFileSync(path.join(dir, file_name), JSON.stringify(data, null, '\t'));
	await tab.on_load_character({ name, id: '00000', file_name });
	await sleep(200);
	await settle();
	const race = core.view.chrCustRaceSelection[0];
	const model = core.view.chrCustModelSelection[0];
	if (!race || race.id !== data.race_id || !model || model.id !== data.model_id)
		throw new Error(`loaded race ${race && race.id} model ${model && model.id}, not race ${data.race_id} model ${data.model_id}`);

	const since = Date.now() - 1000;
	exportTo(out);
	core.view.config.exportCharacterFormat = 'GLTF';
	tab.export_character();
	// export_char_model raises isBusy before its first await and lowers it when done.
	if (!core.view.isBusy) throw new Error('the export did not start');
	await until(() => !core.view.isBusy, 'the export', 180_000);
	const files = filesOf(out, since);
	// The glTF is named after the active model: a model the tab can't load (no customization options) leaves the
	// previous one active while the race and model selections still read right.
	const gltf = modelGltf(DBChr.get_model_file_data_id(data.model_id));
	if (!files.some((f) => f.toLowerCase() === gltf)) throw new Error(`the export wrote no ${gltf}: see wow.export's runtime.log in its profile`);
	fs.writeFileSync(path.join(out, 'attachments.json'), JSON.stringify(attachmentsOf(), null, '\t'));
	return { files: [...files, 'attachments.json'] };
}

/**
 * Where each item the glTF leaves unlinked at the feet hangs: `{ "<slot name>_Item<id>": { attachment, bone } }`, its
 * nodes being `<that>_<submesh>`. The bone is the model's attachment bone (its M2 attachment table: 11 the helm on the
 * head, 5/6 the shoulders, 1/2 the hands…), which the bake hangs the item from, as the client does (no rotation of its
 * own). Items skinned to the body (collection models) need nothing and aren't listed.
 */
function attachmentsOf() {
	const ctx = core.view.chrModelViewerContext;
	const active = ctx.getActiveRenderer();
	// As wow.export's getAttachmentTransform: the M2's table, else the .skel's (modern models, the goblin's).
	const attachment = (id) => active?.m2?.getAttachmentById(id) ?? active?.skelLoader?.getAttachmentById?.(id);
	const out = {};
	for (const [slot, entry] of ctx.getEquipmentRenderers()) {
		const first = entry.renderers.find((r) => !r.is_collection_style && r.attachment_id !== undefined);
		if (!first) continue;
		const at = attachment(first.attachment_id);
		if (!at) throw new Error(`the model has no attachment ${first.attachment_id} for slot ${slot}`);
		const name = EquipmentSlots.get_slot_name(slot) || `Slot${slot}`;
		out[`${name}_Item${entry.item_id}`] = { attachment: first.attachment_id, bone: at.bone };
	}
	return out;
}

/** The glTF an export of this model writes, relative to the export folder (as ExportHelper.getExportPath names it). */
function modelGltf(fdid) {
	const name = fdid && listfile.getByID(fdid);
	if (!name) throw new Error(`model ${fdid} is not in the listfile`);
	const file = core.view.config.removePathSpaces ? name.replace(/\s/g, '') : name;
	return ExportHelper.replaceExtension(file, '.gltf').replaceAll('\\', '/').toLowerCase();
}

let itemOfDisplay;
/**
 * ItemDisplayInfo id → the item showing it and its appearance modifier (the base appearance first): the NPCs' armour
 * is given by display (NPCModelItemSlotDisplayInfo), the Character tab dresses by item.
 */
async function itemsByDisplay() {
	if (itemOfDisplay) return itemOfDisplay;
	const displayOf = new Map([...(await db2.ItemAppearance.getAllRows())].map(([id, r]) => [id, r.ItemDisplayInfoID]));
	const map = new Map();
	for (const r of (await db2.ItemModifiedAppearance.getAllRows()).values()) {
		const d = displayOf.get(r.ItemAppearanceID);
		if (!d) continue;
		const had = map.get(d);
		if (!had || (r.ItemAppearanceModifierID === 0 && had.modifier !== 0)) map.set(d, { item: r.ItemID, modifier: r.ItemAppearanceModifierID });
	}
	return (itemOfDisplay = map);
}

/**
 * A humanoid creature display as a saved character: CreatureDisplayInfoExtra's race, sex and customization choices,
 * its armour (NPCModelItemSlotDisplayInfo, by item), the weapons given (CMaNGOS creature_equip_template, slot → item),
 * and its baked skin set on the Character tab before the load reads it.
 */
async function exportNpc({ displayId, weapons = {}, out }) {
	await DBCreatures.initializeCreatureData();
	await DBExtra.ensureInitialized();
	await DBNpcEquipment.ensureInitialized();
	const extraId = DBCreatures.getDisplayInfo(displayId)?.extendedDisplayInfoID;
	const x = extraId && DBExtra.get_extra(extraId);
	if (!x) throw new Error(`display ${displayId} has no CreatureDisplayInfoExtra`);
	const model_id = DBChr.get_chr_model_id(x.DisplayRaceID, x.DisplaySexID);
	if (model_id === undefined || !DBChr.get_options_for_model(model_id))
		throw new Error(`display ${displayId}: race ${x.DisplayRaceID} sex ${x.DisplaySexID} has no character model the tab can load`);

	const equipment = {};
	const equipment_skins = {};
	const missing = [];
	const items = await itemsByDisplay();
	for (const [slot, display] of DBNpcEquipment.get_equipment(extraId) ?? []) {
		const it = items.get(display);
		if (!it) {
			missing.push(display);
			continue;
		}
		equipment[slot] = it.item;
		equipment_skins[slot] = it.modifier;
	}
	// A version-2 save has both shoulders: the right one (30) mirrors the left.
	if (equipment[3]) {
		equipment[30] = equipment[3];
		equipment_skins[30] = equipment_skins[3];
	}
	for (const [slot, item] of Object.entries(weapons)) if (item) equipment[slot] = item;

	const bake = x.HDBakeMaterialResourcesID || x.BakeMaterialResourcesID;
	const bakeFdid = bake > 0 && DBChr.get_texture_file_data_id(bake);
	core.view.chrCustBakedNPCTexture = bakeFdid ? new BLPFile(await core.view.casc.getFile(bakeFdid)) : null;
	const data = {
		version: 2,
		race_id: x.DisplayRaceID,
		model_id,
		choices: DBExtra.get_customization_choices(extraId) ?? [],
		equipment,
		equipment_skins,
		guild_tabard: { background: 0, border_style: 0, border_color: 0, emblem_design: 0, emblem_color: 0 },
	};
	return { ...(await loadAndExport(`npc${displayId}`, data, out)), missing };
}

async function exportCreature({ model, textures, out }) {
	const name = listfile.getByID(model);
	if (!name) throw new Error(`model ${model} is not in the listfile`);
	const since = Date.now() - 1000;
	exportTo(out);
	const exporter = new M2Exporter(await core.view.casc.getFile(model), textures, model);
	const helper = new ExportHelper(1, 'model');
	helper.start();
	try {
		await exporter.exportAsGLTF(ExportHelper.replaceExtension(ExportHelper.getExportPath(name), '.gltf'), helper, 'gltf');
		helper.mark(name, true);
	} finally {
		helper.finish(false);
	}
	const files = filesOf(out, since);
	if (!files.some((f) => f.endsWith('.gltf'))) throw new Error(`the export of ${name} wrote no glTF`);
	fs.writeFileSync(path.join(out, 'attachment-points.json'), JSON.stringify(await attachmentPoints(exporter.m2), null, '\t'));
	return { files: [...files, 'attachment-points.json'] };
}

/** An M2 by its fileDataID exported as a glTF into the current export folder (`exportTo` done); its path relative to it. */
async function exportM2File(fdid, textures) {
	const name = listfile.getByID(fdid);
	if (!name) throw new Error(`model ${fdid} is not in the listfile`);
	const exporter = new M2Exporter(await core.view.casc.getFile(fdid), textures, fdid);
	const helper = new ExportHelper(1, 'model');
	helper.start();
	try {
		await exporter.exportAsGLTF(ExportHelper.replaceExtension(ExportHelper.getExportPath(name), '.gltf'), helper, 'gltf');
		helper.mark(name, true);
	} finally {
		helper.finish(false);
	}
	return modelGltf(fdid);
}

/** The FileDataID of a client path (any case, any slash), or an error. */
function fdidOf(file) {
	const fdid = listfile.getByFilename(file);
	if (!fdid) throw new Error(`${file} is not in the listfile`);
	return fdid;
}

/** An M2 prop by its client path, with the textures its file names. */
async function exportM2({ path: file, out, batches = false }) {
	const fdid = fdidOf(file);
	const since = Date.now() - 1000;
	exportTo(out);
	const gltf = await exportM2File(fdid, []);
	if (batches) await writeBatches(fdid, out);
	const files = filesOf(out, since);
	if (!files.some((f) => f.toLowerCase() === gltf)) throw new Error(`the export of ${file} wrote no ${gltf}`);
	return { files };
}

/**
 * `batches.json` into `out`: for each submesh of the first skin (the glTF's meshes, in this order), how the client draws it, which the
 * glTF drops: its material's blending mode (0 opaque, 1 alpha key, 2 alpha, 3 no alpha add, 4 add, 5 mod, 6 mod 2x) and flags (0x1 unlit,
 * 0x2 unfogged, 0x4 two-sided, 0x8 no depth test, 0x10 no depth write), its layer and priority, and its texture's file.
 */
async function writeBatches(fdid, out) {
	const m2 = new M2Loader(await core.view.casc.getFile(fdid));
	await m2.load();
	const skin = await m2.getSkin(0);
	const rows = skin.subMeshes.map((_, i) => {
		const u = skin.textureUnits.find((t) => t.skinSectionIndex === i);
		if (!u) return null;
		const material = m2.materials[u.materialIndex] ?? {};
		const texture = m2.textures[m2.textureCombos[u.textureComboIndex]];
		return {
			blend: material.blendingMode, flags: material.flags, layer: u.materialLayer, priority: u.priority, shader: u.shaderID,
			texture: texture?.fileDataID ? listfile.getByID(texture.fileDataID) ?? null : null,
		};
	});
	fs.writeFileSync(path.join(out, 'batches.json'), JSON.stringify(rows, null, '\t'));
}

/**
 * A WMO building by its client path, exported as a glTF (every group that has geometry: wow.export's glTF leaves its
 * doodads out) and its doodads of set 0 (`$DefaultGlobal`) and of `doodadSet`, each distinct M2 as a glTF of its own.
 * Writes `doodads.json` into `out`: `[{ file, position, rotation, scale, set }]`, `file` the doodad's glTF relative to
 * `out`, the transform in the WMO glTF's own space: WMOLoader reads a vertex (x, y, z) as (x, z, -y) (Y up), so a
 * doodad's position and its quaternion's vector part are mapped the same way, `rotation` being [x, y, z, w] and `scale`
 * a number. The M2 glTFs are Y up on the same mapping, so a doodad's node is simply translated, rotated and scaled.
 * `wmo.json` names the files and the doodad sets.
 */
async function exportWmo({ path: file, out, doodadSet = 0 }) {
	const fdid = fdidOf(file);
	const since = Date.now() - 1000;
	exportTo(out);
	const exporter = new WMOExporter(await core.view.casc.getFile(fdid), fdid);
	const helper = new ExportHelper(1, 'model');
	helper.start();
	const wmo = exporter.wmo;
	const doodads = [];
	let gltf;
	try {
		await wmo.load();
		gltf = ExportHelper.replaceExtension(ExportHelper.getExportPath(listfile.getByID(fdid) ?? file), '.gltf');
		await exporter.exportAsGLTF(gltf, helper, 'gltf');
		helper.mark(file, true);

		const sets = wmo.doodadSets ?? [];
		log.write('WMO %s: doodad sets %s', file, sets.map((s, i) => `${i} ${s.name} (${s.doodadCount})`).join(', '));
		if (doodadSet >= sets.length) throw new Error(`${file} has ${sets.length} doodad sets, not a set ${doodadSet}`);
		const chosen = [...new Set([0, doodadSet])].filter((i) => sets[i]);
		const done = new Map();
		for (const i of chosen) {
			const set = sets[i];
			for (let k = 0; k < set.doodadCount; k++) {
				const d = wmo.doodads[set.firstInstanceIndex + k];
				const name = wmo.fileDataIDs ? listfile.getByID(wmo.fileDataIDs[d.offset]) : wmo.doodadNames[d.offset];
				const id = wmo.fileDataIDs ? wmo.fileDataIDs[d.offset] : listfile.getByFilename(name);
				if (!id || !name) {
					log.write('WMO %s: doodad %s has no file in the listfile', file, name);
					continue;
				}
				if (!done.has(id)) {
					try {
						done.set(id, await exportM2File(id, []));
					} catch (e) {
						// A model the client can't open (a post-Classic file in the listfile) is left out, said in the log.
						log.write('WMO %s: doodad %s not exported: %s', file, name, e.message);
						done.set(id, null);
					}
				}
				if (!done.get(id)) continue;
				const [x, y, z] = d.position;
				const [qx, qy, qz, qw] = d.rotation;
				doodads.push({ file: done.get(id), name, set: set.name, position: [x, z, -y], rotation: [qx, qz, -qy, qw], scale: d.scale });
			}
		}
		fs.writeFileSync(path.join(out, 'doodads.json'), JSON.stringify(doodads, null, '\t'));
		fs.writeFileSync(path.join(out, 'wmo.json'), JSON.stringify({ gltf: modelGltf(fdid), sets: sets.map((s) => s.name), chosen }, null, '\t'));
	} finally {
		helper.finish(false);
		WMOExporter.clearCache?.();
	}
	const files = filesOf(out, since);
	if (!files.some((f) => f.toLowerCase() === modelGltf(fdid))) throw new Error(`the export of ${file} wrote no ${modelGltf(fdid)}`);
	return { files, doodads: doodads.length, sets: (wmo.doodadSets ?? []).map((s) => s.name) };
}

/**
 * An item's model alone, as the client hangs it on a plain creature (a kobold's pick, a murloc's spear, the Unholy Axe
 * that an invisible stalker holds): its display's first model resource (no race or sex to choose one by) and its
 * textures. Its origin is the grip. Writes `item.json` ({ item, display, gltf }) beside it; an item the client has no
 * model for (the creature holds nothing you can see) gets one with a null `gltf`.
 */
async function exportItem({ item, out }) {
	await DBItemModels.ensureInitialized();
	const display = DBItemModels.getItemDisplay(item);
	const model = display?.models[0];
	if (!model) {
		fs.mkdirSync(out, { recursive: true });
		fs.writeFileSync(path.join(out, 'item.json'), JSON.stringify({ item, display: display?.ID ?? null, gltf: null }, null, '\t'));
		return { files: ['item.json'] };
	}
	const name = listfile.getByID(model);
	if (!name) throw new Error(`item ${item}: model ${model} is not in the listfile`);
	const since = Date.now() - 1000;
	exportTo(out);
	const exporter = new M2Exporter(await core.view.casc.getFile(model), display.textures, model);
	const helper = new ExportHelper(1, 'model');
	helper.start();
	try {
		await exporter.exportAsGLTF(ExportHelper.replaceExtension(ExportHelper.getExportPath(name), '.gltf'), helper, 'gltf');
		helper.mark(name, true);
	} finally {
		helper.finish(false);
	}
	const files = filesOf(out, since);
	const gltf = modelGltf(model);
	if (!files.some((f) => f.toLowerCase() === gltf)) throw new Error(`the export of item ${item} wrote no ${gltf}`);
	fs.writeFileSync(path.join(out, 'item.json'), JSON.stringify({ item, display: display.ID, gltf }, null, '\t'));
	return { files: [...files, 'item.json'] };
}

/**
 * A creature model's attachment points, `{ "<id>": { bone, position } }` (the M2's table, else its .skel's for a modern
 * model): 0 is a mount's seat (MountMain), where the bake hangs a rider.
 */
async function attachmentPoints(m2) {
	let table = m2.attachments ?? [];
	if (!table.length && m2.skeletonFileID) {
		const skel = new SKELLoader(await core.view.casc.getFile(m2.skeletonFileID));
		await skel.load();
		table = skel.attachments ?? [];
	}
	return Object.fromEntries(table.map((a) => [a.id, { bone: a.bone, position: [...a.position] }]));
}

/* ---------- the server ---------- */

let queue = Promise.resolve();
/** One export at a time, in order. */
function enqueue(job) {
	const run = queue.then(async () => {
		busy = true;
		try {
			return await job();
		} finally {
			busy = false;
		}
	});
	queue = run.catch(() => undefined);
	return run;
}

/**
 * Each model's sequences, `{ "<fdid>": [{ id, variation, duration, movespeed }] }` (the M2's table, else its .skel's):
 * how long a clip lasts (ms) and how fast the model goes while it plays (yards a second, at scale 1), which a glTF
 * export drops. Nothing is exported; a model that can't be read is left out.
 */
async function sequences({ models }) {
	const out = {};
	for (const fdid of models) {
		try {
			const m2 = new M2Loader(await core.view.casc.getFile(fdid));
			await m2.load();
			let table = m2.animations ?? [];
			if (!table.length && m2.skeletonFileID) {
				const skel = new SKELLoader(await core.view.casc.getFile(m2.skeletonFileID));
				await skel.load();
				table = skel.animations ?? [];
			}
			out[fdid] = table.map((a) => ({ id: a.id, variation: a.variationIndex, duration: a.duration, movespeed: a.movespeed }));
		} catch (e) {
			log.write('sequences of %d: %s', fdid, e.message);
		}
	}
	return out;
}

/** Each model's attachment points, `{ "<fdid>": { "<id>": { bone, position } } }` (attachmentPoints), nothing exported. */
async function attachments({ models }) {
	const out = {};
	for (const fdid of models) {
		try {
			const m2 = new M2Loader(await core.view.casc.getFile(fdid));
			await m2.load();
			out[fdid] = await attachmentPoints(m2);
		} catch (e) {
			log.write('attachments of %d: %s', fdid, e.message);
		}
	}
	return out;
}

/** A client file's bytes as they are in the archive, by its path, into `out`/<its file name> (an M2's own camera table, which the glTF drops). */
async function rawFile({ path: file, out }) {
	const fdid = fdidOf(file);
	fs.mkdirSync(out, { recursive: true });
	const target = path.join(out, path.basename(file));
	await (await core.view.casc.getFile(fdid)).writeToFile(target);
	return { files: [target] };
}

/** A BLP as a PNG named after it, its alpha left out unless `alpha` (a UI texture's cut-outs). */
async function exportTexture({ path: file, out, alpha = false }) {
	const fdid = fdidOf(file);
	fs.mkdirSync(out, { recursive: true });
	const target = path.join(out, ExportHelper.replaceExtension(path.basename(file), '.png'));
	await new BLPFile(await core.view.casc.getFile(fdid)).saveToPNG(target, alpha ? 0b1111 : 0b0111);
	return { files: [target] };
}

/** One more of `key` in a Map of counts. */
const bump = (counts, key, by = 1) => counts.set(key, (counts.get(key) ?? 0) + by);
/** A Map of counts as [{ name, count }], the most first. */
const ranked = (counts) => [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
/** A client path as the listfile spells it. */
const clientPath = (name) => name.toLowerCase().replaceAll('\\', '/').replace(/\.mdx$/, '.m2');

/** A WMO's doodads (over all its sets, by instances placed) and its textures (by triangles drawn with them), read from the client. */
async function inspectWmo(file) {
	const fdid = listfile.getByFilename(file);
	if (!fdid) return { file, error: 'not in the listfile' };
	const wmo = new WMOLoader(await core.view.casc.getFile(fdid), fdid);
	await wmo.load();
	const doodads = new Map();
	for (const d of wmo.doodads ?? []) {
		const name = wmo.fileDataIDs ? listfile.getByID(wmo.fileDataIDs[d.offset]) : wmo.doodadNames?.[d.offset];
		if (name) bump(doodads, clientPath(name));
	}
	const texOf = (m) => (wmo.textureNames ? wmo.textureNames[m.texture1] : listfile.getByID(m.texture1));
	const textures = new Map();
	// Every material is named, and the triangles counted on a sample of the groups: reading all of a big raid's takes far too long.
	for (const m of wmo.materials ?? []) if (texOf(m)) bump(textures, clientPath(texOf(m)), 0);
	const step = Math.max(1, Math.floor(wmo.groupCount / 10));
	for (let g = 0; g < wmo.groupCount; g += step) {
		const group = await wmo.getGroup(g);
		for (const face of group.materialInfo ?? []) {
			// 255: a collision-only triangle, not drawn.
			const m = face.materialID !== 255 && wmo.materials[face.materialID];
			const name = m && texOf(m);
			if (name) bump(textures, clientPath(name));
		}
	}
	return { file, groups: wmo.groupCount, doodads: ranked(doodads), textures: ranked(textures) };
}

/**
 * What an instance's map (Map.csv's Directory) really places: the M2s and WMOs of its WDT and of its ADTs' object files, by
 * how many times, then each WMO inspected. The listfile holds post-Classic paths and the folders' names say little, so
 * this is what decides which of the client's pieces belong to an instance.
 */
async function inspectInstance({ map }) {
	const dir = map.toLowerCase();
	const wdt = new WDTLoader(await core.view.casc.getFile(fdidOf(`world/maps/${dir}/${dir}.wdt`)));
	wdt.load();
	const m2s = new Map();
	const wmos = new Map();
	if (wdt.worldModel) bump(wmos, clientPath(wdt.worldModel));
	else if (wdt.worldModelPlacement?.id && listfile.getByID(wdt.worldModelPlacement.id)) bump(wmos, listfile.getByID(wdt.worldModelPlacement.id));
	let tiles = 0;
	for (let i = 0; i < 64 * 64; i++) {
		const named = listfile.getByFilename(`world/maps/${dir}/${dir}_${i % 64}_${(i / 64) | 0}_obj0.adt`);
		const fdid = wdt.entries?.[i]?.obj0ADT || named;
		if (!fdid) continue;
		const adt = new ADTLoader(await core.view.casc.getFile(fdid));
		adt.loadObj();
		tiles++;
		for (const m of adt.models ?? []) {
			const name = adt.m2Names ? adt.m2Names[adt.m2Offsets[m.mmidEntry]] : listfile.getByID(m.mmidEntry);
			if (name) bump(m2s, clientPath(name));
		}
		for (const m of adt.worldModels ?? []) {
			const name = adt.wmoNames ? adt.wmoNames[adt.wmoOffsets[m.mwidEntry]] : listfile.getByID(m.mwidEntry);
			if (name) bump(wmos, clientPath(name));
		}
	}
	const inspected = [];
	for (const { name, count } of ranked(wmos)) {
		try {
			inspected.push({ ...(await inspectWmo(name)), count });
		} catch (e) {
			inspected.push({ file: name, count, error: e.message });
		}
	}
	return { map, tiles, m2s: ranked(m2s), wmos: inspected };
}

/**
 * Every WMO an instance's map (Map.csv's Directory) places, with its placement as the file stores it (the WDT's global
 * one, or each ADT object file's) and each group's id (MOGP.groupID: what retail's UiMapAssignment.WMOGroupID names) and
 * bounding box in the WMO's own frame. The tool turns them into world boxes (tools/dungeon-maps/). `global`, a WMO's
 * client path, stands for the WDT's global WMO (placed the same way), when the map's own is another build of it.
 */
async function wmoGroups({ map, global = null }) {
	const dir = map.toLowerCase();
	const wdt = new WDTLoader(await core.view.casc.getFile(fdidOf(`world/maps/${dir}/${dir}.wdt`)));
	wdt.load();
	const placed = [];
	const p = wdt.worldModelPlacement;
	const globalName = global ?? (wdt.worldModel ? clientPath(wdt.worldModel) : p?.id ? listfile.getByID(p.id) : null);
	if (p && globalName) placed.push({ file: globalName, global: true, position: p.position, rotation: p.rotation, scale: p.scale });
	for (let i = 0; i < 64 * 64; i++) {
		const named = listfile.getByFilename(`world/maps/${dir}/${dir}_${i % 64}_${(i / 64) | 0}_obj0.adt`);
		const fdid = wdt.entries?.[i]?.obj0ADT || named;
		if (!fdid) continue;
		const adt = new ADTLoader(await core.view.casc.getFile(fdid));
		adt.loadObj();
		for (const m of adt.worldModels ?? []) {
			const name = adt.wmoNames ? adt.wmoNames[adt.wmoOffsets[m.mwidEntry]] : listfile.getByID(m.mwidEntry);
			// A WMO crossing tiles is listed by each of them: its uniqueId says it is the same one.
			if (name && !placed.some((q) => q.uid === m.uniqueId)) placed.push({ file: clientPath(name), uid: m.uniqueId, global: false, position: m.position, rotation: m.rotation, scale: m.scale });
		}
	}
	const wmos = [];
	for (const w of placed) {
		try {
			const fdid = fdidOf(w.file);
			const wmo = new WMOLoader(await core.view.casc.getFile(fdid), fdid, true);
			await wmo.load();
			const groups = [];
			for (let g = 0; g < wmo.groupCount; g++) {
				try {
					const grp = await wmo.getGroup(g);
					groups.push({ index: g, id: grp.groupID, flags: grp.flags, min: grp.boundingBox1, max: grp.boundingBox2 });
				} catch (e) {
					groups.push({ index: g, error: e.message });
				}
			}
			wmos.push({ ...w, groups });
		} catch (e) {
			wmos.push({ ...w, error: e.message });
		}
	}
	return { map, wmos };
}

/**
 * The WMOs placed on some tiles of an open-world map (Map.csv's Directory), as each tile's object file stores them (the walk grids' bridges and tunnels,
 * issue #302): `tiles` is a list of [X, Y]; a WMO crossing tiles is listed once (its uniqueId). Nothing is read of the WMOs themselves.
 */
async function mapWmos({ map, tiles }) {
	const dir = map.toLowerCase();
	const seen = new Set();
	const wmos = [];
	for (const [x, y] of tiles) {
		const fdid = listfile.getByFilename(`world/maps/${dir}/${dir}_${x}_${y}_obj0.adt`);
		if (!fdid) continue;
		let adt;
		try {
			adt = new ADTLoader(await core.view.casc.getFile(fdid));
			adt.loadObj();
		} catch (e) {
			// A tile the listfile names and the root does not hold.
			log.write('map WMOs: tile %d_%d: %s', x, y, e.message);
			continue;
		}
		for (const m of adt.worldModels ?? []) {
			if (seen.has(m.uniqueId)) continue;
			seen.add(m.uniqueId);
			const name = adt.wmoNames ? adt.wmoNames[adt.wmoOffsets[m.mwidEntry]] : listfile.getByID(m.mwidEntry);
			if (!name) continue;
			wmos.push({ file: clientPath(name), uid: m.uniqueId, position: m.position, rotation: m.rotation, scale: m.scale, flags: m.flags, doodadSet: m.doodadSet, lower: m.lowerBounds, upper: m.upperBounds });
		}
	}
	return { map, wmos };
}

/**
 * The M2 doodads placed on some tiles of an open-world map (MDDF of each tile's object file, issue #312): `tiles` is a list of [X, Y]; one placed on several
 * tiles is listed once (its uniqueId). `pattern`, a regular expression on the lower-cased path, keeps only the matching models (the placements of a whole
 * continent are some hundred thousand trees and rocks). Each is [file, uid, position, rotation, scale] as the tile stores it (scale over 1024).
 */
async function mapDoodads({ map, tiles, pattern = null }) {
	const dir = map.toLowerCase();
	const re = pattern ? new RegExp(pattern) : null;
	const seen = new Set();
	const doodads = [];
	const counts = {};
	for (const [x, y] of tiles) {
		const fdid = listfile.getByFilename(`world/maps/${dir}/${dir}_${x}_${y}_obj0.adt`);
		if (!fdid) continue;
		let adt;
		try {
			adt = new ADTLoader(await core.view.casc.getFile(fdid));
			adt.loadObj();
		} catch (e) {
			log.write('map doodads: tile %d_%d: %s', x, y, e.message);
			continue;
		}
		for (const m of adt.models ?? []) {
			if (seen.has(m.uniqueId)) continue;
			seen.add(m.uniqueId);
			const name = adt.m2Names ? adt.m2Names[adt.m2Offsets[m.mmidEntry]] : listfile.getByID(m.mmidEntry);
			if (!name) continue;
			const file = clientPath(name);
			counts[file] = (counts[file] ?? 0) + 1;
			if (re && !re.test(file.toLowerCase())) continue;
			doodads.push({ file, uid: m.uniqueId, position: m.position, rotation: m.rotation, scale: m.scale, flags: m.flags });
		}
	}
	return { map, counts, doodads };
}

/**
 * An M2's collision mesh (issue #312): the triangles the client collides with, in the model's own frame (x, y flat, z up, as the file stores it), nine floats a
 * triangle, those whose normal is within `maxDeg` of the vertical; `all` counts every triangle, `box` is the collision box.
 */
async function m2Collision({ path: file, maxDeg = 75 }) {
	const fdid = fdidOf(file);
	const m2 = new M2Loader(await core.view.casc.getFile(fdid));
	await m2.load();
	const idx = m2.collisionIndices ?? [];
	const v = m2.collisionPositions ?? [];
	const minUp = Math.cos((maxDeg * Math.PI) / 180);
	// The loader keeps a vertex as [x, z, -y] of the file's: back to the file's frame.
	const at = (i) => [v[i * 3], -v[i * 3 + 2], v[i * 3 + 1]];
	const tris = [];
	for (let t = 0; t * 3 + 2 < idx.length; t++) {
		const a = at(idx[t * 3]);
		const b = at(idx[t * 3 + 1]);
		const c = at(idx[t * 3 + 2]);
		const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
		const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
		const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
		const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
		if (!len || Math.abs(nz) / len < minUp) continue;
		tris.push(...a, ...b, ...c);
	}
	return { file, all: Math.floor(idx.length / 3), box: m2.collisionBox ?? null, tris };
}

/**
 * A WMO's triangles that could be stood on (issue #302): in the WMO's own frame (x, y flat, z up, as the file stores it), nine floats a triangle, the triangles
 * whose normal is within `maxDeg` of the vertical and that the client collides with, group by group: MOPY flag 0x08, the material 0xFF of a collision-only one, and a render face (0x20) that is not a detail (0x04), the rule of the client's own collision extraction (a bridge, a dock or a mesa has no face flagged 0x08: all 218 triangles of the Winterspring rock bridge are 0x20 or 0x60).
 */
async function wmoWalkable({ path: file, maxDeg = 75 }) {
	const fdid = fdidOf(file);
	const wmo = new WMOLoader(await core.view.casc.getFile(fdid), fdid, true);
	await wmo.load();
	const minUp = Math.cos((maxDeg * Math.PI) / 180);
	const groups = [];
	for (let g = 0; g < wmo.groupCount; g++) {
		let grp;
		try {
			grp = await wmo.getGroup(g);
		} catch (e) {
			groups.push({ index: g, error: e.message });
			continue;
		}
		const v = grp.vertices ?? [];
		const idx = grp.indices ?? [];
		const info = grp.materialInfo ?? [];
		// The loader keeps a vertex as [x, z, -y] of the file's: back to the file's frame.
		const at = (i) => [v[i * 3], -v[i * 3 + 2], v[i * 3 + 1]];
		const tris = [];
		for (let t = 0; t * 3 + 2 < idx.length; t++) {
			const i = info[t];
			if (!i || !((i.flags & 0x08) || i.materialID === 0xff || ((i.flags & 0x20) && !(i.flags & 0x04)))) continue;
			const a = at(idx[t * 3]);
			const b = at(idx[t * 3 + 1]);
			const c = at(idx[t * 3 + 2]);
			const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
			const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
			const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
			const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
			if (!len || Math.abs(nz) / len < minUp) continue;
			tris.push(...a, ...b, ...c);
		}
		groups.push({ index: g, id: grp.groupID, tris });
	}
	return { file, groups };
}


/**
 * The floor-like triangles of a WMO that `wmoWalkable` leaves out (evidence for a gap in a deck): per group the triangles whose normal is within `maxDeg` of the vertical and whose flags are none of
 * the walkable rule's (MOPY 0x08, material 0xFF, render without detail), with their flags and material, nine floats a triangle in the file's frame.
 */
async function wmoDropped({ path: file, maxDeg = 75 }) {
	const fdid = fdidOf(file);
	const wmo = new WMOLoader(await core.view.casc.getFile(fdid), fdid, true);
	await wmo.load();
	const minUp = Math.cos((maxDeg * Math.PI) / 180);
	const groups = [];
	for (let g = 0; g < wmo.groupCount; g++) {
		let grp;
		try {
			grp = await wmo.getGroup(g);
		} catch (e) {
			groups.push({ index: g, error: e.message });
			continue;
		}
		const v = grp.vertices ?? [];
		const idx = grp.indices ?? [];
		const info = grp.materialInfo ?? [];
		const at = (i) => [v[i * 3], -v[i * 3 + 2], v[i * 3 + 1]];
		const tris = [];
		const flags = [];
		for (let t = 0; t * 3 + 2 < idx.length; t++) {
			const i = info[t];
			if (i && ((i.flags & 0x08) || i.materialID === 0xff || ((i.flags & 0x20) && !(i.flags & 0x04)))) continue;
			const a = at(idx[t * 3]);
			const b = at(idx[t * 3 + 1]);
			const c = at(idx[t * 3 + 2]);
			const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
			const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
			const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
			const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
			if (!len || Math.abs(nz) / len < minUp) continue;
			tris.push(...a, ...b, ...c);
			flags.push(i ? i.flags : -1, i ? i.materialID : -1);
		}
		groups.push({ index: g, id: grp.groupID, tris, flags });
	}
	return { file, groups };
}

/**
 * Retail's map placement rows for the given instance map ids, read from Blizzard's CDN (wow.export's remote mode):
 * UiMapAssignment, UiMap, UiMapXMapArt, UiMapArtTile and UiMapGroupMember, only those maps' rows, and the Encounter Journal's JournalInstance and JournalEncounter of those instances. Opening the remote
 * build replaces the open install and its listfile: the instance is spent after it (every later call refused), and the
 * caller quits it.
 */
let spent = null;
async function retailMaps({ maps, region = 'eu' }) {
	const CASCRemote = wx('casc/casc-source-remote');
	const WDCReader = wx('db/WDCReader');
	spent = 'retail was opened from the CDN: quit and restart wow.export';
	const c = new CASCRemote(region);
	await c.init();
	const idx = c.builds.findIndex((b) => b && b.Product === 'wow');
	if (idx < 0) throw new Error('no retail build on the CDN');
	await c.load(idx);
	const rows = async (t) => {
		const r = new WDCReader(`DBFilesClient/${t}.db2`);
		await r.parse();
		return [...r.getAllRows()].map(([id, row]) => ({ ID: id, ...row }));
	};
	const plain = (o) => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'bigint' ? Number(v) : v)));
	const assign = (await rows('UiMapAssignment')).filter((r) => maps.includes(r.MapID));
	const ids = new Set(assign.map((r) => r.UiMapID));
	const xArt = (await rows('UiMapXMapArt')).filter((r) => ids.has(r.UiMapID));
	const arts = new Set(xArt.map((r) => r.UiMapArtID));
	// The Encounter Journal: where each boss's entry sits on its instance's floor (Map: 0..1 on UiMapID).
	const instances = (await rows('JournalInstance')).filter((r) => maps.includes(r.MapID));
	const jIds = new Set(instances.map((r) => r.ID));
	return plain({
		JournalInstance: instances,
		JournalEncounter: (await rows('JournalEncounter')).filter((r) => jIds.has(r.JournalInstanceID)),
		build: c.build?.VersionsName ?? c.build?.Version ?? null,
		UiMapAssignment: assign,
		UiMap: (await rows('UiMap')).filter((r) => ids.has(r.ID)),
		UiMapXMapArt: xArt,
		UiMapArtTile: (await rows('UiMapArtTile')).filter((r) => arts.has(r.UiMapArtID)),
		UiMapGroupMember: (await rows('UiMapGroupMember')).filter((r) => ids.has(r.UiMapID)),
	});
}

/**
 * The text of the client's tables in several languages, from Blizzard's CDN: for each locale (`frFR`…) and table, every
 * row's `_lang` columns by id. One build for all the locales, so an id means the same row in each. Spends the instance.
 */
async function localeTables({ product, locales, tables, region = 'eu' }) {
	const CASCRemote = wx('casc/casc-source-remote');
	const WDCReader = wx('db/WDCReader');
	const { flags } = wx('casc/locale-flags');
	for (const l of locales) if (!flags[l]) throw new Error(`unknown locale ${l}`);
	spent = `${product} was opened from the CDN: quit and restart wow.export`;
	const c = new CASCRemote(region);
	await c.init();
	const idx = c.builds.findIndex((b) => b && b.Product === product);
	if (idx < 0) throw new Error(`no ${product} build on the CDN`);
	await c.load(idx);
	const out = {};
	for (const l of locales) {
		c.locale = flags[l];
		out[l] = {};
		for (const t of tables) {
			const r = new WDCReader(`DBFilesClient/${t}.db2`);
			await r.parse();
			out[l][t] = [...r.getAllRows()].map(([id, row]) => ({ ID: Number(id), ...Object.fromEntries(Object.entries(row).filter(([k]) => k.endsWith('_lang'))) }));
		}
	}
	return { build: c.build.VersionsName, tables: out };
}

const ROUTES = {
	'/locale-tables': localeTables,
	'/wmo-groups': wmoGroups,
	'/map-wmos': mapWmos,
	'/wmo-walkable': wmoWalkable,
	'/wmo-dropped': wmoDropped,
	'/map-doodads': mapDoodads,
	'/m2-collision': m2Collision,
	'/retail-maps': retailMaps,
	'/raw': rawFile,
	'/texture': exportTexture,
	'/instance': inspectInstance,
	'/character': exportCharacter,
	'/creature': exportCreature,
	'/npc': exportNpc,
	'/item': exportItem,
	'/wmo': exportWmo,
	'/m2': exportM2,
	'/sequences': sequences,
	'/attachments': attachments,
};

http
	.createServer((req, res) => {
		const send = (code, body) => {
			res.writeHead(code, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify(body));
		};
		if (req.method === 'GET' && req.url === '/status') return send(200, { ready, busy, version: VERSION, error });
		let body = '';
		req.on('data', (c) => (body += c));
		req.on('end', async () => {
			try {
				if (req.url === '/quit') {
					send(200, {});
					setTimeout(() => globalThis.nw.App.quit(), 100);
					return;
				}
				const route = ROUTES[req.url];
				if (req.method !== 'POST' || !route) return send(404, { error: `no route ${req.method} ${req.url}` });
				if (!ready) return send(503, { error: error || 'wow.export is not ready' });
				if (spent) return send(409, { error: spent });
				send(200, await enqueue(() => route(JSON.parse(body))));
			} catch (e) {
				write.call(log, 'bake control: %s failed: %s', req.url, e.stack || e.message);
				send(500, { error: e.message });
			}
		});
	})
	.listen(PORT, '127.0.0.1');

boot().catch((e) => {
	error = e.message;
	write.call(log, 'bake control: boot failed: %s', e.stack || e.message);
});
