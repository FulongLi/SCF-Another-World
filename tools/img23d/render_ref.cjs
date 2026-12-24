// 把查看器里手工拼的灵体渲染成图转 3D 用的参考图（白底、斜前方 3/4 视角）。
//   node render_ref.cjs <id> <out.png> [toon|flat] [http://localhost:8000] [zoom]
// zoom：放大倍数（默认 1）。灵体在画面里偏小时调大，让它占满画面，贴图才清晰；机位不变。
// toon：带描边和明暗，喂给 generate.py 生成几何；flat：纯色无描边，喂给 paint.py 上色。
// 两张图机位相同：偏航 25.8°、俯仰 6.8°（paint.py 的 --view 25.8,6.8）。
const { chromium } = require("playwright");

(async () => {
  const [id, out, mode = "toon", base = "http://localhost:8000", zoom = "1"] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({
    viewport: { width: 1024, height: 1024 },
    deviceScaleFactor: mode === "flat" ? 2 : 1,
  });
  await page.goto(`${base}/index.html?procedural&id=${id}&t=0.01`);
  await page.waitForFunction(() => window.__scene);
  await page.evaluate(async ([mode, zoom]) => {
    const THREE = await import("three");
    const { scene, camera, controls, creatures } = window.__scene;
    const stage = document.getElementById("stage");
    for (const el of document.querySelectorAll("body *")) if (!el.contains(stage)) el.style.display = "none";
    for (const el of [document.documentElement, document.body, stage]) el.style.background = "#fff";
    Object.assign(stage.parentElement.style, { position: "fixed", inset: "0", background: "#fff" });
    for (const o of scene.children) if (o.isMesh) o.visible = false; // 地面法阵、阴影、光球
    window.dispatchEvent(new Event("resize"));
    const { view } = [...creatures.values()].find((c) => c.object.parent).spec;
    const d = view.dist * 0.95;
    controls.target.set(0, view.y, 0);
    camera.position.set(Math.sin(0.45) * d, view.y + d * 0.12, Math.cos(0.45) * d);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    if (mode === "flat") {
      scene.traverse((o) => {
        if (o.userData.outline) o.visible = false;
        else if (o.isMesh && o.material.isMeshToonMaterial) {
          const { color, map, transparent, opacity, side } = o.material;
          o.material = new THREE.MeshBasicMaterial({ color, map, transparent, opacity, side });
        }
      });
    }
  }, [mode, Number(zoom)]);
  await page.waitForTimeout(800);
  await page.locator("#stage").screenshot({ path: out });
  await browser.close();
})();
