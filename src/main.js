import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { createLongLight } from "./dragons/longLight.js";

const canvas = document.getElementById("stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
camera.position.set(15, 8.5, 22);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 5.6, -1);
controls.enableDamping = true;
controls.minDistance = 8;
controls.maxDistance = 45;
controls.maxPolarAngle = Math.PI * 0.52;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.8;

scene.add(new THREE.HemisphereLight(0xfff1dc, 0x2a3350, 1.15));
const sun = new THREE.DirectionalLight(0xfff4e2, 2.4);
sun.position.set(7, 16, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 40 });
sun.shadow.bias = -0.0005;
scene.add(sun);
const rim = new THREE.DirectionalLight(0x6fb8ff, 0.9);
rim.position.set(-8, 6, -10);
scene.add(rim);

// 地面：一块发光的灵契法阵，加上只显示阴影的接收面。
function ringTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(256, 256, 20, 256, 256, 256);
  grad.addColorStop(0, "rgba(90,200,255,0.30)");
  grad.addColorStop(0.55, "rgba(60,120,220,0.10)");
  grad.addColorStop(1, "rgba(40,80,200,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = "rgba(150,225,255,0.55)";
  g.lineWidth = 2;
  for (const r of [120, 170, 178]) {
    g.beginPath();
    g.arc(256, 256, r, 0, Math.PI * 2);
    g.stroke();
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    g.beginPath();
    g.moveTo(256 + Math.cos(a) * 124, 256 + Math.sin(a) * 124);
    g.lineTo(256 + Math.cos(a) * (i % 2 ? 140 : 166), 256 + Math.sin(a) * (i % 2 ? 140 : 166));
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const ring = new THREE.Mesh(
  new THREE.CircleGeometry(11, 64),
  new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, depthWrite: false }),
);
ring.rotation.x = -Math.PI / 2;
scene.add(ring);
const shadowCatcher = new THREE.Mesh(
  new THREE.CircleGeometry(14, 48),
  new THREE.ShadowMaterial({ opacity: 0.35 }),
);
shadowCatcher.rotation.x = -Math.PI / 2;
shadowCatcher.position.y = 0.01;
shadowCatcher.receiveShadow = true;
scene.add(shadowCatcher);

const dragon = createLongLight();
scene.add(dragon.object);

for (const [key, value] of Object.entries(dragon.info)) {
  const el = document.querySelector(`[data-info="${key}"]`);
  if (el) el.textContent = value;
}

const clock = new THREE.Clock();
let paused = false;
let time = 0;

document.getElementById("btn-roar").addEventListener("click", () => dragon.roar(time));
const spinBtn = document.getElementById("btn-spin");
spinBtn.addEventListener("click", () => {
  controls.autoRotate = !controls.autoRotate;
  spinBtn.setAttribute("aria-pressed", String(controls.autoRotate));
});
document.getElementById("btn-export").addEventListener("click", async () => {
  const { GLTFExporter } = await import("three/addons/GLTFExporter.js");
  const buffer = await new GLTFExporter().parseAsync(dragon.object, { binary: true });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buffer], { type: "model/gltf-binary" }));
  a.download = "long_light.glb";
  a.click();
  URL.revokeObjectURL(a.href);
});

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// 供自动化截图使用：?t=1.2 固定在某一时刻并停止自转。
const fixed = new URLSearchParams(location.search).get("t");
if (fixed !== null) {
  paused = true;
  time = Number(fixed);
  controls.autoRotate = false;
  if (new URLSearchParams(location.search).has("roar")) dragon.roar(time - 0.9);
}

renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  if (!paused) time += dt;
  dragon.update(time);
  ring.rotation.z = time * 0.08;
  controls.update();
  renderer.render(scene, camera);
});

window.__scene = { scene, camera, controls, dragon };
