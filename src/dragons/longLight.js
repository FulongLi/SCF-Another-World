import * as THREE from "three";

/*
 * 赤曦（暂定名）—— 炎属性 · 双足翼龙 · 少龙阶段
 *
 * 依据原创设定图 assets/concept/long_light.jpg 用代码搭建的风格化低面数模型。
 * 取自设定图的特征：红白分节的甲壳、金色腹鳞、橙色翼膜配白色指骨、细长的红色尾梢。
 * 新增的自有设计：胸口的“灵契核心”（会随呼吸发光）和扇形头冠。
 *
 * 骨骼约定：每一节是一个 Group，骨的方向是本地 +y，腹面朝本地 +z，弯曲绕本地 x 轴。
 * 整条龙面朝世界 +z。
 */

const C = {
  red: new THREE.Color(0xd3271d),
  white: new THREE.Color(0xf1eee6),
  gold: new THREE.Color(0xe7a23a),
  membrane: new THREE.Color(0xf27c22),
  claw: new THREE.Color(0xf3dfb4),
};

const bodyMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.55,
  metalness: 0.08,
});
const membraneMat = new THREE.MeshStandardMaterial({
  color: C.membrane,
  emissive: 0xc24a08,
  emissiveIntensity: 0.55,
  flatShading: true,
  roughness: 0.7,
  side: THREE.DoubleSide,
});
const coreMat = new THREE.MeshStandardMaterial({
  color: 0x9ff4ff,
  emissive: 0x35d6ff,
  emissiveIntensity: 1.6,
  roughness: 0.2,
});
const eyeMat = new THREE.MeshStandardMaterial({
  color: 0xfff3a0,
  emissive: 0xffc400,
  emissiveIntensity: 1.4,
});

/* 给几何体上色：腹面（本地 +z 一侧）用 belly，其余用 dorsal。 */
function paint(geo, dorsal, belly = null, split = 0.35) {
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  geo.computeBoundingBox();
  const zMax = Math.max(Math.abs(geo.boundingBox.max.z), 1e-6);
  for (let i = 0; i < pos.count; i++) {
    const c = belly && pos.getZ(i) / zMax > split ? belly : dorsal;
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

function mesh(geo, mat = bodyMat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

/* 一节骨：底部在原点、沿 +y 伸出的锥台，底部带一个关节球。 */
function bone(r0, r1, len, dorsal, belly = null, radial = 8) {
  const g = new THREE.Group();
  const cyl = new THREE.CylinderGeometry(r1, r0, len, radial, 1);
  cyl.translate(0, len / 2, 0);
  g.add(mesh(paint(cyl, dorsal, belly)));
  const joint = new THREE.IcosahedronGeometry(r0 * 1.04, 1);
  g.add(mesh(paint(joint, dorsal, belly)));
  g.userData.len = len;
  return g;
}

/* 把 child 接在 parent 这节骨的末端。 */
function attach(parent, child, rx = 0, rz = 0) {
  child.position.y = parent.userData.len ?? 0;
  child.rotation.x = rx;
  child.rotation.z = rz;
  parent.add(child);
  return child;
}

function cone(r, h, color, radial = 6) {
  const geo = new THREE.ConeGeometry(r, h, radial);
  geo.translate(0, h / 2, 0);
  return mesh(paint(geo, color));
}

function blob(r, sx, sy, sz, dorsal, belly = null) {
  const geo = new THREE.IcosahedronGeometry(r, 1);
  geo.scale(sx, sy, sz);
  return mesh(paint(geo, dorsal, belly));
}

/* ---------- 翅膀 ---------- */

function buildWing(side) {
  const wing = new THREE.Group();
  // 翼面在本地 XY 平面内：x 向外，y 向上。
  const shoulder = new THREE.Vector2(0, 0);
  const elbow = new THREE.Vector2(1.5, 1.5);
  const wrist = new THREE.Vector2(3.1, 2.5);
  const tips = [
    new THREE.Vector2(5.6, 5.6),
    new THREE.Vector2(7.6, 3.4),
    new THREE.Vector2(7.2, 0.6),
    new THREE.Vector2(5.4, -1.6),
    new THREE.Vector2(3.0, -2.4),
  ];
  const root = new THREE.Vector2(0.2, -1.6);

  const shape = new THREE.Shape();
  shape.moveTo(shoulder.x, shoulder.y);
  shape.lineTo(elbow.x, elbow.y);
  shape.lineTo(wrist.x, wrist.y);
  shape.lineTo(tips[0].x, tips[0].y);
  const edge = [...tips, root];
  for (let i = 1; i < edge.length; i++) {
    const a = edge[i - 1];
    const b = edge[i];
    // 指尖之间向翼腕方向凹进去，形成扇贝状后缘。
    const mid = a.clone().add(b).multiplyScalar(0.5).lerp(wrist, 0.5);
    shape.quadraticCurveTo(mid.x, mid.y, b.x, b.y);
  }
  shape.lineTo(shoulder.x, shoulder.y);
  const membrane = mesh(new THREE.ShapeGeometry(shape, 5), membraneMat);
  membrane.receiveShadow = false;
  wing.add(membrane);

  const strut = (a, b, r0, r1, color) => {
    const d = b.clone().sub(a);
    const len = d.length();
    const geo = new THREE.CylinderGeometry(r1, r0, len, 6);
    geo.translate(0, len / 2, 0);
    const m = mesh(paint(geo, color));
    m.position.set(a.x, a.y, 0);
    m.rotation.z = Math.atan2(d.y, d.x) - Math.PI / 2;
    wing.add(m);
  };
  strut(shoulder, elbow, 0.2, 0.17, C.red);
  strut(elbow, wrist, 0.17, 0.14, C.red);
  for (const t of tips) strut(wrist, t, 0.085, 0.02, C.white);

  const knuckle = blob(0.26, 1, 1, 1, C.red);
  knuckle.position.set(wrist.x, wrist.y, 0);
  wing.add(knuckle);
  const thumb = cone(0.13, 0.75, C.claw);
  thumb.position.set(wrist.x, wrist.y, 0);
  thumb.rotation.z = -2.2;
  wing.add(thumb);

  wing.scale.x = side;
  return wing;
}

/* ---------- 四肢 ---------- */

function buildLeg(side, pose) {
  const hip = new THREE.Group();
  hip.position.set(0.72 * side, 0.05, 0.1);
  const thigh = bone(0.62, 0.42, 1.7, C.white, C.red, 8);
  thigh.rotation.set(pose.thigh, 0, -0.18 * side);
  hip.add(thigh);
  const shin = attach(thigh, bone(0.4, 0.24, 1.6, C.white, null, 7), pose.shin);
  const knee = blob(0.46, 1, 1, 1, C.red);
  shin.add(knee);
  const foot = attach(shin, bone(0.27, 0.3, 0.8, C.red, null, 6), pose.foot);
  foot.scale.z = 0.75;
  for (let i = -1; i <= 1; i++) {
    const claw = cone(0.11, 0.55, C.claw);
    claw.position.set(i * 0.2, 0.75, 0.05);
    claw.rotation.set(0.35, 0, -i * 0.3);
    foot.add(claw);
  }
  const spur = cone(0.09, 0.4, C.claw);
  spur.position.set(0, 0.15, -0.2);
  spur.rotation.x = -2.0;
  foot.add(spur);
  return { hip, thigh, shin, foot };
}

function buildArm(side, pose) {
  const shoulder = new THREE.Group();
  shoulder.position.set(0.95 * side, 1.05, 0.25);
  const pad = blob(0.52, 1.1, 0.8, 1.0, C.red);
  pad.position.y = 0.12;
  shoulder.add(pad);
  const spike = cone(0.14, 0.6, C.claw);
  spike.position.set(0.2 * side, 0.4, 0);
  spike.rotation.z = -0.7 * side;
  shoulder.add(spike);
  const upper = bone(0.3, 0.24, 1.05, C.white, null, 7);
  upper.rotation.set(pose.upper, 0, -0.45 * side);
  shoulder.add(upper);
  const fore = attach(upper, bone(0.25, 0.3, 0.95, C.white, C.red, 7), pose.fore);
  const hand = blob(0.33, 1, 1, 0.9, C.red);
  hand.position.y = 1.0;
  fore.add(hand);
  for (let i = -1; i <= 1; i++) {
    const claw = cone(0.09, 0.5, C.gold);
    claw.position.set(i * 0.17, 1.15, 0.08);
    claw.rotation.set(0.9, 0, -i * 0.35);
    fore.add(claw);
  }
  return { shoulder, upper, fore };
}

/* ---------- 头 ---------- */

function buildHead() {
  const head = new THREE.Group();
  // 头部本地坐标：吻部朝 +z，头顶朝 +y。
  const skull = blob(0.5, 0.95, 0.8, 1.15, C.red, C.white, 0.55);
  head.add(skull);

  const snoutGeo = new THREE.CylinderGeometry(0.14, 0.4, 1.15, 6);
  snoutGeo.rotateX(Math.PI / 2);
  snoutGeo.translate(0, -0.02, 0.9);
  snoutGeo.scale(1, 0.72, 1);
  const snoutPos = snoutGeo.attributes.position;
  const snoutCol = new Float32Array(snoutPos.count * 3);
  for (let i = 0; i < snoutPos.count; i++) {
    const c = snoutPos.getY(i) > 0.02 ? C.red : C.white;
    snoutCol.set([c.r, c.g, c.b], i * 3);
  }
  snoutGeo.setAttribute("color", new THREE.BufferAttribute(snoutCol, 3));
  head.add(mesh(snoutGeo));

  const beak = cone(0.15, 0.42, C.claw);
  beak.position.set(0, -0.02, 1.42);
  beak.rotation.x = 1.9;
  head.add(beak);

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.22, 0.25);
  const jawGeo = new THREE.CylinderGeometry(0.09, 0.3, 1.05, 5);
  jawGeo.rotateX(Math.PI / 2);
  jawGeo.translate(0, 0, 0.52);
  jawGeo.scale(1, 0.5, 1);
  jaw.add(mesh(paint(jawGeo, C.white)));
  for (const s of [-1, 1]) {
    const fang = cone(0.05, 0.22, C.claw, 4);
    fang.position.set(0.1 * s, 0.03, 0.85);
    jaw.add(fang);
  }
  head.add(jaw);

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 1), eyeMat);
    eye.position.set(0.36 * s, 0.13, 0.42);
    head.add(eye);
    const brow = cone(0.1, 0.55, C.white, 4);
    brow.position.set(0.34 * s, 0.24, 0.5);
    brow.rotation.set(-1.9, 0, -0.25 * s);
    head.add(brow);
    // 主角：向后上方掠出的一对白角。
    const horn = cone(0.15, 1.5, C.white, 5);
    horn.position.set(0.3 * s, 0.25, -0.2);
    horn.rotation.set(-1.05, 0, -0.35 * s);
    head.add(horn);
    const cheek = cone(0.12, 0.7, C.red, 4);
    cheek.position.set(0.42 * s, -0.1, -0.1);
    cheek.rotation.set(-1.7, 0, -0.9 * s);
    head.add(cheek);
  }
  // 扇形头冠：三片薄刃。
  [-0.32, 0, 0.32].forEach((a, i) => {
    const blade = cone(0.07, i === 1 ? 1.5 : 1.15, C.white, 4);
    blade.scale.x = 0.35;
    blade.position.set(0, 0.35, 0.05);
    blade.rotation.set(-0.25 + a * 1.4 - 0.2, 0, 0);
    head.add(blade);
  });
  return { head, jaw };
}

/* ---------- 整条龙 ---------- */

export function createLongLight() {
  const root = new THREE.Group();
  root.name = "LongLight";
  const hips = new THREE.Group();
  hips.position.y = 4.9;
  root.add(hips);

  const pelvis = blob(1.0, 1, 0.9, 0.95, C.white, C.gold);
  hips.add(pelvis);

  // 躯干与脖子
  const belly = bone(0.98, 1.08, 1.5, C.white, C.gold, 10);
  belly.rotation.x = 0.3;
  hips.add(belly);
  const chest = attach(belly, bone(1.1, 0.72, 1.6, C.red, C.gold, 10), 0.12);

  const plate = blob(0.75, 1.15, 0.9, 0.5, C.red);
  plate.position.set(0, 0.75, 0.85);
  chest.add(plate);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), coreMat);
  core.position.set(0, 0.75, 1.2);
  core.scale.set(0.8, 1.2, 0.5);
  chest.add(core);
  const coreLight = new THREE.PointLight(0x4fdcff, 2.5, 5);
  coreLight.position.copy(core.position);
  chest.add(coreLight);

  const neckBends = [-0.6, -0.55, -0.1, 0.6, 0.75, 0.6];
  const neck = [];
  let prev = chest;
  neckBends.forEach((b, i) => {
    const r0 = 0.62 - i * 0.045;
    const seg = attach(
      prev,
      bone(r0, r0 - 0.045, 0.72, i % 2 ? C.white : C.red, C.gold, 8),
      b,
    );
    seg.userData.rest = b;
    neck.push(seg);
    prev = seg;
  });
  const { head, jaw } = buildHead();
  const headRest = -1.15;
  attach(prev, head, headRest);
  head.position.y += 0.25;
  head.scale.setScalar(1.4);

  // 背鳍：沿脊背的一排小红刺
  [belly, chest].forEach((seg, k) => {
    for (let i = 0; i < 2; i++) {
      const fin = cone(0.16, 0.7 - k * 0.1, C.red, 4);
      fin.scale.x = 0.35;
      fin.position.set(0, 0.35 + i * 0.7, -(0.95 - k * 0.1));
      fin.rotation.x = -1.2;
      seg.add(fin);
    }
  });

  // 尾巴：先用 rotation.y = PI 把腹面翻到下方
  const tailRoot = new THREE.Group();
  tailRoot.rotation.y = Math.PI;
  hips.add(tailRoot);
  const tail = [];
  const tailCount = 16;
  const tailBends = [2.0, 0.05, -0.12, -0.2, -0.26, -0.3, -0.3, -0.26, -0.18, -0.05, 0.12, 0.22, 0.26, 0.24, 0.18, 0.12];
  prev = null;
  for (let i = 0; i < tailCount; i++) {
    const t = i / (tailCount - 1);
    const r0 = THREE.MathUtils.lerp(0.9, 0.1, Math.pow(t, 0.75));
    const r1 = THREE.MathUtils.lerp(0.9, 0.1, Math.pow((i + 1) / (tailCount - 1), 0.75));
    const tipPart = i >= tailCount - 5;
    const seg = bone(
      r0,
      Math.max(r1, 0.035),
      0.82,
      tipPart ? C.red : C.white,
      tipPart ? null : C.gold,
      8,
    );
    seg.userData.rest = tailBends[i];
    if (prev) attach(prev, seg, tailBends[i]);
    else {
      seg.rotation.x = tailBends[i];
      tailRoot.add(seg);
    }
    tail.push(seg);
    prev = seg;
  }

  // 四肢（左右姿势不同，显得更有动势）
  const legL = buildLeg(1, { thigh: 2.25, shin: -1.75, foot: 1.2 });
  const legR = buildLeg(-1, { thigh: 2.75, shin: -1.25, foot: 0.9 });
  hips.add(legL.hip, legR.hip);
  const armL = buildArm(1, { upper: 2.3, fore: -1.5 });
  const armR = buildArm(-1, { upper: 2.6, fore: -1.9 });
  chest.add(armL.shoulder, armR.shoulder);

  // 翅膀
  const wings = [1, -1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.45 * side, 1.15, -0.7);
    pivot.rotation.y = -0.3 * side;
    const wing = buildWing(side);
    pivot.add(wing);
    chest.add(pivot);
    return { pivot, side };
  });

  const state = { roar: 0, roarStart: -10 };

  function update(t) {
    const roarAge = t - state.roarStart;
    const roar =
      roarAge >= 0 && roarAge < 1.8 ? Math.sin((roarAge / 1.8) * Math.PI) : 0;

    hips.position.y = 4.9 + Math.sin(t * 1.7) * 0.16;
    hips.rotation.z = Math.sin(t * 0.85) * 0.03;

    const flap = Math.sin(t * 3.4);
    for (const { pivot, side } of wings) {
      pivot.rotation.z = side * (0.12 + flap * 0.3 + roar * 0.35);
      pivot.rotation.y = -side * (0.3 - Math.cos(t * 3.4) * 0.12);
    }

    const breathe = 1 + Math.sin(t * 1.7 + 0.6) * 0.02;
    chest.scale.set(breathe, 1, breathe);

    neck.forEach((seg, i) => {
      seg.rotation.x =
        seg.userData.rest + Math.sin(t * 1.3 - i * 0.5) * 0.035 - roar * (i < 3 ? 0.06 : 0.14);
      seg.rotation.z = Math.sin(t * 0.9 - i * 0.4) * 0.03;
    });
    head.rotation.x = headRest + Math.sin(t * 1.3 - 3) * 0.05 + roar * 0.25;
    jaw.rotation.x = 0.1 + Math.max(0, Math.sin(t * 0.7)) * 0.05 + roar * 0.75;

    tail.forEach((seg, i) => {
      if (i === 0) return;
      const k = i / tail.length;
      seg.rotation.z = Math.sin(t * 1.5 - i * 0.42) * (0.03 + k * 0.1);
      seg.rotation.x = seg.userData.rest + Math.sin(t * 1.1 - i * 0.3) * 0.03;
    });

    legL.thigh.rotation.x = 2.25 + Math.sin(t * 1.7) * 0.05;
    legR.thigh.rotation.x = 2.75 + Math.sin(t * 1.7 + 1) * 0.05;
    armL.upper.rotation.x = 2.3 + Math.sin(t * 1.7 + 0.5) * 0.06 - roar * 0.5;
    armR.upper.rotation.x = 2.6 + Math.sin(t * 1.7 + 1.5) * 0.06 - roar * 0.5;

    const pulse = 1.4 + Math.sin(t * 2.2) * 0.5 + roar * 2.5;
    coreMat.emissiveIntensity = pulse;
    coreLight.intensity = pulse * 1.6;
  }

  return {
    object: root,
    update,
    roar(t) {
      state.roarStart = t;
    },
    info: {
      name: "赤曦",
      element: "炎",
      body: "双足翼龙",
      stage: "少龙",
    },
  };
}
