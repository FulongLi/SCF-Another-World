import * as THREE from "three";
import { GLTFLoader } from "three/addons/GLTFLoader.js";
import { toonFrom, outlineOf } from "./toon.js";

/*
 * 图转 3D 生成的灵体：模型是一个静态 GLB（高度归一为 1、脚踩地面、面朝 +z，
 * 由 tools/img23d 产出）。这里负责加载、套卡通材质和描边，并用整体的
 * 挤压/弹跳做待机和互动动作——模型没有骨骼，所以动作都是整体形变。
 */
const loader = new GLTFLoader();

export function createGenerated(spec) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // 形变都加在这一层，root 留给查看器（进化演出等）
  root.add(body);
  let grow = 0;
  let actStart = -Infinity;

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
    const a = t - actStart;
    if (a >= 0 && a < 1.4) {
      // 蓄力下蹲 → 跳起 → 落地回弹
      const k = a / 1.4;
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
