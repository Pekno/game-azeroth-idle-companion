import { DoubleSide, MeshBasicMaterial, MeshLambertMaterial, PropertyBinding } from 'three';
import type { AnimationClip, Material, Mesh, Object3D, SkinnedMesh, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/*
 * The browser half of the bake (page.ts, in headless Chromium): loading a wow.export glTF, hanging its
 * items on their bones and restyling its materials. Imports three.js only.
 */

/** A held item's node (`Main-hand_*` / `Off-hand_*`): hidden with `weapons` off. */
export const isHeld = (name: string) => /^(Main|Off)-hand_/.test(name);

/** Each item by its node prefix (`Head_Item7997`; its nodes are `<prefix>_<n>`): the bone it hangs at and its turn (models.ts's `HeldItem`). */
export type Items = Record<string, { bone: number; hand?: 'L' | 'R'; turn: number }>;

export async function load(url: string, weapons: boolean) {
  const json = await (await fetch(url)).json();
  // Cut the hidden items out of the file before parsing, so their (often missing) textures are never asked for.
  if (!weapons) for (const n of json.nodes) if (isHeld(n.name ?? '')) delete n.mesh;
  const base = url.slice(0, url.lastIndexOf('/') + 1);
  return new Promise<{ scene: Object3D; animations: AnimationClip[] }>((ok, ko) => {
    new GLTFLoader().parse(JSON.stringify(json), base, (g) => ok(g), ko);
  });
}

/**
 * Hangs each item where WoW does (and wow.export's viewer, `getAttachmentTransform`): the item, in its own model space
 * (its origin the grip), sits at its attachment bone's pivot and turns with that bone, with no rotation of its own but
 * the item's `turn`. wow.export leaves the nodes unlinked at the feet and says the bone in attachments.json.
 */
export function attach(root: Object3D, items: Items, weapons: boolean): void {
  root.updateMatrixWorld(true);
  for (const [name, { bone, turn }] of Object.entries(items)) {
    if (!weapons && isHeld(name)) continue;
    // three.js renames the glTF's nodes as its animation bindings need (`Shoulder (L)_…` → `Shoulder_(L)_…`).
    const prefix = PropertyBinding.sanitizeNodeName(name);
    const nodes: Object3D[] = [];
    root.traverse((o) => {
      if (o.name.startsWith(`${prefix}_`) && /^\d+$/.test(o.name.slice(prefix.length + 1))) nodes.push(o);
    });
    if (!nodes.length) throw new Error(`no node for ${prefix}`);
    const target = root.getObjectByName(`bone_${bone}`);
    if (!target) throw new Error(`${prefix}: no bone_${bone}`);
    for (const item of nodes) {
      target.attach(item);
      item.position.set(0, 0, 0);
      item.rotateY((turn * Math.PI) / 180);
    }
  }
}

/**
 * `opaque` ignores the textures' alpha (a WMO's: its diffuse alpha is a specular or emissive mask, not a coverage, and
 * the glTF carries no blend mode, so keeping it would cut the walls away). wow.export's WMO glTF has no vertex colours
 * (its writer leaves the MOCV out), so there is none to keep.
 */
export function restyle(root: Object3D, light: 'flat' | 'lit', opaque = false): void {
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const old = m.material as MeshBasicMaterial;
    const map: Texture | null = old.map;
    const opts = { map, side: DoubleSide, alphaTest: opaque ? 0 : 0.5, transparent: false };
    m.material = light === 'flat' ? new MeshBasicMaterial(opts) : new MeshLambertMaterial(opts);
    (old as Material).dispose();
    (m as SkinnedMesh).frustumCulled = false;
  });
}
