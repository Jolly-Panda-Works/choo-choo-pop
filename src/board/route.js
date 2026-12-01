import { SIDE_VEC, dirBetween } from '../game/logic.js';

const mid = (s) => [SIDE_VEC[s][0] * 0.5, SIDE_VEC[s][1] * 0.5];

/**
 * Local curve inside one cell (x = east, z = south, cell centre = 0,0, size 1).
 * Goes from the middle of side `a` to the middle of side `b`
 * (b === -1: open end, runs from side `a` to the cell centre).
 * Returns { p(t) -> [x,z], tan(t) -> [x,z] }.
 */
export function localCurve(a, b) {
  const A = mid(a);
  if (b === -1) {
    return { p: (t) => [A[0] * (1 - t), A[1] * (1 - t)], tan: () => [-A[0], -A[1]] };
  }
  const B = mid(b);
  if ((a + 2) % 4 === b) {
    return { p: (t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], tan: () => [B[0] - A[0], B[1] - A[1]] };
  }
  const corner = [A[0] + B[0], A[1] + B[1]];
  const v0 = [-B[0], -B[1]];
  const v1 = [-A[0], -A[1]];
  const k = Math.PI / 2;
  return {
    p: (t) => {
      const c = Math.cos(t * k);
      const s = Math.sin(t * k);
      return [corner[0] + v0[0] * c + v1[0] * s, corner[1] + v0[1] * c + v1[1] * s];
    },
    tan: (t) => {
      const c = Math.cos(t * k);
      const s = Math.sin(t * k);
      return [(-v0[0] * s + v1[0] * c) * k, (-v0[1] * s + v1[1] * c) * k];
    },
  };
}

/** World-space polyline (with lead-in / lead-out) used to run the train. */
export function buildRoute(level, lane, conns, path, gateOut = 0.17) {
  const pts = [];
  const ox = (level.cols - 1) / 2;
  const oz = (level.rows - 1) / 2;
  // The train only exists between the two gates: the lead-in / lead-out are long enough to hide the whole train
  // behind the gate plane (BoardCanvas clips everything outside the planes, the gates are drawn on top).
  const LEAD = 4.4;

  // lead-in
  {
    const [r, c] = [lane.entry.r, lane.entry.c];
    const [sx, sz] = SIDE_VEC[lane.entry.side];
    const start = [c - ox + sx * 0.5, r - oz + sz * 0.5];
    for (let s = LEAD; s > 0.001; s -= 0.4) pts.push([start[0] + sx * s, start[1] + sz * s]);
  }
  for (let i = 0; i < path.length; i++) {
    const r = Math.floor(path[i] / level.cols);
    const c = path[i] % level.cols;
    const [a, b] = conns[i];
    const bb = b === -1 ? (a + 2) % 4 : b;
    const curve = localCurve(a, bb);
    const n = (a + 2) % 4 === bb ? 2 : 12;
    for (let k = 0; k < n; k++) {
      const [lx, lz] = curve.p(k / n);
      pts.push([c - ox + lx, r - oz + lz]);
    }
  }
  const outStart = pts.length;
  // lead-out
  {
    const [r, c] = [lane.exit.r, lane.exit.c];
    const [sx, sz] = SIDE_VEC[lane.exit.side];
    const start = [c - ox + sx * 0.5, r - oz + sz * 0.5];
    for (let s = 0; s <= LEAD; s += 0.4) pts.push([start[0] + sx * s, start[1] + sz * s]);
  }
  const { dist, total } = measureRoute(pts);
  // route distance at which the engine centre crosses the entry gate plane / the exit gate plane
  return { pts, dist, total, gateIn: LEAD - gateOut, gateOut: dist[outStart] + gateOut };
}

// Start and stop at the centers of the revealed cells and follow the rail curve through each turn.
export function buildPeekRoute(level, cells) {
  const { cols, rows } = level;
  const centers = cells.map((cell) => [cell % cols - (cols - 1) / 2, Math.floor(cell / cols) - (rows - 1) / 2]);
  const pts = [centers[0]];
  for (let i = 1; i < cells.length; i++) {
    const [x, z] = centers[i];
    const entry = dirBetween(level, cells[i], cells[i - 1]);
    const last = i === cells.length - 1;
    const exit = last ? -1 : dirBetween(level, cells[i], cells[i + 1]);
    const curve = localCurve(entry, exit);
    for (let k = 0; k < 8; k++) {
      const [dx, dz] = curve.p(k / 8);
      pts.push([x + dx, z + dz]);
    }
    if (last) pts.push(centers[i]);
  }
  return measureRoute(pts);
}

function measureRoute(pts) {
  const dist = [0];
  for (let i = 1; i < pts.length; i++) {
    dist.push(dist[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { pts, dist, total: dist.at(-1) };
}

export function sampleRoute(route, d) {
  const { pts, dist, total } = route;
  const t = Math.min(Math.max(d, 0), total - 1e-4);
  let lo = 0;
  let hi = dist.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (dist[m] <= t) lo = m;
    else hi = m;
  }
  const seg = dist[hi] - dist[lo] || 1;
  const f = (t - dist[lo]) / seg;
  const x = pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f;
  const z = pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f;
  const ang = Math.atan2(pts[hi][1] - pts[lo][1], pts[hi][0] - pts[lo][0]);
  return { x, z, ang };
}

/** Travel in world units, with short ramps before cruising and leaving the board. */
export function trainTravel(seconds, distance, speed, ramp = 0.22) {
  ramp = Math.min(ramp, distance / speed);
  const duration = distance / speed + ramp;
  const remaining = duration - seconds;
  if (remaining <= 0) return distance;
  if (seconds < ramp) return speed * seconds ** 2 / (2 * ramp);
  if (remaining < ramp) return distance - speed * remaining ** 2 / (2 * ramp);
  return speed * (seconds - ramp / 2);
}
