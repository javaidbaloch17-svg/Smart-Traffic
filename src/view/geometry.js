import { ROAD } from '../sim/config.js';

// World layout, in metres. x = east, z = south, y = up; the intersection
// centre is the origin, so at the default camera north is up the screen.
export const LANE_WIDTH = 3.5;
export const ROAD_HALF = LANE_WIDTH; // one lane each way
export const STOP_DIST = ROAD.boxLength / 2; // centre → stop line
export const SPAWN_DIST = STOP_DIST + ROAD.approachLength;

// Unit vector of travel for cars arriving from each approach.
export const TRAVEL = {
  N: { x: 0, z: 1 },
  S: { x: 0, z: -1 },
  E: { x: -1, z: 0 },
  W: { x: 1, z: 0 },
};

// Right-hand side of a car travelling along u (y up).
const rightOf = (u) => ({ x: -u.z, z: u.x });

// Where a car at distance s along its approach is drawn. side is the
// side of the road traffic keeps to: 'right' or 'left'.
export function carPose(dir, s, side = 'right') {
  const u = TRAVEL[dir];
  const r = rightOf(u);
  const k = side === 'right' ? LANE_WIDTH / 2 : -LANE_WIDTH / 2;
  const along = s - SPAWN_DIST;
  return {
    x: u.x * along + r.x * k,
    z: u.z * along + r.z * k,
    heading: Math.atan2(u.x, u.z),
  };
}

// Signal head for an approach: on the kerb at the stop line, on the side
// drivers keep to, turned to face the oncoming cars.
export function signalPose(dir, side = 'right') {
  const u = TRAVEL[dir];
  const r = rightOf(u);
  const k = (side === 'right' ? 1 : -1) * (ROAD_HALF + 1.2);
  return {
    x: -u.x * STOP_DIST + r.x * k,
    z: -u.z * STOP_DIST + r.z * k,
    heading: Math.atan2(u.x, u.z) + Math.PI,
  };
}
