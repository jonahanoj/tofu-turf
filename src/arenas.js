// Arena definitions. Only half of each is written out; the other half is its 180-degree twin.
export const KIND = { TILE: 0, WOOD: 1, BAMBOO: 2, LACQUER: 3, PORCELAIN: 4, ICING: 5, RICE: 6, NORI: 7 };
const { TILE, WOOD, BAMBOO, LACQUER, PORCELAIN, ICING, RICE, NORI } = KIND;

// Layouts are drawn on a compact plan; footprints (not heights) are scaled up by K.
const K = 1.4;
function box(x, y, z, sx, sy, sz, kind, color, o = {}) { return rawBox(x * K, y, z * K, sx * K, sy, sz * K, kind, color, o); }
function rawBox(x, y, z, sx, sy, sz, kind, color, o = {}) {
  return { type: 'box', c: [x, y, z], h: [sx / 2, sy / 2, sz / 2], ax: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], kind, color, skip: o.skip ?? [3], bevel: o.bevel ?? 0.12, noScore: o.noScore };
}
// Sloped slab whose TOP surface runs from (y0 at z0) to (y1 at z1).
function ramp(x, z0, y0, z1, y1, w, th, kind, color) {
  x *= K; z0 *= K; z1 *= K; w *= K;
  const dz = z1 - z0, dy = y1 - y0, L = Math.hypot(dz, dy);
  let az = [0, dy / L, dz / L], ay = [0, dz / L, -dy / L], axx = [1, 0, 0];
  if (ay[1] < 0) { ay = ay.map((v) => -v); axx = [-1, 0, 0]; }
  const c = [x, (y0 + y1) / 2 - (ay[1] * th) / 2, (z0 + z1) / 2 - (ay[2] * th) / 2];
  return { type: 'box', c, h: [w / 2, th / 2, L / 2], ax: [axx, ay, az], kind, color, skip: [], bevel: 0.08 };
}
function cyl(x, y0, z, r, height, kind, color) {
  x *= K; z *= K; r *= K;
  return { type: 'cyl', c: [x, y0 + height / 2, z], r, h: [r, height / 2, r], ax: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], kind, color, skip: [], bevel: Math.min(0.16, height * 0.4) };
}
const roll = (x, z, r, h) => [cyl(x, 0, z, r, h, NORI, 0x24402f), cyl(x, h, z, r - 0.3, 0.1, RICE, 0xf6f1e4)];
function twin(s) {
  const f = (v) => [-v[0], v[1], -v[2]];
  return { ...s, c: f(s.c), ax: [f(s.ax[0]), s.ax[1].map((v, i) => (i === 1 ? v : -v)), f(s.ax[2])] };
}
function shell(hx, hz, floorKind, floorCol, rimKind, rimCol, RH) {
  const box = rawBox;
  const W = 1.6, o = { noScore: true, bevel: 0.3 };
  return [
    box(0, -0.5, 0, hx * 2, 1, hz * 2, floorKind, floorCol, { skip: [0, 1, 3, 4, 5], bevel: 0.001 }),
    box(hx + W / 2, RH / 2 - 0.5, 0, W, RH + 1, hz * 2 + W * 2, rimKind, rimCol, o), box(-hx - W / 2, RH / 2 - 0.5, 0, W, RH + 1, hz * 2 + W * 2, rimKind, rimCol, o),
    box(0, RH / 2 - 0.5, hz + W / 2, hx * 2, RH + 1, W, rimKind, rimCol, o), box(0, RH / 2 - 0.5, -hz - W / 2, hx * 2, RH + 1, W, rimKind, rimCol, o),
  ];
}
const maple = 0xe2b67c, walnut = 0xb77b4b, bam = 0xe6c887, celadon = 0xa9d3c2, butter = 0xf2d38b, rose = 0xe9a99a;

export const ARENAS = {
  tray: {
    name: 'Dinner Tray', desc: 'Bridges, terraces and a big steamer.', theme: 'dusk', hx: 28, hz: 45, spawn: { y: 2.25, z: -41.2 },
    zones: [[11.9, 1.4, 4], [-11.9, -1.4, 4]], relic: [0, 3.7, 0], goal: [0, 0, 30],
    solids: () => { const half = [
      box(0, 1.1, -28, 15, 2.2, 8, WOOD, maple), ramp(-5, -24.05, 2.2, -18, 0, 4, 0.5, BAMBOO, bam), ramp(5, -24.05, 2.2, -18, 0, 4, 0.5, BAMBOO, bam),
      box(-13, 1.5, -12, 7, 3, 7, WOOD, walnut), ramp(-13, -21.5, 0, -15.45, 3, 3.4, 0.5, BAMBOO, bam), ramp(-13, -8.55, 3, 3.05, 2, 2.8, 0.35, WOOD, maple),
      box(13.5, 1, -8, 6, 2, 10, TILE, celadon), ramp(13.5, -18.2, 0, -12.95, 2, 3.6, 0.5, BAMBOO, bam), ramp(0, -11.4, 0, -4.7, 2.4, 3.6, 0.5, BAMBOO, bam),
      cyl(-17, 0, -24, 2.4, 1.6, BAMBOO, bam), cyl(-17, 1.6, -24, 2.1, 1.5, BAMBOO, bam), box(17.3, 2.6, -26.5, 5.2, 5.2, 6, PORCELAIN, butter),
      box(5.8, 0.75, -13.5, 2.6, 1.5, 2.6, PORCELAIN, rose), box(-5.2, 0.6, -13.8, 3.4, 1.2, 1.2, PORCELAIN, celadon), box(8.4, 1.6, -4.2, 1.4, 3.2, 3.2, WOOD, walnut),
      box(-6.6, 0.75, -6.4, 2.2, 1.5, 2.2, PORCELAIN, butter), box(17.9, 2.5, -4.5, 2, 1, 2, PORCELAIN, rose),
      box(10, 0.7, -15.5, 1.5, 1.4, 1.5, PORCELAIN, butter), box(-17.8, 0.9, -3, 1.8, 1.8, 1.8, WOOD, walnut), box(1.8, 0.55, -18, 1.8, 1.1, 1, PORCELAIN, rose), box(-8.8, 0.65, -18.5, 1.1, 1.3, 2, PORCELAIN, celadon)];
      return [...shell(28, 45, TILE, 0xf3efe6, LACQUER, 0x1d4b4f, 4.4), cyl(0, 0, 0, 5, 2.4, BAMBOO, bam), cyl(0, 2.4, 0, 2.1, 1.3, BAMBOO, 0xd9b06a), ...half, ...half.map(twin)]; },
  },
  bento: {
    name: 'Midnight Bento', desc: 'Tight compartments by lantern light.', theme: 'night', hx: 28, hz: 42, spawn: { y: 1.85, z: -38.6 },
    zones: [[19.6, -8.4, 3.9], [-19.6, 8.4, 3.9]], relic: [0, 1, 0], goal: [0, 0, 28],
    solids: () => { const red = 0x7f1d1a, half = [
      box(0, 0.9, -26.5, 16, 1.8, 7, PORCELAIN, butter), ramp(-5.5, -23.05, 1.8, -17.5, 0, 4, 0.5, BAMBOO, bam), ramp(5.5, -23.05, 1.8, -17.5, 0, 4, 0.5, BAMBOO, bam),
      box(-16, 1.2, -13, 8, 2.4, 1, LACQUER, red), box(0, 1.2, -13, 14, 2.4, 1, LACQUER, red), box(16, 1.2, -13, 8, 2.4, 1, LACQUER, red), box(-8.5, 1.2, -5.8, 1, 2.4, 7, LACQUER, red),
      ...roll(-14, -7, 2.4, 2.1), ...roll(15, -20, 2.4, 1.6), ...roll(3.6, -8.6, 1.7, 1.25), ...roll(-15.5, -21.5, 1.9, 2.4),
      box(14, 1.2, -6, 7, 2.4, 6, PORCELAIN, butter), ramp(14, 3, 0, -3.05, 2.4, 3.8, 0.5, BAMBOO, bam), box(3.2, 1.5, -3.2, 1.6, 1, 1.6, PORCELAIN, 0xf0874a), box(-3.2, 0.6, -17, 2.6, 1.2, 1.4, PORCELAIN, 0xf0874a),
      box(-18, 0.7, -1.5, 1.4, 1.4, 1.4, PORCELAIN, celadon), box(9.6, 0.6, -17, 1.4, 1.2, 1.4, PORCELAIN, butter), box(8, 0.65, -9.5, 1.2, 1.3, 2, PORCELAIN, celadon), ...roll(-9.6, -17.6, 1.3, 1.2)];
      return [...shell(28, 42, RICE, 0xeee8da, LACQUER, 0x4a1016, 4), box(0, 0.5, 0, 9, 1, 9, BAMBOO, bam), ...half, ...half.map(twin)]; },
  },
  cake: {
    name: 'Cake Stand', desc: 'Climb the tiers and hold high ground.', theme: 'morning', hx: 29.5, hz: 42, spawn: { y: 2.25, z: -38.5 },
    zones: [[23.1, -4.2, 4], [-23.1, 4.2, 4]], relic: [0, 3.7, 0], goal: [0, 0, 26.3],
    solids: () => { const pink = 0xf6b9c4, cream = 0xfdf0d8, mint = 0xb9e3cd, lilac = 0xd3c3ec, choc = 0x8a5539, half = [
      box(0, 1.1, -26, 14, 2.2, 8, ICING, lilac), ramp(-4.8, -22.05, 2.2, -16, 0, 3.8, 0.5, WOOD, maple), ramp(4.8, -22.05, 2.2, -16, 0, 3.8, 0.5, WOOD, maple),
      ramp(4, -14.5, 0, -7.9, 1.5, 3.6, 0.5, WOOD, maple), ramp(-3.5, -14.6, 0, -8.1, 1.5, 3, 0.5, WOOD, maple),
      cyl(-13.3, 0, -6.3, 2.8, 1.2, ICING, mint), cyl(-13.3, 1.2, -6.3, 2.4, 1.1, ICING, cream), cyl(11.5, 0, -18.5, 2.6, 1.2, ICING, pink), cyl(11.5, 1.2, -18.5, 2.2, 1.1, ICING, cream),
      box(-17.3, 1.7, -21, 5, 3.4, 8, WOOD, butter), ramp(-17.3, -10.8, 0, -17.05, 3.4, 3.4, 0.5, WOOD, maple), box(16.5, 1, -3, 7, 2, 7, WOOD, choc), ramp(17, -13, 0, -6.45, 2, 3.4, 0.5, WOOD, maple),
      box(0, 0.7, -13.4, 3, 1.4, 1.3, PORCELAIN, rose), box(18.2, 0.8, -25, 3, 1.6, 3, PORCELAIN, mint),
      box(-8.4, 0.7, -13, 1.4, 1.4, 1.4, PORCELAIN, lilac), cyl(11, 0, -9.8, 1.5, 1.2, ICING, lilac), box(-10.5, 0.6, -19.5, 2, 1.2, 1.2, PORCELAIN, mint)];
      return [...shell(29.5, 42, TILE, 0xfbeeee, PORCELAIN, 0xe88fa2, 4.2), cyl(0, 0, 0, 9, 1.5, ICING, pink), cyl(0, 1.5, 0, 5.2, 1.3, ICING, cream), cyl(0, 2.8, 0, 2.1, 0.9, ICING, mint), ...half, ...half.map(twin)]; },
  },
};
