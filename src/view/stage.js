import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Camera presets. North is up the screen in the default view.
export const CAMERAS = {
  overview: { label: "Bird's-eye", position: [0, 118, 112], target: [0, 0, -4] },
  top: { label: 'Top-down', position: [0, 230, 0.01], target: [0, 0, 0] },
  street: { label: 'Street', position: [0, 6, 48], target: [0, 2, -12] },
};

// One WebGL canvas behind both panels. Each intersection is drawn into its
// panel's rectangle with the same camera, so the views stay in lockstep.
export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setScissorTest(true);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.5, 2000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minDistance = 12;
  controls.maxDistance = 420;

  let flight = null;

  function setCamera(name, { animate = true } = {}) {
    const preset = CAMERAS[name];
    const to = { position: new THREE.Vector3(...preset.position), target: new THREE.Vector3(...preset.target) };
    if (!animate) {
      camera.position.copy(to.position);
      controls.target.copy(to.target);
      controls.update();
      return;
    }
    flight = { from: { position: camera.position.clone(), target: controls.target.clone() }, to, t: 0 };
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
    }
  }

  setCamera('overview', { animate: false });

  return {
    camera,
    controls,
    setCamera,

    render(views, realDt) {
      resize();
      if (flight) {
        flight.t = Math.min(1, flight.t + realDt / 0.9);
        const k = 1 - (1 - flight.t) ** 3;
        camera.position.lerpVectors(flight.from.position, flight.to.position, k);
        controls.target.lerpVectors(flight.from.target, flight.to.target, k);
        if (flight.t === 1) flight = null;
      }
      controls.update();

      const box = canvas.getBoundingClientRect();
      for (const { scene, el } of views) {
        const r = el.getBoundingClientRect();
        const x = r.left - box.left;
        const y = box.bottom - r.bottom;
        if (r.width < 2 || r.height < 2) continue;
        renderer.setViewport(x, y, r.width, r.height);
        renderer.setScissor(x, y, r.width, r.height);
        camera.aspect = r.width / r.height;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      }
    },
  };
}
