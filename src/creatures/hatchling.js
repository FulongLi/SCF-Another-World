import * as THREE from "three";
import { toon, part, ellipsoid, teardrop, horn, slab, facePatch, taperTube } from "./toon.js";

/*
 * 雏灵 —— 所有属性共用的幼年期基础模型。
 *
 * 一个基础身体 + 属性配色 + 属性配件（角、耳、翅、尾梢）。
 * 额头的菱形“灵契核心”是本系列所有灵体共有的标记。
 * grow（0–1）表示这一阶段内的成长度：身体变大、头身比变小、角翼尾变长。
 */

const INK = "#35203a";

function drawFace(spec, closed) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 640;
  const g = c.getContext("2d");
  const eyeY = 300;
  for (const ex of [292, 732]) {
    if (closed) {
      g.strokeStyle = INK;
      g.lineWidth = 16;
      g.lineCap = "round";
      g.beginPath();
      g.arc(ex, eyeY + 50, 78, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
      continue;
    }
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(ex, eyeY, 92, 128, 0, 0, Math.PI * 2);
    g.fill();
    const iris = g.createLinearGradient(0, eyeY - 110, 0, eyeY + 120);
    iris.addColorStop(0, INK);
    iris.addColorStop(0.45, spec.irisDark);
    iris.addColorStop(1, spec.iris);
    g.fillStyle = iris;
    g.beginPath();
    g.ellipse(ex, eyeY + 8, 74, 108, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.ellipse(ex - 30, eyeY - 58, 32, 38, -0.3, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(ex + 34, eyeY + 56, 14, 16, 0, 0, Math.PI * 2);
    g.fill();
  }
  // 腮红
  for (const bx of [150, 874]) {
    const blush = g.createRadialGradient(bx, 452, 4, bx, 452, 78);
    blush.addColorStop(0, "rgba(255,110,130,0.55)");
    blush.addColorStop(1, "rgba(255,110,130,0)");
    g.fillStyle = blush;
    g.fillRect(bx - 90, 372, 180, 160);
  }
  // 鼻孔
  g.fillStyle = INK;
  for (const nx of [492, 532]) {
    g.beginPath();
    g.ellipse(nx, 418, 5, 8, 0, 0, Math.PI * 2);
    g.fill();
  }
  // 嘴和一颗小尖牙
  g.strokeStyle = INK;
  g.lineWidth = 11;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(450, 470);
  g.quadraticCurveTo(482, 512, 512, 474);
  g.quadraticCurveTo(542, 512, 574, 470);
  g.stroke();
  g.fillStyle = "#ffffff";
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(548, 492);
  g.lineTo(560, 522);
  g.lineTo(572, 478);
  g.closePath();
  g.fill();
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/* ---------- 属性配件 ---------- */

const WING_SHAPES = {
  bat: [[0, 0.15], [0.3, 0.95], [1.45, 1.2], [0.9, 0.5], [1.45, 0.2], [0.75, -0.02], [1.0, -0.65], [0.35, -0.28], [0.05, -0.4]],
  fin: [[0, 0.15], [0.45, 0.7], [1.05, 0.6], [1.15, 0.1], [0.8, -0.3], [0.3, -0.38]],
  bolt: [[0, 0.15], [0.4, 0.75], [1.2, 0.95], [0.8, 0.4], [1.1, 0.25], [0.65, -0.05], [0.8, -0.35], [0.15, -0.3]],
};

function buildWing(spec, side) {
  const pivot = new THREE.Group();
  if (spec.wing === "feather") {
    [[0.95, 0.55, 0.2], [1.1, 0.15, 0.24], [0.9, -0.2, 0.2]].forEach(([len, lift, w], i) => {
      const f = part(teardrop(w, len, 0.3), toon(i === 1 ? spec.accent : spec.accent2));
      f.rotation.z = -Math.PI / 2 + lift;
      f.position.set(0.05, i * -0.02, i * 0.02);
      pivot.add(f);
    });
  } else {
    const curved = spec.wing !== "bolt";
    const w = part(slab(WING_SHAPES[spec.wing], 0.07, curved), toon(spec.accent));
    pivot.add(w);
  }
  pivot.scale.x = side;
  return pivot;
}

function buildHeadGear(spec, side) {
  const g = new THREE.Group();
  if (spec.gear === "horn") {
    g.add(part(horn(0.2, 0.62, 0.12), toon(spec.horn)));
  } else if (spec.gear === "fin") {
    const f = part(
      slab([[0, -0.2], [0.15, 0.5], [0.75, 0.75], [0.6, 0.25], [0.85, 0.05], [0.5, -0.15], [0.55, -0.4], [0.1, -0.35]], 0.07),
      toon(spec.accent),
    );
    f.rotation.y = -0.5;
    g.add(f);
  } else if (spec.gear === "feather") {
    [[0.85, 0.0, spec.accent], [0.65, 0.55, spec.accent2]].forEach(([len, tilt, color]) => {
      const f = part(teardrop(0.2, len, 0.32), toon(color));
      f.rotation.z = -tilt;
      g.add(f);
    });
  } else if (spec.gear === "bolt") {
    const b = part(
      slab([[-0.12, 0], [0.16, 0], [0.28, 0.38], [0.1, 0.36], [0.3, 0.95], [-0.12, 0.5], [0.06, 0.5]], 0.09, false),
      toon(spec.horn),
    );
    g.add(b);
  }
  g.scale.x = side;
  return g;
}

export function buildTailTip(spec) {
  const g = new THREE.Group();
  if (spec.tail === "sun") {
    // 一颗发光的小太阳：光球 + 一圈短芒
    const glow = { emissive: 0xff8a1e, emissiveIntensity: 0.9 };
    const orb = part(ellipsoid(0.27, 0.27, 0.27), toon(0xffd35a, glow));
    orb.position.y = 0.2;
    g.add(orb);
    const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]];
    for (const d of dirs) {
      const ray = part(horn(0.12, 0.3), toon(0xff9a2e, glow), { outline: false });
      const v = new THREE.Vector3(...d);
      ray.position.copy(v).multiplyScalar(0.22).add(orb.position);
      ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      g.add(ray);
    }
    g.userData.flame = true;
  } else if (spec.tail === "fin") {
    for (const s of [-1, 1]) {
      const f = part(teardrop(0.26, 0.8, 0.28), toon(spec.accent));
      f.rotation.z = s * 0.75;
      g.add(f);
    }
  } else if (spec.tail === "feather") {
    [-0.6, 0, 0.6].forEach((a, i) => {
      const f = part(teardrop(0.19, i === 1 ? 0.9 : 0.7, 0.3), toon(i === 1 ? spec.accent : spec.accent2));
      f.rotation.z = a;
      g.add(f);
    });
  } else if (spec.tail === "bolt") {
    const b = part(
      slab([[-0.14, 0], [0.14, 0], [0.34, 0.42], [0.12, 0.4], [0.36, 1.0], [-0.3, 0.45], [-0.04, 0.48]], 0.1, false),
      toon(spec.horn),
    );
    g.add(b);
  }
  return g;
}

/* ---------- 基础身体 ---------- */

export function createHatchling(spec) {
  const root = new THREE.Group();
  root.name = spec.id;
  const rig = new THREE.Group(); // 负责弹跳和挤压拉伸
  root.add(rig);

  const skin = toon(spec.body);
  const pale = toon(spec.belly);
  const dark = toon(spec.accent);

  // 身体
  const bodyG = new THREE.Group();
  rig.add(bodyG);
  const body = part(ellipsoid(0.8, 0.82, 0.74), skin);
  body.position.y = 0.92;
  bodyG.add(body);
  const belly = part(ellipsoid(0.56, 0.6, 0.4), pale, { outline: false });
  belly.position.set(0, 0.86, 0.4);
  bodyG.add(belly);

  // 脚
  const feet = [1, -1].map((s) => {
    const foot = part(ellipsoid(0.33, 0.24, 0.46), skin);
    foot.position.set(0.44 * s, 0.24, 0.3);
    foot.rotation.y = 0.25 * s;
    for (let i = -1; i <= 1; i++) {
      const toe = part(ellipsoid(0.085, 0.075, 0.09), toon(0xfff3dc), { outline: false });
      toe.position.set(i * 0.17, -0.03, 0.42 - Math.abs(i) * 0.05);
      foot.add(toe);
    }
    bodyG.add(foot);
    return foot;
  });

  // 小短手
  const arms = [1, -1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.66 * s, 1.18, 0.28);
    const arm = part(ellipsoid(0.19, 0.34, 0.19), skin);
    arm.position.y = -0.24;
    pivot.add(arm);
    pivot.rotation.set(-0.5, 0, 0.55 * s);
    bodyG.add(pivot);
    return { pivot, side: s };
  });

  // 尾巴：一串逐渐变小的球，尾梢挂属性配件
  const tailG = new THREE.Group();
  tailG.position.set(0, 0.6, -0.55);
  bodyG.add(tailG);
  const tailPoint = (s, out) =>
    out.set(0, -0.12 * Math.sin(s * Math.PI) + 0.75 * s * s, -1.15 * Math.sin(s * 1.45));
  const tailRadius = (s) => THREE.MathUtils.lerp(0.42, 0.13, s);
  tailG.add(part(taperTube(tailPoint, tailRadius), skin));
  const tipPos = tailPoint(1, new THREE.Vector3());
  const tailEnd = part(ellipsoid(0.13, 0.13, 0.13), skin);
  tailEnd.position.copy(tipPos);
  tailG.add(tailEnd);
  const tailTip = buildTailTip(spec);
  tailTip.position.copy(tipPos);
  tailTip.rotation.x = -0.5;
  tailG.add(tailTip);

  // 背上的小刺
  for (let i = 0; i < 3; i++) {
    const spike = part(horn(0.13, 0.3), dark);
    const a = 0.25 + i * 0.5;
    spike.position.set(0, 0.92 + Math.cos(a) * 0.8, -Math.sin(a) * 0.72);
    spike.rotation.x = -a;
    bodyG.add(spike);
  }

  // 翅膀
  const wings = [1, -1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.5 * s, 1.4, -0.45);
    pivot.rotation.y = -0.45 * s;
    const wing = buildWing(spec, s);
    pivot.add(wing);
    bodyG.add(pivot);
    return { pivot, side: s };
  });

  // 头
  const headG = new THREE.Group();
  headG.position.set(0, 2.08, 0.12);
  rig.add(headG);
  const headScale = new THREE.Vector3(1.08, 0.96, 1.0);
  headG.add(part(ellipsoid(headScale.x, headScale.y, headScale.z), skin));

  const faceOpen = drawFace(spec, false);
  const faceClosed = drawFace(spec, true);
  const faceMat = new THREE.MeshBasicMaterial({ map: faceOpen, transparent: true, depthWrite: false });
  const face = new THREE.Mesh(facePatch(1.9, 1.2), faceMat);
  face.scale.copy(headScale);
  face.rotation.x = 0.16;
  headG.add(face);

  const gear = [1, -1].map((s) => {
    const pivot = new THREE.Group();
    const a = spec.gear === "fin" ? 1.25 : 0.62;
    pivot.position.set(Math.sin(a) * headScale.x * 0.93 * s, Math.cos(a) * headScale.y * 0.93, -0.12);
    pivot.rotation.z = -(spec.gear === "fin" ? 0.5 : a * 0.85) * s;
    pivot.rotation.x = -0.15;
    pivot.add(buildHeadGear(spec, s));
    headG.add(pivot);
    return { pivot, side: s, rest: pivot.rotation.z };
  });

  // 额头的灵契核心
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: spec.core,
    emissiveIntensity: 1.5,
    roughness: 0.25,
  });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), coreMat);
  core.scale.set(0.85, 1.25, 0.5);
  core.position.set(0, 0.62, 0.8);
  core.rotation.x = -0.6;
  headG.add(core);

  // 头顶一小撮
  const tuft =
    spec.element === "炎"
      ? part(teardrop(0.2, 0.55, 0.7), toon(0xff9a2e, { emissive: 0xff5a00, emissiveIntensity: 0.6 }))
      : part(teardrop(0.16, 0.42, 0.6), dark);
  tuft.position.set(0, headScale.y * 0.96, 0.05);
  tuft.rotation.x = -0.35;
  headG.add(tuft);

  /* ---------- 动画 ---------- */

  const state = { grow: 0, hopStart: -10, blinkAt: 1.5 + Math.random() * 2 };

  function update(t) {
    const g = state.grow;
    root.scale.setScalar(1 + g * 0.2);
    headG.scale.setScalar(1 - g * 0.13);
    bodyG.scale.set(1 + g * 0.06, 1 + g * 0.16, 1 + g * 0.06);
    headG.position.y = 2.08 + g * 0.22;
    tailG.scale.setScalar(1 + g * 0.35);

    // 待机：呼吸式的挤压拉伸
    const breathe = Math.sin(t * 2.4);
    let sy = 1 + breathe * 0.025;
    let y = 0;

    // 开心地跳两下
    const hopAge = t - state.hopStart;
    let joy = 0;
    if (hopAge >= 0 && hopAge < 1.3) {
      const phase = (hopAge / 0.65) % 1;
      const h = Math.sin(phase * Math.PI);
      y = h * 0.75;
      sy = 1 + (h - 0.35) * 0.16;
      joy = 1;
    }
    rig.position.y = y;
    rig.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));

    headG.rotation.z = Math.sin(t * 1.1) * 0.05;
    headG.rotation.x = Math.sin(t * 2.4 + 0.8) * 0.02 - joy * 0.12;

    const flap = Math.sin(t * (joy ? 22 : 7));
    for (const { pivot, side } of wings) {
      pivot.rotation.z = side * (0.15 + flap * (joy ? 0.45 : 0.16));
      pivot.scale.setScalar(1.3 + g * 0.2);
    }
    for (const { pivot, side, rest } of gear) {
      pivot.rotation.z = rest + side * Math.sin(t * 2.4 + 1) * 0.04;
      pivot.scale.setScalar(1 + g * 0.55);
    }
    for (const { pivot, side } of arms) {
      pivot.rotation.z = side * (0.55 + Math.sin(t * 2.4) * 0.05 + joy * 1.3);
      pivot.rotation.x = -0.5 - joy * 0.4;
    }
    tailG.rotation.y = Math.sin(t * (joy ? 9 : 2.2)) * (joy ? 0.35 : 0.2);
    if (tailTip.userData.flame) {
      tailTip.scale.setScalar(1 + Math.sin(t * 5) * 0.06);
      tailTip.rotation.y = t * 0.8;
    }

    // 眨眼
    if (t > state.blinkAt) {
      faceMat.map = faceClosed;
      if (t > state.blinkAt + 0.13) {
        faceMat.map = faceOpen;
        state.blinkAt = t + 2 + Math.random() * 3;
      }
    }
    if (joy) faceMat.map = faceClosed;
    else if (t < state.blinkAt) faceMat.map = faceOpen;

    coreMat.emissiveIntensity = 1.3 + Math.sin(t * 2.4) * 0.5 + joy * 1.5;
  }

  return {
    object: root,
    spec,
    update,
    act(t) {
      state.hopStart = t;
    },
    setGrow(v) {
      state.grow = THREE.MathUtils.clamp(v, 0, 1);
    },
  };
}
