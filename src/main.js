import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { SPECIES, STAGES } from "./creatures/species.js";
import { createHatchling } from "./creatures/hatchling.js";
import { createDrake } from "./creatures/drake.js";
import { createGenerated } from "./creatures/generated.js";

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

// 供自动化截图使用：?id=xi&t=1.2&grow=1&act=0.9（act 为动作已进行的秒数）；
// ?procedural 强制使用手工拼的模型（用来渲染图转 3D 的参考图）。
const q = new URLSearchParams(location.search);
const BUILDERS = { hatchling: createHatchling, drake: createDrake };
const build = (s) => (s.mesh && !(q.has("procedural") && s.model) ? createGenerated(s) : BUILDERS[s.model](s));
const creatures = new Map(SPECIES.map((s) => [s.id, build(s)]));
let current = null;
let time = 0;
let paused = false;
let evolution = null; // 进化演出进行中时的状态

const $ = (sel) => document.querySelector(sel);
const growInput = $("#grow");
const evolveBtn = $("#btn-evolve");
const hex = (n) => `#${n.toString(16).padStart(6, "0")}`;

function refreshEvolve() {
  const s = current.spec;
  const ready = Boolean(s.evolvesTo) && Number(growInput.value) >= 1 && !evolution;
  evolveBtn.disabled = !ready;
  evolveBtn.textContent = s.evolvesTo
    ? ready || evolution
      ? `进化为${STAGES[s.stage + 1]}`
      : "成长度满后可进化"
    : `${STAGES[s.stage + 1]}尚未开放`;
}

function select(id, { keepCamera = false } = {}) {
  if (current) scene.remove(current.object);
  current = creatures.get(id);
  current.object.scale.setScalar(1);
  current.object.rotation.y = 0;
  scene.add(current.object);
  growInput.value = 0;
  current.setGrow(0);
  const s = current.spec;
  $('[data-info="name"]').textContent = s.name;
  $('[data-info="element"]').textContent = s.element;
  $('[data-info="stage"]').textContent = STAGES[s.stage];
  $('[data-info="trait"]').textContent = s.trait;
  $("#card-label").textContent = `灵契图鉴 · 第 ${s.stage + 1} 阶段`;
  $("#btn-act").textContent = s.action;
  document.documentElement.style.setProperty("--element", hex(s.body));
  for (const b of document.querySelectorAll("#roster button")) {
    b.setAttribute("aria-pressed", String(b.dataset.id === id));
  }
  if (!keepCamera) frame(s.view);
  refreshEvolve();
}

// 把镜头对准当前灵体：保持观察方向，只改注视点和距离。
function frame(view) {
  const dir = camera.position.clone().sub(controls.target).normalize();
  // 竖屏时下方有档案卡，把注视点压低一些，让灵体显示在卡片上方。
  const y = camera.aspect < 1 ? view.y - view.dist * 0.1 : view.y;
  controls.target.set(0, y, 0);
  camera.position.copy(controls.target).addScaledVector(dir, view.dist);
}

const roster = $("#roster");
for (const s of SPECIES) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.id = s.id;
  b.dataset.stage = s.stage;
  b.innerHTML = `<i style="background:${hex(s.body)}"></i>${s.element} · ${s.name}<small>${STAGES[s.stage]}</small>`;
  b.addEventListener("click", () => !evolution && select(s.id));
  roster.append(b);
}

/* ---------- 进化演出 ---------- */

const glow = new THREE.Mesh(
  new THREE.SphereGeometry(1, 32, 24),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
);
glow.visible = false;
scene.add(glow);
const flash = $("#flash");
const EVO = { charge: 1.6, total: 3.4 };

function startEvolution() {
  const s = current.spec;
  if (!s.evolvesTo || evolution) return;
  const next = creatures.get(s.evolvesTo).spec;
  evolution = {
    start: time,
    to: s.evolvesTo,
    swapped: false,
    fromView: s.view,
    toView: next.view,
    spin: controls.autoRotate,
  };
  controls.autoRotate = false;
  glow.material.color.set(s.core);
  glow.visible = true;
  refreshEvolve();
}

function updateEvolution() {
  if (!evolution) return;
  const a = time - evolution.start;
  const ease = (x) => x * x * (3 - 2 * x);
  if (a < EVO.charge) {
    // 蓄力：越转越快，光球把它包起来
    const k = ease(a / EVO.charge);
    current.object.rotation.y = k * k * Math.PI * 6;
    current.object.scale.setScalar(1 + Math.sin(a * 22) * 0.03 * k);
    glow.position.set(0, evolution.fromView.y, 0);
    glow.scale.setScalar(0.4 + k * evolution.fromView.y * 1.5);
    glow.material.opacity = k;
    flash.style.opacity = String(Math.max(0, k - 0.75) * 4);
  } else {
    if (!evolution.swapped) {
      evolution.swapped = true;
      select(evolution.to, { keepCamera: true });
    }
    // 绽放：光球炸开散去，新形态从小弹到正常大小
    const k = Math.min((a - EVO.charge) / (EVO.total - EVO.charge), 1);
    const pop = 1 + Math.sin(Math.min(k * 2.2, 1) * Math.PI) * 0.12;
    current.object.scale.setScalar((0.55 + 0.45 * ease(Math.min(k * 2.2, 1))) * pop);
    const view = {
      y: THREE.MathUtils.lerp(evolution.fromView.y, evolution.toView.y, ease(k)),
      dist: THREE.MathUtils.lerp(evolution.fromView.dist, evolution.toView.dist, ease(k)),
    };
    frame(view);
    glow.position.set(0, view.y, 0);
    glow.scale.setScalar(evolution.toView.y * (1.5 + k * 3));
    glow.material.opacity = Math.max(0, 1 - k * 1.8);
    flash.style.opacity = String(Math.max(0, 1 - k * 2.5));
    if (k >= 1) {
      glow.visible = false;
      flash.style.opacity = "0";
      controls.autoRotate = evolution.spin;
      evolution = null;
      current.object.scale.setScalar(1);
      current.act(time);
      refreshEvolve();
    }
  }
}

evolveBtn.addEventListener("click", startEvolution);
growInput.addEventListener("input", refreshEvolve);
growInput.addEventListener("input", () => current.setGrow(Number(growInput.value)));
$("#btn-act").addEventListener("click", () => !evolution && current.act(time));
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
window.addEventListener("resize", () => {
  resize();
  if (current && !evolution) frame(current.spec.view);
});
resize();

select(q.get("id") ?? SPECIES[0].id);
if (q.has("grow")) {
  growInput.value = q.get("grow");
  current.setGrow(Number(growInput.value));
  refreshEvolve();
}
if (q.has("t")) {
  paused = true;
  time = Number(q.get("t"));
  controls.autoRotate = false;
  if (q.has("act")) current.act(time - Number(q.get("act")));
}

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  if (!paused) time += dt;
  current.update(time);
  updateEvolution();
  ring.rotation.z = time * 0.08;
  controls.update();
  renderer.render(scene, camera);
});

window.__scene = {
  scene,
  camera,
  controls,
  creatures,
  frame,
  ready: Promise.all([...creatures.values()].map((c) => c.ready)),
};
