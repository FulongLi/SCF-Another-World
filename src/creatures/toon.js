import * as THREE from "three";

/* 卡通渲染的公共部件：三段色阶的材质、描边、常用圆润几何体。 */

const ramp = new THREE.DataTexture(
  new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]),
  3,
  1,
  THREE.RGBAFormat,
);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

const matCache = new Map();
export function toon(color, extra = {}) {
  const key = `${color}|${JSON.stringify(extra)}`;
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra }));
  }
  return matCache.get(key);
}

const outlineMat = new THREE.ShaderMaterial({
  uniforms: {
    thickness: { value: 0.028 },
    push: { value: 0 },
    color: { value: new THREE.Color(0x35203a) },
  },
  vertexShader: `
    uniform float thickness;
    uniform float push;
    void main() {
      vec3 p = position + normalize(normal) * thickness;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      mv.z -= push; // 往远处推：轮廓线不变，表面小凹坑里就不会钻出黑点
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 color;
    void main() { gl_FragColor = vec4(color, 1.0); }`,
  side: THREE.BackSide,
});

/* 把外部模型（GLB）自带的材质换成同一套卡通色阶，保留它的贴图和顶点色。 */
export function toonFrom(source) {
  return new THREE.MeshToonMaterial({
    color: 0xffffff,
    map: source.map ?? null,
    vertexColors: source.vertexColors,
    gradientMap: ramp,
  });
}

/* 给外部模型加描边。thickness 按模型自身的坐标单位给。 */
export function outlineOf(mesh, thickness) {
  const mat = outlineMat.clone();
  mat.uniforms.thickness.value = thickness;
  // 生成的网格表面有细小起伏，描边往后推一点，免得从凹处钻出来形成黑点。
  mat.uniforms.push.value = 0.06;
  const o = new THREE.Mesh(mesh.geometry, mat);
  o.userData.outline = true;
  mesh.add(o);
  return o;
}

/* 生成一个带描边的网格。描边是同一几何体沿法线外扩后的背面。 */
export function part(geo, material, { outline = true } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  if (outline) {
    const o = new THREE.Mesh(geo, outlineMat);
    o.userData.outline = true;
    m.add(o);
  }
  return m;
}

/* 椭球：法线按解析式计算，避免接缝。 */
export function ellipsoid(rx, ry, rz) {
  const geo = new THREE.SphereGeometry(1, 40, 28);
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    n.set(x / rx, y / ry, z / rz).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
    pos.setXYZ(i, x * rx, y * ry, z * rz);
  }
  return geo;
}

/* 水滴形（火苗、羽毛、叶片的基础）：底部在原点，沿 +y 收尖。 */
export function teardrop(width, height, flatten = 1) {
  const pts = [];
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = width * Math.pow(Math.sin(Math.PI * Math.min(t * 0.98 + 0.02, 1)), 0.75) * (1 - 0.62 * t);
    pts.push(new THREE.Vector2(Math.max(r, 0.0001), height * t));
  }
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.scale(1, 1, flatten);
  geo.computeVertexNormals();
  return geo;
}

/* 圆头小角：底部在原点，沿 +y。 */
export function horn(radius, height, bend = 0) {
  const pts = [];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push(new THREE.Vector2(Math.max(radius * Math.pow(1 - t, 0.7), 0.0001), height * t));
  }
  const geo = new THREE.LatheGeometry(pts, 18);
  if (bend) {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / height;
      pos.setZ(i, pos.getZ(i) - bend * t * t);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/* 把二维轮廓挤出成一块带圆边的薄片（鳍、小翅膀、闪电）。 */
export function slab(points, depth = 0.07, curved = true) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  if (curved) {
    // 用二次曲线把相邻中点连起来，轮廓更圆。
    const n = points.length;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const start = mid(points[n - 1], points[0]);
    shape.moveTo(start[0], start[1]);
    for (let i = 0; i < n; i++) {
      const m = mid(points[i], points[(i + 1) % n]);
      shape.quadraticCurveTo(points[i][0], points[i][1], m[0], m[1]);
    }
  } else {
    for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
    shape.closePath();
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.5,
    bevelSize: depth * 0.5,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/* 贴在单位球表面的一块曲面（用来画脸）。中心朝 +z。 */
export function facePatch(width, height) {
  return new THREE.SphereGeometry(
    1.012,
    32,
    20,
    Math.PI / 2 - width / 2,
    width,
    Math.PI / 2 - height / 2,
    height,
  );
}

/* 一根在 YZ 平面内弯曲、粗细渐变的光滑管子（尾巴）。 */
export function taperTube(pointAt, radiusAt, segments = 28, radial = 20) {
  const pos = [];
  const nor = [];
  const idx = [];
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const s = i / segments;
    pointAt(s, p);
    pointAt(Math.min(s + 0.01, 1), q);
    tan.copy(q).sub(pointAt(Math.max(s - 0.01, 0), new THREE.Vector3())).normalize();
    up.crossVectors(tan, side).normalize();
    const r = radiusAt(s);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const nx = Math.cos(a);
      const nu = Math.sin(a);
      const n = new THREE.Vector3(nx, 0, 0).addScaledVector(up, nu);
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
      nor.push(n.x, n.y, n.z);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}
