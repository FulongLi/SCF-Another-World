import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { SPECIES, STAGES } from "./creatures/species.js";
import { createHatchling } from "./creatures/hatchling.js";

const canvas = document.getElementById("stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
camera.position.set(4.2, 3.4, 9.6);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 1.6, 0);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 5;
controls.maxDistance = 20;
controls.maxPolarAngle = Math.PI * 0.52;
controls.autoRotate = true;
controls.autoRotateSpeed = 1.2;

scene.add(new THREE.HemisphereLight(0xffffff, 0x8f9cc8, 1.5));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(4, 9, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 25 });
scene.add(sun);

// 地面：灵契法阵 + 只显示阴影的接收面
function ringTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(256, 256, 20, 256, 256, 256);
  grad.addColorStop(0, "rgba(120,210,255,0.34)");
  grad.addColorStop(0.55, "rgba(70,130,230,0.12)");
  grad.addColorStop(1, "rgba(40,80,200,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = "rgba(170,230,255,0.6)";
  g.lineWidth = 2;
  for (const r of [120, 170, 178]) {
    g.beginPath();
    g.arc(256, 256, r, 0, Math.PI * 2);
    g.stroke();
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r1 = i % 2 ? 140 : 166;
    g.beginPath();
    g.moveTo(256 + Math.cos(a) * 124, 256 + Math.sin(a) * 124);
    g.lineTo(256 + Math.cos(a) * r1, 256 + Math.sin(a) * r1);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const ring = new THREE.Mesh(
  new THREE.CircleGeometry(4.6, 64),
  new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, depthWrite: false }),
);
ring.rotation.x = -Math.PI / 2;
scene.add(ring);
const shadowCatcher = new THREE.Mesh(
  new THREE.CircleGeometry(6, 48),
  new THREE.ShadowMaterial({ opacity: 0.32 }),
);
shadowCatcher.rotation.x = -Math.PI / 2;
shadowCatcher.position.y = 0.01;
shadowCatcher.receiveShadow = true;
scene.add(shadowCatcher);

/* ---------- 图鉴 ---------- */

const creatures = new Map(SPECIES.map((s) => [s.id, createHatchling(s)]));
let current = null;
let time = 0;
let paused = false;

const $ = (sel) => document.querySelector(sel);
const growInput = $("#grow");

function select(id) {
  if (current) scene.remove(current.object);
  current = creatures.get(id);
  scene.add(current.object);
  current.setGrow(Number(growInput.value));
  const s = current.spec;
  $('[data-info="name"]').textContent = s.name;
  $('[data-info="element"]').textContent = s.element;
  $('[data-info="stage"]').textContent = STAGES[s.stage];
  $('[data-info="trait"]').textContent = s.trait;
  $('[data-info="next"]').textContent = s.evolvesTo ? STAGES[s.stage + 1] : `${STAGES[s.stage + 1]}（制作中）`;
  document.documentElement.style.setProperty("--element", `#${s.body.toString(16).padStart(6, "0")}`);
  for (const b of document.querySelectorAll("#roster button")) {
    b.setAttribute("aria-pressed", String(b.dataset.id === id));
  }
}

const roster = $("#roster");
for (const s of SPECIES) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.id = s.id;
  b.innerHTML = `<i style="background:#${s.body.toString(16).padStart(6, "0")}"></i>${s.element} · ${s.name}`;
  b.addEventListener("click", () => select(s.id));
  roster.append(b);
}

growInput.addEventListener("input", () => current.setGrow(Number(growInput.value)));
$("#btn-hop").addEventListener("click", () => current.hop(time));
const spinBtn = $("#btn-spin");
spinBtn.addEventListener("click", () => {
  controls.autoRotate = !controls.autoRotate;
  spinBtn.setAttribute("aria-pressed", String(controls.autoRotate));
});
$("#btn-export").addEventListener("click", async () => {
  const { GLTFExporter } = await import("three/addons/GLTFExporter.js");
  // 描边是自定义着色器，导出时先摘掉，导完再装回去。
  const outlines = [];
  current.object.traverse((o) => o.userData.outline && outlines.push([o, o.parent]));
  for (const [o, p] of outlines) p.remove(o);
  const buffer = await new GLTFExporter().parseAsync(current.object, { binary: true });
  for (const [o, p] of outlines) p.add(o);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buffer], { type: "model/gltf-binary" }));
  a.download = `${current.spec.id}.glb`;
  a.click();
  URL.revokeObjectURL(a.href);
});

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // 竖屏时加大视角，保证整只灵体都在画面里。
  camera.fov = w < h ? Math.min(32 * (h / w) * 0.75, 62) : 32;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// 供自动化截图使用：?id=lan&t=1.2&grow=1&hop=1
const q = new URLSearchParams(location.search);
if (q.has("grow")) growInput.value = q.get("grow");
select(q.get("id") ?? SPECIES[0].id);
if (q.has("t")) {
  paused = true;
  time = Number(q.get("t"));
  controls.autoRotate = false;
  if (q.has("hop")) current.hop(time - 0.3);
}

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  if (!paused) time += dt;
  current.update(time);
  ring.rotation.z = time * 0.08;
  controls.update();
  renderer.render(scene, camera);
});

window.__scene = { scene, camera, controls, creatures };
