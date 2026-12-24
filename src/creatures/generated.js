import * as THREE from "three";
import { GLTFLoader } from "three/addons/GLTFLoader.js";
import { toon, toonFrom, outlineOf, part, teardrop } from "./toon.js";

/*
 * 图转 3D 生成的灵体：模型是一个静态 GLB（高度归一为 1、脚踩地面、面朝 +z，
 * 由 tools/img23d 产出）。这里负责加载、套卡通材质和描边，并用整体的
 * 挤压/弹跳做待机和互动动作——模型没有骨骼，所以动作都是整体形变。
 * 条目里有 breath（嘴的位置，以身高为 1 的模型坐标）时，动作换成招式“炎息”。
 */
const loader = new GLTFLoader();
const FIRE = [
  toon(0xff9a2e, { emissive: 0xff5a00, emissiveIntensity: 0.7 }),
  toon(0xffe27a, { emissive: 0xffc02e, emissiveIntensity: 1.0 }),
];
const HOP = 1.4; // 两种动作各自的时长（秒）
const BREATH = 1.8;

/* 炎息：从嘴里向前喷出的一串火团。返回 { group, update(age) }，age 是动作已进行的秒数。 */
function createBreath(spec) {
  const group = new THREE.Group();
  group.position.fromArray(spec.breath).multiplyScalar(spec.height);
  group.rotation.x = Math.PI / 2 + 0.12; // 水滴形火团沿 +y，转成朝前并略微向下
  group.scale.setScalar(spec.height / 5.6);
  const puffs = Array.from({ length: 8 }, (_, i) => {
    const m = part(teardrop(0.3, 0.8), FIRE[i % 2], { outline: false });
    m.castShadow = false;
    m.visible = false;
    group.add(m);
    return m;
  });
  function update(age) {
    puffs.forEach((m, i) => {
      const since = age - 0.45 - i * 0.07;
      m.visible = since > 0 && age < BREATH - 0.15;
      if (!m.visible) return;
      const p = (since / 0.55) % 1;
      m.position.set(Math.sin(i * 2.4) * 0.18 * p, p * 2.4, Math.cos(i * 1.9) * 0.18 * p);
      m.scale.setScalar(Math.max(Math.sin(p * Math.PI) * (0.5 + p * 1.5), 0.001));
    });
  }
  return { group, update };
}

export function createGenerated(spec) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // 形变都加在这一层，root 留给查看器（进化演出等）
  root.add(body);
  let grow = 0;
  let actStart = -Infinity;
  const breath = spec.breath ? createBreath(spec) : null;
  if (breath) body.add(breath.group);

  const ready = loader.loadAsync(spec.mesh).then((gltf) => {
    const model = gltf.scene;
    const meshes = [];
    model.traverse((o) => o.isMesh && meshes.push(o));
    for (const o of meshes) {
      o.material = toonFrom(o.material);
      o.castShadow = true;
      outlineOf(o, 0.028 / spec.height);
    }
    model.scale.setScalar(spec.height);
    body.add(model);
  });

  function update(t) {
    const breathe = Math.sin(t * 2.2) * 0.018;
    let sy = 1 + breathe;
    let y = 0;
    let turn = Math.sin(t * 0.9) * 0.06;
    let lean = 0;
    const a = t - actStart;
    if (breath) {
      // 吸气后仰 → 前倾喷火
      const acting = a >= 0 && a < BREATH;
      const windup = acting ? Math.sin(Math.min(a / 0.45, 1) * Math.PI) : 0;
      const blast = acting && a > 0.4 ? Math.sin(((a - 0.4) / (BREATH - 0.4)) * Math.PI) : 0;
      lean = -windup * 0.13 + blast * 0.15;
      sy += windup * 0.04 - blast * 0.03;
      turn *= 1 - blast;
      breath.update(acting ? a : -1);
    } else if (a >= 0 && a < HOP) {
      // 蓄力下蹲 → 跳起转一圈 → 落地回弹
      const k = a / HOP;
      const jump = Math.sin(Math.min(Math.max((k - 0.18) / 0.55, 0), 1) * Math.PI);
      const squat = Math.sin(Math.min(k / 0.18, 1) * Math.PI) * 0.12;
      const land = k > 0.73 ? Math.sin(((k - 0.73) / 0.27) * Math.PI) * 0.1 : 0;
      y = jump * spec.height * 0.22;
      sy = 1 - squat - land + jump * 0.08;
      turn += jump * Math.PI * 2 * (k < 0.73 ? (k - 0.18) / 0.55 : 1);
    }
    const s = 1 + 0.2 * grow;
    const sxz = 1 / Math.sqrt(sy); // 保持体积：压扁时变胖
    body.scale.set(s * sxz, s * sy, s * sxz);
    body.position.y = y;
    body.rotation.y = turn;
    body.rotation.x = lean;
  }

  return {
    object: root,
    spec,
    ready,
    update,
    act(t) {
      actStart = t;
    },
    setGrow(v) {
      grow = v;
    },
  };
}
