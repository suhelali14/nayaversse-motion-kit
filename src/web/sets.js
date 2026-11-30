// Places made from code: a shop counter, a café table, a desk. Each is built in the world's own pixels
// (y up, the floor at the devices' feet, z toward the viewer) from the shapes in shapes.js, so it shares
// the devices' camera, studio light and scale: a card on the counter is a card's size next to the phone.
//
// setParts(kind, o) -> { parts: [[geometry, material]], stand: { x, z } | null }
// o: { floor (y of the top surface), W, H, mm (world pixels per millimetre), spots (devices' {x, z, kind}), card }
import * as S from './shapes.js';

export const SETS = {
  counter: { about: 'a shop counter: a pale wood top running across the frame, a satin front panel below it' },
  table: { about: 'a café table: a round wood top, a plate and a glass' },
  desk: { about: 'a desk: a wood top, a notebook, a pen and a mug' },
};

/** A real device's width in millimetres: the scale everything on the set is built to. */
export const DEVICE_MM = { phone: 71.5, tablet: 250, laptop: 304, desktop: 615 };

/**
 * Where a group's set stands, decided with its devices, before any scene is timed (so a shot can frame
 * the card with the phone): the floor at the devices' feet, the scale from a device's real width, and
 * the counter card beside the first phone, clear of it, a little in front. devs: the kit's devices.
 */
export function layoutSet(devs) {
  const list = devs.filter((d) => d && d.size);
  if (!list.length) return null;
  const floorCss = Math.max(...list.map((d) => (parseFloat(d.el?.style?.top) || 0) + d.size[1] / 2));
  const d0 = list.find((d) => d.kind === 'phone') || list[0];
  const mm = d0.size[0] / (DEVICE_MM[d0.kind] || 71.5);
  const x0 = parseFloat(d0.el?.style?.left) || 0;
  const dir = x0 > 0 ? -1 : 1;
  // well along the counter: a wide shot holds both, a close-up of the phone leaves the card out whole
  const stand = { x: x0 + dir * (d0.size[0] / 2 + (85.6 / 2 + 120) * mm), z: (d0.spot?.z || 0) + 40 * mm, w: 85.6 * mm, h: 70 * mm, dir };
  return { floorCss, mm, stand };
}

const flat = (g, x, y, z) => S.place(g, S.mul(S.translate(x, y, z), S.rotateX(-Math.PI / 2)));

/** The card and its stand, in millimetres, standing on y = 0, facing +z: a PVC card in a clear acrylic block. */
export function cardStand() {
  const cw = 85.6, ch = 54, ct = 0.8, lean = (9 * Math.PI) / 180;
  const parts = [];
  // the card: printed face, white back and edge, standing in the block's slot, leaning back a little
  const m = S.mul(S.translate(0, 8, 2), S.mul(S.rotateX(-lean), S.translate(0, ch / 2, ct / 2)));
  parts.push([S.place(S.slab({ w: cw, h: ch, r: 3.2, d: ct, f: 0.3, seg: 6, fseg: 2, front: false }), m), 'cardback']);
  const face = S.panel({ w: cw - 0.6, h: ch - 0.6, r: 2.9, seg: 6 });
  // (a canvas uploads with its first row at v = 0, so v runs from the card's top edge down)
  face.uv = face.uv.map((v, i) => (i % 2 === 0 ? v / (cw - 0.6) + 0.5 : 0.5 - v / (ch - 0.6)));
  parts.push([S.place(face, m), 'qrface']);
  // the block: clear acrylic with softly rounded edges
  parts.push([flat(S.slab({ w: 72, h: 20, r: 4, d: 14, f: 2.4, seg: 6, fseg: 3 }), 0, 14, 0), 'acrylic']);
  return parts;
}

/**
 * The set's parts in world pixels. The card stand (when the film has a card) goes beside the first phone,
 * a little in front of it, on the side with more room.
 */
export function setParts(kind, { floor, W, H, mm, spots = [], card = null, at = null }) {
  const parts = [];
  const add = (g, mat) => parts.push([g, mat]);
  if (kind === 'table') {
    const R = W * 0.9, th = 34;
    add(S.place(S.lathe([[0.01, 0], [R, 0], [R + 7, 7], [R + 7, th - 7], [R, th], [0.01, th]], { seg: 96 }), S.translate(0, floor - th, -R * 0.55)), 'woodtop');
    // a plate and a glass, at the back of the table, in millimetres
    const plate = S.lathe([[0.01, 0], [70, 0], [88, 6], [118, 14], [122, 16], [118, 17], [86, 10], [0.01, 8]], { seg: 64 });
    add(S.place(plate, S.mul(S.translate(-W * 0.3, floor, -R * 0.35), S.scale(mm, mm, mm))), 'ceramic');
    const glass = S.lathe([[0.01, 0], [30, 0], [33, 3], [36, 110], [34, 110], [31, 6], [0.01, 6]], { seg: 48 });
    add(S.place(glass, S.mul(S.translate(W * 0.32, floor, -R * 0.5), S.scale(mm, mm, mm))), 'glass');
  } else {
    // counter and desk: a long top, its front edge toward the viewer
    const D = Math.max(1400, H * 1.2), th = kind === 'desk' ? 36 : 46;
    add(flat(S.slab({ w: W * 3.4, h: D, r: 24, d: th, f: 9, seg: 6, fseg: 4 }), 0, floor, -D * 0.38), kind === 'desk' ? 'darkwood' : 'woodtop');
    // the front panel, just behind the top's front edge (which is at z = 0.12 D)
    if (kind === 'counter') add(S.place(S.slab({ w: W * 3.4, h: H * 0.9, r: 6, d: 30, f: 4, seg: 3, fseg: 2 }), S.translate(0, floor - th - H * 0.45, D * 0.12 - 14)), 'panelpaint');
    if (kind === 'desk') {
      const note = S.slab({ w: 148, h: 210, r: 4, d: 9, f: 1.5, seg: 4, fseg: 2 });
      add(S.place(flat(note, 0, 0, 0), S.mul(S.translate(-W * 0.34, floor + 9 * mm, -120), S.mul(S.rotateY(0.35), S.scale(mm, mm, mm)))), 'notebook');
      const pen = S.lathe([[0.01, 0], [4.6, 1], [4.6, 120], [3.2, 132], [0.6, 140], [0.01, 140]], { seg: 24 });
      add(S.place(pen, S.mul(S.translate(-W * 0.22, floor + 4.6 * mm, -60), S.mul(S.rotateY(-0.5), S.mul(S.rotateZ(Math.PI / 2), S.scale(mm, mm, mm))))), 'ink');
    }
  }
  let stand = null;
  if (card) {
    const phone = spots.find((s) => s.kind === 'phone') || spots[0] || { x: 0, z: 0 };
    const dir = at?.dir ?? (phone.x > 0 ? -1 : 1);
    stand = at || { x: phone.x + dir * Math.min(W * 0.3, 150 * mm), z: (phone.z || 0) + 70 * mm };
    // turned a little toward the phone, so its face and the phone's screen read together
    for (const [g, mat] of cardStand()) add(S.place(g, S.mul(S.translate(stand.x, floor, stand.z), S.mul(S.rotateY(dir * -0.32), S.scale(mm, mm, mm)))), mat);
  }
  return { parts, stand };
}
