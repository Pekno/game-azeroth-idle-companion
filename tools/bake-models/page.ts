import {
  AdditiveBlending, Box3, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor, AmbientLight, CanvasTexture, AnimationMixer, Color, MultiplyBlending, DoubleSide, DirectionalLight, Matrix4, OrthographicCamera, PerspectiveCamera, Plane, RGBAFormat, Scene, SRGBColorSpace, UnsignedByteType,
  Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import type { AnimationClip, Material, Mesh, MeshBasicMaterial, Object3D, SkinnedMesh } from 'three';
import { attach, isHeld, load, restyle, type Items } from './three-model.ts';

/*
 * The browser half of `npm run bake:models` (tools/bake-models/index.ts): loads a glTF, poses it at the frames it is
 * asked for and hands back each as raw RGBA, `size · ss` pixels square. Local only, never part of the game.
 */

export interface BakeJob {
  /** URL of the .gltf as the dev server serves it. */
  url: string;
  /** Each frame's clip and time; `lift` raises the model (world units): a flyer's flight, which hangs below its origin. */
  frames: Array<{ clip: string; t: number; lift?: number; pick?: boolean; away?: boolean }>;
  /** Degrees around the vertical axis; 0 is the pure side view, the model facing right. */
  yaw: number;
  /** Degrees the camera sits above the horizon. */
  pitch: number;
  light: 'flat' | 'lit';
  /** Pixels per world unit at the frame's own size (the render is `ss` times bigger). */
  scale: number;
  weapons: boolean;
  /** Each item by its node prefix (`Head_Item7997`; its nodes are `<prefix>_<n>`): the bone it hangs at and its turn (models.ts's `HeldItem`). */
  items: Items;
  size: number;
  /** Where the origin (the feet's middle) lands in the frame, in pixels. */
  ax: number;
  ay: number;
  /** Supersampling: the render is `size · ss` square. */
  ss: number;
  /** Hands back each frame's opaque bounds `[x0, y0, x1, y1]` (render pixels, -1s when empty) instead of its pixels. */
  measure?: boolean;
  /** The model's own scale in the scene (a mount's CreatureModelScale under its rider; 1 when the camera's scale holds it). */
  modelScale?: number;
  /** A character riding the model (a mount or a flyer). */
  rider?: RiderJob;
  /** The weapons a plain creature holds, each its own glTF (a hero's or an NPC's are items of its export). */
  held?: HeldJob[];
  /**
   * The mining pick: the glTF and the model's attachment it hangs at (the right hand). It shows in the frames marked
   * `pick` only, and those frames put the model's own held items (`Main-hand_*`, `Off-hand_*`) away.
   */
  pick?: { url: string; point: RiderJob['seat'] };
}

/**
 * A weapon a plain creature holds, hung as the client hangs one: the item's model (its origin the grip) at the creature's
 * attachment point, turning with its bone.
 */
export interface HeldJob {
  url: string;
  /** The creature's attachment (1 the right hand, 2 the left, 0 a shield's): its bone and its position in the model's space (WoW axes). */
  point: RiderJob['seat'];
  hand: 'L' | 'R';
}

/**
 * A rider, posed as the client poses one: its root at the mount's seat (the mount's attachment 0, through its bone),
 * playing its `clip` (`Mount`, which sits the body on its root) while the mount plays the frame's. Its held items are
 * left out: WoW sheathes them on a mount.
 */
export interface RiderJob {
  url: string;
  /** The rider glTF's clip, by its full name. */
  clip: string;
  items: BakeJob['items'];
  /** The mount's attachment 0: its bone and its position in the mount's model space (WoW axes: x forward, y left, z up). */
  seat: { bone: number; position: [number, number, number] };
  /** The rider's own scale (its race's in the client: the tauren's ×1.35). */
  scale?: number;
}

type Loaded = { scene: Object3D; animations: AnimationClip[] };

/**
 * Each bone's frame in the model's space at rest (the glTF's nodes, its bind pose), taken before anything plays: what a
 * model with no skinned mesh (the invisible stalker, a skeleton that only holds a weapon) is posed from.
 */
function restFrames(root: Object3D): Map<string, Matrix4> {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const out = new Map<string, Matrix4>();
  root.traverse((o) => {
    if (o.name.startsWith('bone_')) out.set(o.name, inv.clone().multiply(o.matrixWorld));
  });
  return out;
}

/**
 * An attachment point's frame in the world this frame: its model-space point through its bone's skinning, as the client
 * does (the bone's turn since the bind pose, at the point); for a model with no skinned mesh, through the bone's move
 * since its `rest` frame.
 */
function pointFrame(root: Object3D, point: RiderJob['seat'], what: string, rest?: Map<string, Matrix4>): Matrix4 {
  // wow.export's glTF axes from WoW's: (x, z, -y).
  const at = new Matrix4().makeTranslation(point.position[0], point.position[2], -point.position[1]);
  const name = `bone_${point.bone}`;
  let found: Matrix4 | undefined;
  root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (found || !m.isSkinnedMesh) return;
    const i = m.skeleton.bones.findIndex((b) => b.name === name);
    if (i < 0) return;
    const skin = new Matrix4().multiplyMatrices(m.skeleton.bones[i].matrixWorld, m.skeleton.boneInverses[i]);
    found = new Matrix4().multiplyMatrices(m.matrixWorld, m.bindMatrixInverse).multiply(skin).multiply(m.bindMatrix).multiply(at);
  });
  const bone = !found && rest?.has(name) ? root.getObjectByName(name) : undefined;
  if (bone) found = bone.matrixWorld.clone().multiply(rest!.get(name)!.clone().invert()).multiply(at);
  if (!found) throw new Error(`the model has no skinned bone_${point.bone} for ${what}`);
  return found;
}

/** Where the seat is in the world this frame. */
const seatOf = (root: Object3D, seat: RiderJob['seat']): Vector3 => new Vector3().setFromMatrixPosition(pointFrame(root, seat, 'its seat'));

const renderer = new WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true });
renderer.outputColorSpace = SRGBColorSpace;
renderer.setClearColor(new Color(0, 0, 0), 0);

/**
 * Mirrored, the camera looks at the model's left side (the model facing left on screen) and the frames are flipped
 * back to face right: so an item held in the left hand alone (a bow) is in front of the body, as on the drawn sheets.
 */
function camera(j: BakeJob, mirror: boolean): OrthographicCamera {
  const { scale, size, ay } = j;
  const ax = mirror ? size - j.ax : j.ax;
  const cam = new OrthographicCamera(-ax / scale, (size - ax) / scale, ay / scale, -(size - ay) / scale, 0.1, 100);
  const yaw = (j.yaw * Math.PI) / 180;
  const pitch = (j.pitch * Math.PI) / 180;
  const d = 20;
  const z = Math.cos(yaw) * Math.cos(pitch) * d;
  cam.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, mirror ? -z : z);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  return cam;
}

async function bake(j: BakeJob): Promise<Array<string | number[]>> {
  const side = j.size * j.ss;
  renderer.setSize(side, side, false);
  const target = new WebGLRenderTarget(side, side, { format: RGBAFormat, type: UnsignedByteType, samples: 0 });
  target.texture.colorSpace = SRGBColorSpace;

  const gltf = await load(j.url, j.weapons);
  const scene = new Scene();
  scene.add(gltf.scene);
  gltf.scene.scale.setScalar(j.modelScale ?? 1);
  attach(gltf.scene, j.items, j.weapons);
  restyle(gltf.scene, j.light);
  let rider: (Loaded & { mixer: AnimationMixer; clip: AnimationClip }) | undefined;
  if (j.rider) {
    const r: Loaded = await load(j.rider.url, false);
    const clip = r.animations.find((a) => a.name === j.rider!.clip);
    if (!clip) throw new Error(`the rider has no clip ${j.rider.clip}`);
    scene.add(r.scene);
    r.scene.scale.setScalar(j.rider.scale ?? 1);
    attach(r.scene, j.rider.items, false);
    restyle(r.scene, j.light);
    rider = { ...r, mixer: new AnimationMixer(r.scene), clip };
  }
  const held: Array<{ scene: Object3D; point: HeldJob['point'] }> = [];
  const rest = j.held?.length ? restFrames(gltf.scene) : undefined;
  for (const h of j.held ?? []) {
    const w = await load(h.url, true);
    restyle(w.scene, j.light);
    // Placed by hand each frame, at the attachment's frame.
    w.scene.matrixAutoUpdate = false;
    scene.add(w.scene);
    held.push({ scene: w.scene, point: h.point });
  }
  if (j.light === 'lit') {
    scene.add(new AmbientLight(0xffffff, 0.7));
    const sun = new DirectionalLight(0xffffff, 0.9);
    sun.position.set(-3, 5, 4);
    scene.add(sun);
  }
  let pick: Object3D | undefined;
  if (j.pick) {
    const w = await load(j.pick.url, true);
    restyle(w.scene, j.light);
    w.scene.matrixAutoUpdate = false;
    w.scene.visible = false;
    scene.add(w.scene);
    pick = w.scene;
  }
  // What the pick's frames put away.
  const weaponNodes: Object3D[] = [];
  gltf.scene.traverse((o) => {
    if (isHeld(o.name)) weaponNodes.push(o);
  });
  // The pick is in the right hand: it doesn't decide which side the camera looks from (a bow in the left alone does).
  const hands = [...Object.values(j.items).map((i) => i.hand), ...(j.held ?? []).map((h) => h.hand)];
  const mirror = !j.rider && hands.includes('L') && !hands.includes('R');
  const cam = camera(j, mirror);
  const mixer = new AnimationMixer(gltf.scene);
  const out: Array<string | number[]> = [];
  const raw = new Uint8Array(side * side * 4);
  for (const f of j.frames) {
    const clip = gltf.animations.find((a) => a.name === f.clip);
    if (!clip) throw new Error(`no clip ${f.clip}`);
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    mixer.setTime(Math.min(f.t * clip.duration, clip.duration - 1e-4));
    gltf.scene.position.y = f.lift ?? 0;
    scene.updateMatrixWorld(true);
    if (held.length) {
      // Each weapon in the hand as the creature moves.
      for (const h of held) h.scene.matrix.copy(pointFrame(gltf.scene, h.point, 'a held item', rest));
      scene.updateMatrixWorld(true);
    }
    if (pick && j.pick) {
      // The pick in the hand for the mining frames, the weapons put away; the other frames as before.
      pick.visible = !!f.pick;
      for (const o of weaponNodes) o.visible = !f.pick && !f.away;
      if (f.pick) pick.matrix.copy(pointFrame(gltf.scene, j.pick.point, 'the pick'));
      scene.updateMatrixWorld(true);
    } else if (j.frames.some((q) => q.away)) {
      // The frames marked `away` (the swim) put the model's own held items away.
      for (const o of weaponNodes) o.visible = !f.away;
      scene.updateMatrixWorld(true);
    }
    if (rider && j.rider) {
      // The rider sits on the seat as the mount moves under it, its own pose held.
      rider.mixer.stopAllAction();
      rider.mixer.clipAction(rider.clip).play();
      rider.mixer.setTime(0);
      rider.scene.position.copy(seatOf(gltf.scene, j.rider.seat));
      scene.updateMatrixWorld(true);
    }
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(target, 0, 0, side, side, raw);
    // Top row first.
    const flipped = new Uint8Array(raw.length);
    for (let y = 0; y < side; y++) flipped.set(raw.subarray((side - 1 - y) * side * 4, (side - y) * side * 4), y * side * 4);
    // Mirrored: each row right to left, so the model faces right again.
    if (mirror) {
      for (let y = 0; y < side; y++) {
        for (let x = 0; x < side / 2; x++) {
          const a = (y * side + x) * 4;
          const b = (y * side + side - 1 - x) * 4;
          for (let k = 0; k < 4; k++) [flipped[a + k], flipped[b + k]] = [flipped[b + k], flipped[a + k]];
        }
      }
    }
    if (j.measure) {
      let [x0, y0, x1, y1] = [side, side, -1, -1];
      for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
          if (flipped[(y * side + x) * 4 + 3]) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
        }
      }
      out.push(x1 < 0 ? [-1, -1, -1, -1] : [x0, y0, x1, y1]);
      continue;
    }
    let bin = '';
    for (let i = 0; i < flipped.length; i += 0x8000) bin += String.fromCharCode(...flipped.subarray(i, i + 0x8000));
    out.push(btoa(bin));
  }
  renderer.setRenderTarget(null);
  target.dispose();
  return out;
}

/**
 * A still of a building or a prop (the Town's pieces, tools/bake-models/town.ts): the root glTF with its doodads placed
 * where the WMO says, seen from (yaw, pitch) through an orthographic camera fitted to what is in the scene: the frustum is
 * the scene's extent in camera space, at `scale` px per unit, and near/far come from the
 * bounding sphere, so no model is clipped. The lowest point lands on the bottom row. Rendered `ss` times bigger.
 */
export interface StillJob {
  url: string;
  /** Each doodad's glTF, placed in the root's space (Y up; `rotation` is a quaternion [x, y, z, w]). */
  doodads: Array<{ url: string; position: [number, number, number]; rotation: [number, number, number, number]; scale: number }>;
  /** The root's textures' alpha ignored (a WMO's). */
  opaque: boolean;
  /** Everything under this height (the root's space, Y up) is cut away: a WMO's cellar and foundations below the ground. */
  cut?: number;
  /** Everything over this height (the root's space, Y up) is cut away: the shaft's tall post over a landing. */
  top?: number;
  /** Only the half nearer the camera is drawn (cut across the view through the middle of the model's extent, or through the root's point [x, z]), in the whole model's frame: the same picture's size and place as without it. */
  near?: boolean | [number, number];
  /** The share (0-1) of the scene's height cut away from the bottom, for a model that stands sunk in the terrain (a cliff rock): what is under it is left out, and `fit` fits what remains. */
  cutFrac?: number;
  /** Meshes whose material's name contains one of these are left out of the root. */
  hide?: string[];
  /** Materials of an `opaque` root whose name contains one of these keep their textures' alpha as a cut-out (a zeppelin's net). */
  keyed?: string[];
  yaw: number;
  pitch: number;
  /** Game pixels per world unit (the heroes' bake scale, times the piece's own). */
  scale: number;
  /** The picture's height in game pixels, when the scale is to come from the model's vertical extent (the flora's): `scale` is then ignored. */
  fit?: number;
  ss: number;
}
export interface StillShot {
  /** The picture's size in game pixels. */
  w: number;
  h: number;
  /** The x of the root's origin in the picture, in game pixels. */
  ax: number;
  /** The render, w·ss by h·ss, RGBA, top row first, base64. */
  rgba: string;
}

async function bakeStill(j: StillJob): Promise<StillShot> {
  const scene = new Scene();
  const root = await load(j.url, false);
  if (j.hide?.length) {
    const gone: Mesh[] = [];
    root.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh && j.hide!.some((h) => (m.material as Material).name.includes(h))) gone.push(m);
    });
    for (const m of gone) m.removeFromParent();
  }
  const keyed: Mesh[] = [];
  root.scene.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && j.keyed?.some((k) => (m.material as Material).name.includes(k))) keyed.push(m);
  });
  restyle(root.scene, 'lit', j.opaque);
  for (const m of keyed) (m.material as Material).alphaTest = 0.5;
  scene.add(root.scene);
  for (const d of j.doodads) {
    const g = await load(d.url, false);
    restyle(g.scene, 'lit');
    g.scene.position.fromArray(d.position);
    g.scene.quaternion.fromArray(d.rotation);
    g.scene.scale.setScalar(d.scale);
    scene.add(g.scene);
  }
  scene.updateMatrixWorld(true);
  let floor = j.cut;
  if (j.cutFrac) {
    let [lo, hi] = [Infinity, -Infinity];
    const v = new Vector3();
    scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const a = m.geometry.getAttribute('position');
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld);
        [lo, hi] = [Math.min(lo, v.y), Math.max(hi, v.y)];
      }
    });
    floor = lo + (hi - lo) * j.cutFrac;
  }
  const ceil = j.top;
  if (floor !== undefined || ceil !== undefined) {
    const planes: Plane[] = [];
    if (floor !== undefined) planes.push(new Plane(new Vector3(0, 1, 0), -floor));
    if (ceil !== undefined) planes.push(new Plane(new Vector3(0, -1, 0), ceil));
    renderer.localClippingEnabled = true;
    scene.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) (m.material as Material).clippingPlanes = planes;
    });
  }

  const yaw = (j.yaw * Math.PI) / 180;
  const pitch = (j.pitch * Math.PI) / 180;
  const dir = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  // The sphere around everything, to place the camera and its near/far planes.
  const lo = new Vector3(Infinity, Infinity, Infinity);
  const hi = new Vector3(-Infinity, -Infinity, -Infinity);
  const p = new Vector3();
  // Under a ceiling, what is over it is taken down to it and in to the footprint of what is under it: a tall post's top stands at the ceiling, its far arm is no part of the picture.
  const under = new Box3();
  if (ceil !== undefined) {
    scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const a = m.geometry.getAttribute('position');
      for (let i = 0; i < a.count; i++) {
        p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld);
        if (p.y <= ceil) under.expandByPoint(p);
      }
    });
  }
  const each = (f: (v: Vector3) => void) =>
    scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const a = m.geometry.getAttribute('position');
      for (let i = 0; i < a.count; i++) {
        p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld);
        // What is cut away is left out of the extent (a vertex under the cut is taken up to it).
        if (floor !== undefined) p.y = Math.max(p.y, floor);
        if (ceil !== undefined && p.y > ceil) p.set(Math.min(Math.max(p.x, under.min.x), under.max.x), ceil, Math.min(Math.max(p.z, under.min.z), under.max.z));
        f(p);
      }
    });
  each((v) => {
    lo.min(v);
    hi.max(v);
  });
  if (lo.x === Infinity) throw new Error('the model has no mesh');
  const centre = lo.clone().add(hi).multiplyScalar(0.5);
  const radius = hi.clone().sub(lo).length() / 2;
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  cam.position.copy(centre).addScaledVector(dir, radius * 2);
  cam.near = radius * 0.5;
  cam.far = radius * 3.5;
  cam.lookAt(centre);
  cam.updateMatrixWorld(true);
  // The near half: what is beyond the middle, seen from the camera's side, is cut away (the frustum stays the whole model's).
  if (j.near) {
    const across = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    // A point the cut goes through, in the root's space ([x, z]: a lift landing's ramp line), or the middle.
    const at = Array.isArray(j.near) ? new Vector3(j.near[0], 0, j.near[1]) : centre;
    const half = new Plane(across, -across.dot(at));
    renderer.localClippingEnabled = true;
    scene.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) (m.material as Material).clippingPlanes = [...((m.material as Material).clippingPlanes ?? []), half];
    });
  }

  // The extent in camera space.
  const inv = cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  each((v) => {
    v.applyMatrix4(inv);
    [x0, y0, x1, y1] = [Math.min(x0, v.x), Math.min(y0, v.y), Math.max(x1, v.x), Math.max(y1, v.y)];
  });
  const px = j.fit ? j.fit / Math.max(y1 - y0, 1e-6) : j.scale;
  const w = Math.max(1, Math.round((x1 - x0) * px));
  const h = Math.max(1, Math.round((y1 - y0) * px));
  // The frustum is the extent, widened a hair to the whole pixels the picture has.
  cam.left = x0 - (w / px - (x1 - x0)) / 2;
  cam.right = cam.left + w / px;
  cam.bottom = y0 - (h / px - (y1 - y0)) / 2;
  cam.top = cam.bottom + h / px;
  cam.updateProjectionMatrix();

  scene.add(new AmbientLight(0xffffff, 0.7));
  const sun = new DirectionalLight(0xffffff, 0.9);
  // The same light as the sheets' (page.ts bake), fixed to the camera so a turned model keeps its lit side toward it.
  sun.position.copy(centre).add(new Vector3(-3, 5, 4).applyQuaternion(cam.quaternion));
  sun.target.position.copy(centre);
  scene.add(sun, sun.target);

  const side = [w * j.ss, h * j.ss] as const;
  renderer.setSize(side[0], side[1], false);
  const target = new WebGLRenderTarget(side[0], side[1], { format: RGBAFormat, type: UnsignedByteType, samples: 0 });
  target.texture.colorSpace = SRGBColorSpace;
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, cam);
  const raw = new Uint8Array(side[0] * side[1] * 4);
  renderer.readRenderTargetPixels(target, 0, 0, side[0], side[1], raw);
  renderer.setRenderTarget(null);
  target.dispose();
  const flipped = new Uint8Array(raw.length);
  for (let y = 0; y < side[1]; y++) flipped.set(raw.subarray((side[1] - 1 - y) * side[0] * 4, (side[1] - y) * side[0] * 4), y * side[0] * 4);
  let bin = '';
  for (let i = 0; i < flipped.length; i += 0x8000) bin += String.fromCharCode(...flipped.subarray(i, i + 0x8000));
  // The root's origin in camera space, as a share of the frustum's width.
  const origin = new Vector3(0, 0, 0).applyMatrix4(inv);
  const ax = ((origin.x - cam.left) / (cam.right - cam.left)) * w;
  return { w, h, ax, rgba: btoa(bin) };
}

/**
 * A glue scene (tools/bake-models/glues.ts): the client's M2 backdrop seen through a perspective camera set by hand (the glTF drops
 * the M2's own), `w` by `h` game pixels rendered `ss` times bigger, at the rest pose or at `time` (0-1) of the clip named by prefix.
 */
export interface GlueJob {
  url: string;
  camera: { position: [number, number, number]; target: [number, number, number]; fov: number };
  w: number;
  h: number;
  ss: number;
  clip?: string;
  time?: number;
  hide?: string[];
  /** Backdrop meshes, in drawing order: see GlueScene.back. */
  back?: string[];
  /** The colour behind the model (`#rrggbb`, or `#top,#bottom` for a sky over a ground, switching around the middle); transparent when left out. */
  background?: string;
  /** How the client draws each material (by its name, the texture's): blending mode (0 opaque, 1 alpha key, 2 alpha, 3 and 4 add, 5 and 6 multiply), flags (0x4 two-sided, 0x8 no depth test, 0x10 no depth write) and its order in the model's batches. */
  blends: Record<string, { blend: number; flags: number; order: number }>;
}

async function bakeGlue(j: GlueJob): Promise<{ w: number; h: number; rgba: string }> {
  const scene = new Scene();
  const root = await load(j.url, false);
  if (j.hide?.length) {
    const gone: Mesh[] = [];
    root.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh && j.hide!.some((h) => (m.material as Material).name.includes(h) || m.name.includes(h))) gone.push(m);
    });
    for (const m of gone) m.removeFromParent();
  }
  root.scene.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh) m.userData.material = (m.material as Material).name;
  });
  restyle(root.scene, 'flat');
  root.scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const b = j.blends[m.userData.material as string];
    if (!b) return;
    const mat = m.material as MeshBasicMaterial;
    mat.side = DoubleSide;
    mat.alphaTest = b.blend === 1 ? 0.5 : 0;
    mat.transparent = b.blend >= 2;
    mat.blending = b.blend === 3 || b.blend === 4 ? AdditiveBlending : b.blend >= 5 ? MultiplyBlending : mat.blending;
    mat.depthTest = !(b.flags & 0x8);
    mat.depthWrite = b.blend < 2 && !(b.flags & 0x10);
    m.renderOrder = b.order;
    const back = j.back?.findIndex((h) => (m.userData.material as string).includes(h)) ?? -1;
    if (back >= 0) {
      // A backdrop (the sky dome and its clouds): drawn first in the order given, over nothing, under everything. Its blending stays on
      // although it sits in three's opaque list (CustomBlending), which is drawn before the transparent one.
      m.renderOrder = back - j.back!.length;
      mat.depthTest = false;
      mat.depthWrite = false;
      if (b.blend >= 2) {
        mat.transparent = false;
        mat.blending = CustomBlending;
        mat.blendSrc = SrcAlphaFactor;
        mat.blendDst = b.blend >= 3 && b.blend <= 4 ? OneFactor : OneMinusSrcAlphaFactor;
      }
    }
  });
  scene.add(root.scene);
  if (j.clip) {
    const clip = root.animations.find((a) => a.name.startsWith(j.clip!));
    if (!clip) throw new Error(`no clip ${j.clip}`);
    const mixer = new AnimationMixer(root.scene);
    mixer.clipAction(clip).play();
    mixer.setTime(Math.min((j.time ?? 0) * clip.duration, clip.duration - 1e-4));
  }
  const cam = new PerspectiveCamera(j.camera.fov, j.w / j.h, 0.1, 20000);
  cam.position.fromArray(j.camera.position);
  cam.lookAt(new Vector3().fromArray(j.camera.target));
  scene.updateMatrixWorld(true);
  const side = [j.w * j.ss, j.h * j.ss] as const;
  renderer.setSize(side[0], side[1], false);
  const [top, bottom] = (j.background ?? '').split(',');
  if (bottom) {
    // A vertical gradient: a sky above, the ground's colour below.
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, top);
    grad.addColorStop(0.5, top);
    grad.addColorStop(0.58, bottom);
    grad.addColorStop(1, bottom);
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 256);
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    scene.background = tex;
  }
  renderer.setClearColor(new Color(top || '#000000'), top ? 1 : 0);
  const target = new WebGLRenderTarget(side[0], side[1], { format: RGBAFormat, type: UnsignedByteType, samples: 0 });
  target.texture.colorSpace = SRGBColorSpace;
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, cam);
  const raw = new Uint8Array(side[0] * side[1] * 4);
  renderer.readRenderTargetPixels(target, 0, 0, side[0], side[1], raw);
  renderer.setRenderTarget(null);
  renderer.setClearColor(new Color(0, 0, 0), 0);
  target.dispose();
  const flipped = new Uint8Array(raw.length);
  for (let y = 0; y < side[1]; y++) flipped.set(raw.subarray((side[1] - 1 - y) * side[0] * 4, (side[1] - y) * side[0] * 4), y * side[0] * 4);
  let bin = '';
  for (let i = 0; i < flipped.length; i += 0x8000) bin += String.fromCharCode(...flipped.subarray(i, i + 0x8000));
  return { w: j.w, h: j.h, rgba: btoa(bin) };
}

(window as unknown as { bake: typeof bake; bakeStill: typeof bakeStill }).bake = bake;
(window as unknown as { bakeGlue: typeof bakeGlue }).bakeGlue = bakeGlue;
(window as unknown as { bakeStill: typeof bakeStill }).bakeStill = bakeStill;
