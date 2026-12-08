/**
 * HUB SEAM (placeholder). The hub agent owns src/hub/ from here on and replaces this file.
 *
 * Contract the rest of the app relies on:
 *   startHub(app: App): void   - make the campus the active AppScene. Called at boot and whenever
 *                                a minigame resolves (playMinigame -> 'campus' | 'later').
 *
 * This placeholder shows one building with the check-in door, the player (floating stick to walk,
 * cyan ring + arrow) and the door marker. Standing in the ring for DOOR_HOLD seconds enters.
 * Doors of minigames that are not built yet show an "Opening soon" card.
 */
import * as THREE from 'three';
import type { App, AppScene } from '../view/app';
import { GestureSource } from '../view/kit/input';
import { drawStick, playMinigame } from '../view/minigame-host';
import { isBuilt, loadMinigame, METAS } from '../minigames/registry';
import { events } from '../sim/events';
import type { MinigameId } from '../sim/ids';
import { loadSave } from '../view/store';
import { PAL, hex } from '../view/render/palette';
import { building, doorMarker, gumTree, groundPlane, groundStrip, youRing, bench, TEX, blobShadow } from '../view/render/props';
import { makeCharacter } from '../view/render/characters';
import { drawTags, doorTag, type TagItem } from '../view/render/tags';
import { tex } from '../view/render/materials';
import { drawText } from '../view/render/font';
import { INK } from '../view/render/palette';

export const DOOR_HOLD = 0.6;
const SPEED = 5.5; // m/s at full stick

interface Door {
  id: MinigameId;
  x: number;
  z: number;
  marker: ReturnType<typeof doorMarker>;
  hold: number;
  tag: TagItem;
}

export function startHub(app: App): void {
  const save = loadSave();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(hex(PAL.sky));
  scene.fog = new THREE.Fog(hex(PAL.sky), 42, 95);
  scene.add(new THREE.AmbientLight(0xffffff, 0.68 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.34 * Math.PI);
  sun.position.set(-6, 12, 8);
  scene.add(sun);

  scene.add(groundPlane(140, 140, tex(TEX.grass())));
  scene.add(groundStrip([new THREE.Vector3(0, 0, 14), new THREE.Vector3(0, 0, -3)], 3.2, tex(TEX.path())));
  const hall = building({ w: 16, h: 6, d: 8, wall: 'brick', roof: 'green', storeys: 2, doorX: 0, sign: 'CHECK-IN' });
  hall.position.set(0, 0, -8);
  scene.add(hall);
  for (const [x, z, s] of [[-9, 2, 1], [10, 0, 1.2], [-12, -12, 1.4], [13, -13, 1.1]] as const) {
    const g = gumTree(Math.abs(x * 7 + z), s);
    g.root.position.set(x, 0, z);
    scene.add(g.root);
  }
  const b = bench();
  b.position.set(4.5, 0, 6);
  scene.add(b);

  const doors: Door[] = [];
  const addDoor = (id: MinigameId, x: number, z: number): void => {
    const marker = doorMarker();
    marker.root.position.set(x, 0, z);
    scene.add(marker.root);
    const title = (METAS.get(id)?.title ?? id).toUpperCase();
    doors.push({ id, x, z, marker, hold: 0, tag: { anchor: marker.tagAnchor, tag: doorTag(title), style: 'door' } });
  };
  addDoor('checkin', 0, -2.6);

  const me = makeCharacter({ kind: save.profile.faction ?? 'unity', look: save.profile.look, player: true, tag: save.profile.name || 'YOU' });
  me.root.position.set(0, 0, 8);
  scene.add(me.root);
  const ring = youRing();
  scene.add(ring);
  const shadow = blobShadow(0.6);
  scene.add(shadow);
  const others = [
    makeCharacter({ kind: 'left', seed: 3, pose: 'argue' }),
    makeCharacter({ kind: 'salt', seed: 5, pose: 'idle' }),
    makeCharacter({ kind: 'secretariat', seed: 9, pose: 'papers' }),
  ];
  others.forEach((c, i) => {
    c.root.position.set(-5 + i * 2.2 + (i === 2 ? 7 : 0), 0, 3 - i);
    c.root.rotation.y = i === 2 ? -0.6 : 0.5;
    scene.add(c.root);
  });

  const camera = new THREE.PerspectiveCamera(44, 1, 0.5, 160);
  const camOff = new THREE.Vector3(-0.1, 17.5, 21.8);
  const source = new GestureSource(app.root, () => {}, { space: 'ui', stick: true });
  let last = 0;
  let busy = false;

  async function enter(d: Door): Promise<void> {
    busy = true;
    source.releaseAll();
    events.emit('door:enter', { minigame: d.id });
    if (!isBuilt(d.id)) {
      await app.ui.infoCard(METAS.get(d.id)?.title ?? 'Opening soon', 'Opening soon. The volunteers are still taping signs.', 'OK');
      me.root.position.z += 2.5;
      busy = false;
      return;
    }
    const def = await loadMinigame(d.id);
    // playMinigame replaces (and disposes) this scene; the hub is rebuilt on return.
    await playMinigame(app, def);
    startHub(app);
  }

  const hub: AppScene = {
    usesGl: true,
    tick(now) {
      const t = now / 1000;
      const dt = last ? Math.min(0.1, t - last) : 0;
      last = t;
      source.update(now);
      const f = app.frame;
      camera.aspect = f.cssW / f.cssH;
      camera.updateProjectionMatrix();
      let speed = 0;
      if (!busy && source.stick.active && !app.ui.modalOpen) {
        const { x, y } = source.stick;
        const m = Math.hypot(x, y);
        if (m > 0) {
          speed = Math.min(1, m);
          me.root.position.x = THREE.MathUtils.clamp(me.root.position.x + x * SPEED * dt, -30, 30);
          me.root.position.z = THREE.MathUtils.clamp(me.root.position.z + y * SPEED * dt, -3.2, 30);
          me.root.rotation.y = Math.atan2(x, y);
        }
      }
      me.update(t, speed);
      others.forEach((c) => c.update(t, 0));
      ring.position.set(me.root.position.x, ring.position.y, me.root.position.z);
      ring.scale.setScalar(1 + (Math.floor(t * 3) % 2) * 0.06);
      shadow.position.set(me.root.position.x, shadow.position.y, me.root.position.z);
      for (const d of doors) {
        const inside = Math.hypot(me.root.position.x - d.x, me.root.position.z - d.z) < 1.25;
        d.hold = inside && !busy && !source.stick.active ? d.hold + dt : inside && !busy ? d.hold : 0;
        d.marker.update(t, Math.min(1, d.hold / DOOR_HOLD));
        if (d.hold >= DOOR_HOLD) {
          d.hold = 0;
          void enter(d);
        }
      }
      camera.position.copy(me.root.position).add(camOff);
      camera.lookAt(me.root.position.x, 0, me.root.position.z);
      app.pipeline.render(scene, camera);
      const items: TagItem[] = [...doors.map((d) => d.tag)];
      if (me.tag) items.push({ anchor: me.anchor, tag: me.tag });
      for (const c of others) if (c.tag) items.push({ anchor: c.anchor, tag: c.tag });
      drawTags(app.tags, camera, items, t, me.anchor);
      const c = app.uiLayer.ctx;
      const s = f.uiSafe;
      drawText(c, 'NATCON CAMPUS', s.x + 2, s.y + 2, PAL.paper, { outline: INK });
      if (source.stick.active) drawStick(c, source.stick.cx, source.stick.cy, source.stick.kx, source.stick.ky);
      else if (!busy) drawText(c, 'Drag anywhere to walk', s.x + 2, s.y + s.h - 10, PAL.paper, { outline: INK });
    },
    pause() {
      source.releaseAll();
    },
    resume() {
      last = 0;
    },
    dispose() {
      source.dispose();
      me.dispose();
      others.forEach((o) => o.dispose());
    },
  };
  app.setScene(hub);
}
