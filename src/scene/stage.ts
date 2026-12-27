/** Geometry and camera shared by the 3D arena and the opening film, so one can hand over to the other mid-shot. */
export const RINGS = [
  { inner: 3.5, outer: 5.3, height: 0.5, gap: 100 },
  { inner: 5.5, outer: 7.7, height: 1.15, gap: 128 },
  { inner: 7.9, outer: 10.6, height: 1.95, gap: 156 },
];
export const FOV = 34;
export const ORB = { y: 1.75, r: 0.98 };
export const ENTRY = { pos: [0, 7.4, 16.5] as [number, number, number], target: [0, 1.9, 0] as [number, number, number] };

/** How far the entrance camera backs off, and how much it lifts the picture, on narrow screens. */
export const entryPull = (w: number, h: number) => Math.min(2, Math.max(1, 1.45 / (w / h)));
export const entryShift = (w: number) => (w >= 1000 ? 0.1 : 0.12);
