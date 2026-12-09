import * as THREE from "three";
import { toon, part, ellipsoid, teardrop, horn, slab, facePatch, taperTube } from "./toon.js";
import { buildTailTip } from "./hatchling.js";

/*
 * 少龙 —— 第二阶段，双足翼龙体型。
 *
 * 从雏灵延续下来的特征：配色、奶白角、头顶火苗、尾梢小太阳、额头的灵契核心。
 * 新长出来的：脖子、吻部和下颌、能张开的大翅膀、胸口第二颗核心、第一个属性招式（炎息）。
 */

const INK = "#35203a";

function drawEyes(spec, closed) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d");
  const eyeY = 256;
  [215, 809].forEach((ex, k) => {
    const dir = k === 0 ? 1 : -1; // 眼睑向脸中间压低
    if (closed) {
      g.strokeStyle = INK;
      g.lineWidth = 16;
      g.lineCap = "round";
      g.beginPath();
      g.arc(ex, eyeY + 60, 80, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
      return;
    }
    g.save();
    // 用一条斜线切掉眼睛上缘，眼神比雏灵更锐利。
    g.beginPath();
    g.moveTo(ex - 140, eyeY - 62 - dir * 46);
    g.lineTo(ex + 140, eyeY - 62 + dir * 46);
    g.lineTo(ex + 140, eyeY + 200);
    g.lineTo(ex - 140, eyeY + 200);
    g.closePath();
    g.clip();
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(ex, eyeY, 96, 124, 0, 0, Math.PI * 2);
    g.fill();
    const iris = g.createLinearGradient(0, eyeY - 100, 0, eyeY + 115);
    iris.addColorStop(0, INK);
    iris.addColorStop(0.4, spec.irisDark);
    iris.addColorStop(1, spec.iris);
    g.fillStyle = iris;
    g.beginPath();
    g.ellipse(ex, eyeY + 8, 78, 104, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(ex, eyeY + 14, 22, 50, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.ellipse(ex - 34, eyeY - 22, 26, 30, -0.3, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(ex + 36, eyeY + 60, 12, 14, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    // 眼睑线
    g.strokeStyle = INK;
    g.lineWidth = 18;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(ex - 104, eyeY - 62 - dir * 34);
    g.lineTo(ex + 104, eyeY - 62 + dir * 34);
    g.stroke();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const WING = [
  [0, 0.1], [0.35, 1.2], [1.3, 2.2], [3.1, 2.6], [2.25, 1.5], [3.2, 1.0],
  [2.0, 0.55], [2.5, -0.35], [1.3, -0.15], [1.3, -1.05], [0.35, -0.45],
];

function buildWing(spec, side) {
  const g = new THREE.Group();
  g.add(part(slab(WING, 0.08), toon(spec.accent)));
  // 内侧一层较亮的翼膜
  const inner = slab(WING.map(([x, y]) => [x * 0.74 + 0.28, y * 0.74 + 0.12]), 0.1);
  g.add(part(inner, toon(spec.accent2), { outline: false }));
  const claw = part(horn(0.1, 0.4), toon(spec.horn));
  claw.position.set(1.25, 2.05, 0);
  claw.rotation.z = 0.5;
  g.add(claw);
  g.scale.x = side;
  return g;
}

export function createDrake(spec) {
  const root = new THREE.Group();
  root.name = spec.id;
  const rig = new THREE.Group();
  root.add(rig);

  const skin = toon(spec.body);
  const pale = toon(spec.belly);
  const dark = toon(spec.accent);
  const bone = toon(spec.horn);
  const fire = toon(0xff9a2e, { emissive: 0xff5a00, emissiveIntensity: 0.7 });
  const fireCore = toon(0xffe27a, { emissive: 0xffc02e, emissiveIntensity: 1.0 });

  /* 躯干 */
  const torsoG = new THREE.Group();
  torsoG.position.set(0, 1.95, 0);
  torsoG.rotation.x = 0.22;
  rig.add(torsoG);
  torsoG.add(part(ellipsoid(0.84, 1.02, 0.8), skin));
  const belly = part(ellipsoid(0.6, 0.82, 0.42), pale, { outline: false });
  belly.position.set(0, -0.08, 0.44);
  torsoG.add(belly);
  for (let i = 0; i < 4; i++) {
    const a = 0.55 + i * 0.5;
    const spike = part(horn(0.15, 0.42 - i * 0.04), dark);
    spike.position.set(0, Math.cos(a) * 0.98, -Math.sin(a) * 0.77);
    spike.rotation.x = -a;
    torsoG.add(spike);
  }

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: spec.core,
    emissiveIntensity: 1.5,
    roughness: 0.25,
  });
  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), coreMat);
  chestCore.scale.set(0.85, 1.25, 0.5);
  chestCore.position.set(0, 0.42, 0.8);
  chestCore.rotation.x = -0.35;
  torsoG.add(chestCore);

  /* 腿 */
  const legs = [1, -1].map((s) => {
    const g = new THREE.Group();
    g.position.set(0.56 * s, 1.3, 0.05);
    const thigh = part(ellipsoid(0.42, 0.62, 0.5), skin);
    thigh.position.set(0, -0.15, 0.02);
    thigh.rotation.x = -0.35;
    const shin = part(ellipsoid(0.22, 0.5, 0.24), skin);
    shin.position.set(0.02 * s, -0.75, -0.14);
    shin.rotation.x = 0.45;
    const foot = part(ellipsoid(0.32, 0.2, 0.52), skin);
    foot.position.set(0.04 * s, -1.1, 0.2);
    foot.rotation.y = 0.2 * s;
    for (let i = -1; i <= 1; i++) {
      const toe = part(horn(0.09, 0.26), bone);
      toe.position.set(i * 0.18, -0.04, 0.42 - Math.abs(i) * 0.06);
      toe.rotation.x = Math.PI / 2 + 0.15;
      foot.add(toe);
    }
    g.add(thigh, shin, foot);
    rig.add(g);
    return g;
  });

  /* 手臂 */
  const arms = [1, -1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.76 * s, 0.42, 0.28);
    const upper = part(ellipsoid(0.2, 0.4, 0.2), skin);
    upper.position.y = -0.3;
    const elbow = new THREE.Group();
    elbow.position.y = -0.62;
    elbow.rotation.x = -1.05;
    const fore = part(ellipsoid(0.17, 0.34, 0.17), skin);
    fore.position.y = -0.26;
    const hand = part(ellipsoid(0.2, 0.2, 0.2), skin);
    hand.position.y = -0.58;
    for (let i = -1; i <= 1; i++) {
      const claw = part(horn(0.06, 0.22), bone);
      claw.position.set(i * 0.11, -0.74, 0.04);
      claw.rotation.x = Math.PI - 0.3;
      elbow.add(claw);
    }
    elbow.add(fore, hand);
    pivot.add(upper, elbow);
    pivot.rotation.set(-0.25, 0, 0.38 * s);
    torsoG.add(pivot);
    return { pivot, elbow, side: s };
  });

  /* 翅膀 */
  const wings = [1, -1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.38 * s, 0.5, -0.62);
    pivot.add(buildWing(spec, s));
    torsoG.add(pivot);
    return { pivot, side: s };
  });

  /* 尾巴 */
  const tailG = new THREE.Group();
  tailG.position.set(0, 1.45, -0.5);
  rig.add(tailG);
  const tailPoint = (s, out) =>
    out.set(0, -0.85 * Math.sin(s * Math.PI) + 1.15 * s * s, -2.7 * Math.sin(s * 1.3));
  const tailRadius = (s) => THREE.MathUtils.lerp(0.56, 0.13, s);
  tailG.add(part(taperTube(tailPoint, tailRadius, 40), skin));
  const tipPos = tailPoint(1, new THREE.Vector3());
  const tailEnd = part(ellipsoid(0.13, 0.13, 0.13), skin);
  tailEnd.position.copy(tipPos);
  tailG.add(tailEnd);
  const tailTip = buildTailTip(spec);
  tailTip.position.copy(tipPos);
  tailTip.scale.setScalar(1.4);
  tailG.add(tailTip);

  /* 脖子和头 */
  const neckG = new THREE.Group();
  neckG.position.set(0, 2.55, 0.32);
  rig.add(neckG);
  const neckPoint = (s, out) => out.set(0, 1.3 * s, 0.4 * s - 0.24 * Math.sin(Math.PI * s));
  neckG.add(part(taperTube(neckPoint, (s) => THREE.MathUtils.lerp(0.5, 0.37, s)), skin));
  const throat = (s, out) => neckPoint(s, out).add(new THREE.Vector3(0, 0, 0.24));
  neckG.add(
    part(taperTube(throat, (s) => THREE.MathUtils.lerp(0.3, 0.2, s)), pale, { outline: false }),
  );

  const headG = new THREE.Group();
  headG.position.set(0, 1.55, 0.5);
  neckG.add(headG);
  const skull = new THREE.Vector3(0.76, 0.7, 0.76);
  headG.add(part(ellipsoid(skull.x, skull.y, skull.z), skin));
  const snout = part(ellipsoid(0.4, 0.3, 0.52), skin);
  snout.position.set(0, -0.16, 0.6);
  headG.add(snout);
  for (const s of [-1, 1]) {
    const nostril = new THREE.Mesh(ellipsoid(0.035, 0.05, 0.03), new THREE.MeshBasicMaterial({ color: INK }));
    nostril.position.set(0.12 * s, 0.0, 1.08);
    headG.add(nostril);
  }
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.3, 0.2);
  const jawMesh = part(ellipsoid(0.34, 0.15, 0.46), pale);
  jawMesh.position.set(0, -0.06, 0.36);
  jaw.add(jawMesh);
  headG.add(jaw);
  for (const s of [-1, 1]) {
    const fang = part(horn(0.055, 0.2), bone, { outline: false });
    fang.position.set(0.22 * s, -0.33, 0.9);
    fang.rotation.x = Math.PI;
    headG.add(fang);
  }

  const eyesOpen = drawEyes(spec, false);
  const eyesClosed = drawEyes(spec, true);
  const eyeMat = new THREE.MeshBasicMaterial({ map: eyesOpen, transparent: true, depthWrite: false });
  const eyes = new THREE.Mesh(facePatch(2.1, 0.95), eyeMat);
  eyes.scale.copy(skull);
  eyes.rotation.x = -0.3;
  headG.add(eyes);

  const horns = [1, -1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.42 * s, 0.5, -0.15);
    pivot.rotation.set(-0.55, 0, -0.38 * s);
    pivot.add(part(horn(0.2, 1.1, 0.42), bone));
    headG.add(pivot);
    const cheek = part(horn(0.12, 0.46), dark);
    cheek.position.set(0.66 * s, -0.12, -0.1);
    cheek.rotation.set(-0.5, 0, -1.25 * s);
    headG.add(cheek);
    return pivot;
  });

  // 火苗冠：从头顶沿后脑一路排下去
  const crest = [
    [0.72, -0.2, 0.66, 0.02],
    [0.56, -0.9, 0.5, -0.4],
    [0.42, -1.45, 0.2, -0.68],
  ].map(([len, rx, y, z]) => {
    const f = part(teardrop(len * 0.36, len, 0.65), fire);
    f.position.set(0, y, z);
    f.rotation.x = rx;
    headG.add(f);
    return f;
  });

  const headCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), coreMat);
  headCore.scale.set(0.85, 1.25, 0.5);
  headCore.position.set(0, 0.36, 0.67);
  headCore.rotation.x = -0.75;
  headG.add(headCore);

  /* 炎息：从嘴里喷出的一串火团 */
  const breathG = new THREE.Group();
  breathG.position.set(0, -0.34, 1.05);
  breathG.rotation.x = Math.PI / 2 + 0.12;
  headG.add(breathG);
  const puffs = Array.from({ length: 8 }, (_, i) => {
    const m = part(teardrop(0.3, 0.8), i % 2 ? fireCore : fire, { outline: false });
    m.castShadow = false;
    m.visible = false;
    breathG.add(m);
    return m;
  });

  /* ---------- 动画 ---------- */

  const state = { grow: 0, actStart: -10, blinkAt: 1.5 + Math.random() * 2 };
  const ACT = 1.8;

  function update(t) {
    const g = state.grow;
    root.scale.setScalar(1 + g * 0.15);

    const age = t - state.actStart;
    const acting = age >= 0 && age < ACT;
    // 0→1→0：先吸气后仰，再向前喷
    const windup = acting ? Math.sin(Math.min(age / 0.45, 1) * Math.PI) : 0;
    const blast = acting && age > 0.4 ? Math.sin(((age - 0.4) / (ACT - 0.4)) * Math.PI) : 0;

    const breathe = Math.sin(t * 2.0);
    const sy = 1 + breathe * 0.015;
    rig.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));

    torsoG.rotation.x = 0.22 - windup * 0.12 + blast * 0.14;
    neckG.rotation.x = Math.sin(t * 1.0) * 0.04 - windup * 0.3 + blast * 0.32;
    neckG.rotation.z = Math.sin(t * 0.7) * 0.05 * (1 - blast);
    headG.rotation.x = Math.sin(t * 2.0 + 0.8) * 0.03 + windup * 0.15 - blast * 0.1;
    jaw.rotation.x = 0.04 + blast * 0.6;

    const flap = Math.sin(t * 2.6);
    for (const { pivot, side } of wings) {
      pivot.rotation.z = side * (0.1 + flap * 0.1 + blast * 0.28);
      pivot.rotation.y = -side * (0.42 - blast * 0.22);
      pivot.scale.setScalar(0.82 + g * 0.2);
    }
    for (const { pivot, elbow, side } of arms) {
      pivot.rotation.z = side * (0.38 + breathe * 0.03 + blast * 0.3);
      pivot.rotation.x = -0.25 - blast * 0.35;
      elbow.rotation.x = -1.05 + breathe * 0.04;
    }
    horns.forEach((h) => h.scale.setScalar(1 + g * 0.25));
    tailG.rotation.y = Math.sin(t * 1.6) * 0.16;
    tailTip.rotation.y = t * 0.8;

    crest.forEach((f, i) => {
      const k = 1 + Math.sin(t * 11 + i * 1.7) * 0.07 + blast * 0.35;
      f.scale.set(2 - k, k, 2 - k);
    });

    puffs.forEach((m, i) => {
      const p = acting ? ((age - 0.45 - i * 0.07) / 0.55) % 1.0 : -1;
      const live = acting && age - 0.45 - i * 0.07 > 0 && age < ACT - 0.15;
      m.visible = live;
      if (!live) return;
      const size = Math.sin(p * Math.PI) * (0.5 + p * 1.5);
      m.position.set(Math.sin(i * 2.4) * 0.18 * p, p * 2.4, Math.cos(i * 1.9) * 0.18 * p);
      m.scale.setScalar(Math.max(size, 0.001));
    });

    if (t > state.blinkAt) {
      eyeMat.map = eyesClosed;
      if (t > state.blinkAt + 0.13) {
        eyeMat.map = eyesOpen;
        state.blinkAt = t + 2 + Math.random() * 3;
      }
    } else eyeMat.map = eyesOpen;

    coreMat.emissiveIntensity = 1.3 + Math.sin(t * 2.0) * 0.5 + blast * 2.5;
  }

  return {
    object: root,
    spec,
    update,
    act(t) {
      state.actStart = t;
    },
    setGrow(v) {
      state.grow = THREE.MathUtils.clamp(v, 0, 1);
    },
  };
}
