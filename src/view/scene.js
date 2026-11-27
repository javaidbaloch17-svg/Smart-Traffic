import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR, DIRS, ROAD, SIGNAL } from '../sim/config.js';
import { createRng } from '../sim/rng.js';
import { carPose, LANE_WIDTH, ROAD_HALF, signalPose, SPAWN_DIST, STOP_DIST, TRAVEL } from './geometry.js';

const MAX_CARS = 600;
const ARM_LENGTH = SPAWN_DIST + 60;
const CURB = ROAD_HALF + 0.5;
const CROSSWALK = { near: 5.5, far: 9 }; // distance from the centre

const COLORS = {
  sky: '#a8c8e6',
  grass: '#7a9e5f',
  asphalt: '#3c4047',
  sidewalk: '#bdb8ad',
  paint: '#f1f1ee',
  centreLine: '#e8c25a',
  pole: '#2b2f36',
  glass: '#26323e',
  detection: '#3987e5',
};
const PAINTS = ['#e8e9eb', '#2b2d42', '#b23a48', '#1d3557', '#457b9d', '#e9a03b', '#2a9d8f', '#6c757d', '#8d99ae', '#f2cc8f', '#3d405b', '#81b29a'];
const ASPECT_COLOR = { R: '#ff3b30', Y: '#ffc400', G: '#2fd158' };
const LAMP_OFF = { R: '#3b1414', Y: '#3b3214', G: '#14361f' };

// Geometry and materials are shared by both intersections.
const geo = {
  body: new THREE.BoxGeometry(1.8, 0.75, CAR.length).translate(0, 0.6, 0),
  cabin: new THREE.BoxGeometry(1.6, 0.6, 2.3).translate(0, 1.25, -0.35),
  stripe: new THREE.BoxGeometry(1.84, 0.18, CAR.length - 0.4).translate(0, 0.75, 0),
  lightBar: new THREE.BoxGeometry(0.5, 0.18, 0.35),
  trunk: new THREE.CylinderGeometry(0.18, 0.25, 2.2, 6).translate(0, 1.1, 0),
  crown: new THREE.ConeGeometry(1.7, 4.2, 7).translate(0, 4.1, 0),
  person: new THREE.CapsuleGeometry(0.28, 0.9, 3, 8).translate(0, 0.75, 0),
  lamp: new THREE.SphereGeometry(0.27, 16, 12),
};
const mat = {
  body: new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.25 }),
  glass: new THREE.MeshStandardMaterial({ color: COLORS.glass, roughness: 0.2, metalness: 0.6 }),
  white: new THREE.MeshStandardMaterial({ color: '#f7f7f5', roughness: 0.4 }),
  red: new THREE.MeshStandardMaterial({ color: '#d62828', roughness: 0.4 }),
  trunk: new THREE.MeshStandardMaterial({ color: '#6b4f3a', roughness: 1 }),
  crown: new THREE.MeshStandardMaterial({ color: '#3f6f3a', roughness: 1 }),
  pole: new THREE.MeshStandardMaterial({ color: COLORS.pole, roughness: 0.7 }),
};

export function createIntersectionView({ showDetection = false, side = 'right' } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.sky);
  scene.fog = new THREE.Fog(COLORS.sky, 260, 620);

  addLights(scene);
  addGround(scene);
  addMarkings(scene, side);
  addSurroundings(scene);
  addDirectionLabels(scene);
  if (showDetection) addDetectionZones(scene, side);

  const signals = Object.fromEntries(DIRS.map((d) => [d, addSignalHead(scene, d, side)]));
  const glow = Object.fromEntries(DIRS.map((d) => [d, addStopGlow(scene, d, side)]));
  const backlogTags = Object.fromEntries(DIRS.map((d) => [d, addBacklogTag(scene, d)]));
  const people = addPedestrians(scene);
  const cars = addCars(scene);
  const ambulances = new Map();

  let clock = 0;

  return {
    scene,

    // alpha: sim seconds since the last step, used to move cars smoothly
    // between fixed steps.
    update(ix, alpha, realDt) {
      clock += realDt;
      const flash = Math.floor(clock * 4) % 2 === 0;

      for (const d of DIRS) {
        const aspect = ix.signal.aspect(d);
        signals[d].set(aspect);
        glow[d].material.color.set(ASPECT_COLOR[aspect]);
        backlogTags[d].set(ix.backlog[d]);
      }

      let n = 0;
      const seen = new Set();
      for (const c of ix.cars) {
        const pose = carPose(c.dir, c.s + c.v * alpha - CAR.length / 2, side);
        if (c.type === 'ambulance') {
          seen.add(c.id);
          let a = ambulances.get(c.id);
          if (!a) ambulances.set(c.id, (a = makeAmbulance(scene)));
          a.group.position.set(pose.x, 0, pose.z);
          a.group.rotation.y = pose.heading;
          a.flash(flash);
        } else if (n < MAX_CARS) {
          cars.place(n++, pose, c.id);
        }
      }
      cars.finish(n);
      for (const [id, a] of ambulances) {
        if (!seen.has(id)) {
          scene.remove(a.group);
          ambulances.delete(id);
        }
      }

      people.update(ix.signal, ix.signal.walking ? ix.signal.elapsed / SIGNAL.walk : 0);
    },
  };
}

function addLights(scene) {
  scene.add(new THREE.HemisphereLight('#dfeeff', '#56604a', 1.6));
  const sun = new THREE.DirectionalLight('#fff4e0', 2.4);
  sun.position.set(-90, 160, 70);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -140, right: 140, top: 140, bottom: -140, near: 10, far: 420 });
  sun.shadow.bias = -0.0004;
  scene.add(sun);
}

function plane(w, d, color, y) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

function addGround(scene) {
  scene.add(plane(1600, 1600, COLORS.grass, 0));
  scene.add(plane(2 * CURB, 2 * ARM_LENGTH, COLORS.asphalt, 0.02));
  scene.add(plane(2 * ARM_LENGTH, 2 * CURB, COLORS.asphalt, 0.021));

  // Raised sidewalks along both sides of each arm, and corner plazas.
  const walk = new THREE.MeshStandardMaterial({ color: COLORS.sidewalk, roughness: 0.95 });
  const parts = [];
  const len = ARM_LENGTH - CURB;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(new THREE.BoxGeometry(3, 0.16, len).translate(sx * (CURB + 1.5), 0.08, sz * (CURB + len / 2)));
      parts.push(new THREE.BoxGeometry(len, 0.16, 3).translate(sx * (CURB + len / 2), 0.08, sz * (CURB + 1.5)));
    }
  }
  const sidewalks = new THREE.Mesh(mergeGeometries(parts), walk);
  sidewalks.receiveShadow = true;
  scene.add(sidewalks);
}

// Lane paint is merged into two meshes: white and centre-line yellow.
function addMarkings(scene, side) {
  const white = [];
  const yellow = [];
  const stripe = (w, d, x, z, list) => list.push(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.035, z));

  for (const d of DIRS) {
    const u = TRAVEL[d];
    const alongX = u.x !== 0;
    // Centre-line dashes from the crosswalk out to the end of the arm.
    for (let r = CROSSWALK.far + 2; r < ARM_LENGTH; r += 6) {
      const c = r + 1.5;
      if (alongX) stripe(3, 0.16, -u.x * c, 0, yellow);
      else stripe(0.16, 3, 0, -u.z * c, yellow);
    }
    // Stop line across the inbound lane, just before the line drivers stop at.
    const p = carPose(d, ROAD.approachLength, side);
    const back = STOP_DIST + 0.35;
    if (alongX) stripe(0.5, LANE_WIDTH, -u.x * back, p.z, white);
    else stripe(LANE_WIDTH, 0.5, p.x, -u.z * back, white);
    // Zebra crossing across the whole road.
    const mid = (CROSSWALK.near + CROSSWALK.far) / 2;
    const depth = CROSSWALK.far - CROSSWALK.near;
    for (let o = -ROAD_HALF + 0.5; o < ROAD_HALF; o += 1.0) {
      if (alongX) stripe(depth, 0.5, -u.x * mid, o, white);
      else stripe(0.5, depth, o, -u.z * mid, white);
    }
  }
  scene.add(new THREE.Mesh(mergeGeometries(white), new THREE.MeshStandardMaterial({ color: COLORS.paint, roughness: 0.8 })));
  scene.add(new THREE.Mesh(mergeGeometries(yellow), new THREE.MeshStandardMaterial({ color: COLORS.centreLine, roughness: 0.8 })));
}

// A bright strip just behind the stop line in the signal's colour, so the
// state reads from the bird's-eye camera where the heads are tiny.
function addStopGlow(scene, dir, side) {
  const u = TRAVEL[dir];
  const p = carPose(dir, ROAD.approachLength - 1.2, side);
  const alongX = u.x !== 0;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(alongX ? 1.4 : LANE_WIDTH - 0.3, alongX ? LANE_WIDTH - 0.3 : 1.4).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: ASPECT_COLOR.R }),
  );
  m.position.set(p.x, 0.04, p.z);
  scene.add(m);
  return m;
}

function addDetectionZones(scene, side) {
  const m = new THREE.MeshBasicMaterial({ color: COLORS.detection, transparent: true, opacity: 0.16, depthWrite: false });
  for (const d of DIRS) {
    const a = carPose(d, ROAD.approachLength, side);
    const b = carPose(d, ROAD.approachLength - ROAD.detectionRange, side);
    const alongX = TRAVEL[d].x !== 0;
    const zone = new THREE.Mesh(
      new THREE.PlaneGeometry(alongX ? ROAD.detectionRange : LANE_WIDTH, alongX ? LANE_WIDTH : ROAD.detectionRange).rotateX(-Math.PI / 2),
      m,
    );
    zone.position.set((a.x + b.x) / 2, 0.038, (a.z + b.z) / 2);
    scene.add(zone);
  }
}

function addSignalHead(scene, dir, side) {
  const pose = signalPose(dir, side);
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 4.4, 8).translate(0, 2.2, 0), mat.pole);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.3, 0.6).translate(0, 5.3, 0), mat.pole);
  pole.castShadow = head.castShadow = true;
  g.add(pole, head);

  const lamps = {};
  [['R', 0.72], ['Y', 0], ['G', -0.72]].forEach(([a, dy]) => {
    const m = new THREE.MeshStandardMaterial({ color: LAMP_OFF[a], emissive: '#000000', roughness: 0.3 });
    const lamp = new THREE.Mesh(geo.lamp, m);
    lamp.position.set(0, 5.3 + dy, 0.31);
    g.add(lamp);
    lamps[a] = m;
  });

  g.position.set(pose.x, 0, pose.z);
  g.rotation.y = pose.heading;
  g.scale.setScalar(1.6);
  scene.add(g);

  let current = null;
  return {
    set(aspect) {
      if (aspect === current) return;
      current = aspect;
      for (const [a, m] of Object.entries(lamps)) {
        const on = a === aspect;
        m.color.set(on ? ASPECT_COLOR[a] : LAMP_OFF[a]);
        m.emissive.set(on ? ASPECT_COLOR[a] : '#000000');
        m.emissiveIntensity = on ? 1.6 : 0;
      }
    },
  };
}

// A screen-sized badge (it doesn't grow as the camera gets close).
function textSprite(draw, size = 128, scale = 0.05) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true, sizeAttenuation: false }),
  );
  sprite.scale.setScalar(scale);
  sprite.renderOrder = 10;
  const redraw = (...args) => {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    draw(ctx, size, ...args);
    texture.needsUpdate = true;
  };
  return { sprite, redraw };
}

function addDirectionLabels(scene) {
  for (const d of DIRS) {
    const { sprite, redraw } = textSprite((ctx, s) => {
      ctx.fillStyle = 'rgba(16,18,22,0.78)';
      ctx.beginPath();
      ctx.arc(s / 2, s / 2, s / 2 - 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${s * 0.55}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d, s / 2, s / 2 + s * 0.04);
    });
    redraw();
    const u = TRAVEL[d];
    const r = 30;
    // On the far kerb, away from the queue.
    sprite.position.set(-u.x * r + u.z * (CURB + 7), 5, -u.z * r - u.x * (CURB + 7));
    scene.add(sprite);
  }
}

// "+12" floating over the end of a road when cars are queued beyond it.
function addBacklogTag(scene, dir) {
  const { sprite, redraw } = textSprite((ctx, s, n) => {
    ctx.fillStyle = 'rgba(214, 40, 40, 0.92)';
    ctx.beginPath();
    ctx.roundRect(4, s * 0.22, s - 8, s * 0.56, s * 0.2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${s * 0.36}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`+${n}`, s / 2, s / 2 + 2);
  }, 128, 0.09);
  const p = carPose(dir, 4);
  sprite.position.set(p.x, 9, p.z);
  sprite.visible = false;
  scene.add(sprite);
  let shown = 0;
  return {
    set(n) {
      if (n === shown) return;
      shown = n;
      sprite.visible = n > 0;
      if (n > 0) redraw(n);
    },
  };
}

function addSurroundings(scene) {
  const rng = createRng(20261121);
  const tones = ['#d8cfc0', '#c9b79c', '#a7a39b', '#e3ddd2', '#b9a58b', '#9fa8a3', '#cdb6a0'];
  const buildings = new THREE.Group();
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let gx = 0; gx < 4; gx++) {
        for (let gz = 0; gz < 4; gz++) {
          if (rng() < 0.3) continue;
          const w = 10 + rng() * 12;
          const dd = 10 + rng() * 12;
          // Low near the roads, taller further out, so no block hides a queue.
          const h = 4 + (gx + gz) * 2.5 + rng() * 6;
          const x = sx * (CURB + 22 + gx * 30 + rng() * 4 + w / 2);
          const z = sz * (CURB + 22 + gz * 30 + rng() * 4 + dd / 2);
          const b = new THREE.Mesh(
            new THREE.BoxGeometry(w, h, dd).translate(0, h / 2, 0),
            new THREE.MeshStandardMaterial({ color: tones[Math.floor(rng() * tones.length)], roughness: 0.9 }),
          );
          b.position.set(x, 0, z);
          b.castShadow = b.receiveShadow = true;
          buildings.add(b);
        }
      }
    }
  }
  scene.add(buildings);

  // Street trees along every sidewalk.
  const spots = [];
  for (let r = CURB + 16; r < ARM_LENGTH - 10; r += 16) {
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) {
        spots.push([s * r, k * (CURB + 4.6)]);
        spots.push([k * (CURB + 4.6), s * r]);
      }
    }
  }
  const trunks = new THREE.InstancedMesh(geo.trunk, mat.trunk, spots.length);
  const crowns = new THREE.InstancedMesh(geo.crown, mat.crown, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach(([x, z], i) => {
    const s = 0.8 + rng() * 0.5;
    m.makeScale(s, s, s).setPosition(x, 0, z);
    trunks.setMatrixAt(i, m);
    crowns.setMatrixAt(i, m);
  });
  trunks.castShadow = crowns.castShadow = true;
  scene.add(trunks, crowns);
}

function addCars(scene) {
  const bodies = new THREE.InstancedMesh(geo.body, mat.body, MAX_CARS);
  const cabins = new THREE.InstancedMesh(geo.cabin, mat.glass, MAX_CARS);
  for (const im of [bodies, cabins]) {
    im.castShadow = true;
    im.frustumCulled = false;
    im.count = 0;
    scene.add(im);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const color = new THREE.Color();
  return {
    place(i, pose, id) {
      q.setFromAxisAngle(up, pose.heading);
      m.compose(pos.set(pose.x, 0, pose.z), q, one);
      bodies.setMatrixAt(i, m);
      cabins.setMatrixAt(i, m);
      bodies.setColorAt(i, color.set(PAINTS[(Math.imul(id, 2654435761) >>> 0) % PAINTS.length]));
    },
    finish(n) {
      bodies.count = cabins.count = n;
      bodies.instanceMatrix.needsUpdate = cabins.instanceMatrix.needsUpdate = true;
      if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    },
  };
}

function makeAmbulance(scene) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(geo.body, mat.white);
  const stripe = new THREE.Mesh(geo.stripe, mat.red);
  const cabin = new THREE.Mesh(geo.cabin, mat.glass);
  const redLight = new THREE.MeshStandardMaterial({ color: '#ff2222', emissive: '#ff2222' });
  const blueLight = new THREE.MeshStandardMaterial({ color: '#2266ff', emissive: '#2266ff' });
  const l1 = new THREE.Mesh(geo.lightBar, redLight);
  const l2 = new THREE.Mesh(geo.lightBar, blueLight);
  l1.position.set(-0.35, 1.65, -0.2);
  l2.position.set(0.35, 1.65, -0.2);
  body.castShadow = cabin.castShadow = true;
  group.add(body, stripe, cabin, l1, l2);
  group.scale.setScalar(1.15);
  scene.add(group);
  return {
    group,
    flash(on) {
      redLight.emissiveIntensity = on ? 3 : 0.1;
      blueLight.emissiveIntensity = on ? 0.1 : 3;
    },
  };
}

// Two walkers per crossing during the walk phase; while a walk is pending
// they stand waiting at the kerb.
function addPedestrians(scene) {
  const tones = ['#e76f51', '#264653', '#f4a261', '#6d597a', '#2a9d8f', '#e9c46a', '#b5838d', '#457b9d'];
  const mid = (CROSSWALK.near + CROSSWALK.far) / 2;
  const walkers = [];
  DIRS.forEach((d, i) => {
    const u = TRAVEL[d];
    for (const lane of [-0.8, 0.8]) {
      const mesh = new THREE.Mesh(geo.person, new THREE.MeshStandardMaterial({ color: tones[(i * 2 + (lane > 0)) % tones.length], roughness: 0.8 }));
      mesh.castShadow = true;
      mesh.visible = false;
      scene.add(mesh);
      // Crossing runs across the arm, from one kerb to the other.
      const centre = { x: -u.x * (mid + lane), z: -u.z * (mid + lane) };
      const across = { x: u.z !== 0 ? 1 : 0, z: u.x !== 0 ? 1 : 0 };
      const dirSign = lane > 0 ? 1 : -1;
      walkers.push({ mesh, centre, across, dirSign });
    }
  });
  const half = CURB + 1.2;
  return {
    update(signal, progress) {
      const walking = signal.walking;
      const waiting = signal.pedPending;
      for (const w of walkers) {
        w.mesh.visible = walking || waiting;
        if (!w.mesh.visible) continue;
        const t = walking ? -half + 2 * half * Math.min(1, progress) : -half;
        const o = t * w.dirSign;
        w.mesh.position.set(w.centre.x + w.across.x * o, 0.16, w.centre.z + w.across.z * o);
      }
    },
  };
}
