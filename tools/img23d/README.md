# 图转 3D 流水线（免费、开源、纯 CPU）

把一张设定图变成查看器能直接加载的灵体模型。全程不调用任何付费服务，也不需要显卡。

```
设定图 ──generate.py──▶ 无色网格 ──paint.py──▶ 上好色的 GLB ──▶ assets/models/<id>.glb
        (TripoSG)                 (把设定图投影回去)
```

| 步骤 | 用到的开源项目 | 许可 |
| --- | --- | --- |
| 抠图 | [rembg](https://github.com/danielgatis/rembg) 的 `isnet-general-use` 模型 | MIT / Apache-2.0 |
| 图 → 几何 | [TripoSG](https://github.com/VAST-AI-Research/TripoSG)（代码和权重） | MIT |
| 减面、平滑、导出 | trimesh、fast-simplification | MIT |
| 上色 | 本目录的 `paint.py` | 本项目 |

选型说明：TripoSR 太粗（实测只能出浮雕一样的形状）；Hunyuan3D 的许可不允许在欧盟、英国、韩国使用，
公开发布的项目用不了；rembg 默认的 `bria-rmbg` 模型是非商用许可，所以脚本里指定了 `isnet-general-use`。

## 准备（只需一次）

```bash
git clone https://github.com/VAST-AI-Research/TripoSG
```

```bash
python -m venv venv && ./venv/bin/pip install -r requirements.txt
```

```bash
./venv/bin/hf download VAST-AI/TripoSG --local-dir weights/TripoSG
```

权重约 8 GB，依赖约 6 GB。

## 用法

1. **准备设定图**：白底、主体完整、斜前方 3/4 视角最好。
   已经有手工模型的灵体可以直接从查看器渲染（先在项目根目录起一个静态服务器）：

   ```bash
   node render_ref.cjs lan ref_lan.png toon
   ```

   ```bash
   node render_ref.cjs lan ref_lan_flat.png flat
   ```

   `toon` 那张带描边和明暗，用来生成几何；`flat` 那张是纯色平涂，用来上色（避免把描边和阴影烤进贴图）。
   灵体在画面里偏小时（比如曦龙），在命令最后加上服务器地址和放大倍数，让它占满画面，贴图才清晰：
   `node render_ref.cjs xi ref_xi.png toon http://localhost:8000 1.45`。

2. **生成几何**（4 核 CPU 上每张约 20 分钟）：

   ```bash
   ./venv/bin/python generate.py ref_lan.png --repo TripoSG --weights weights/TripoSG --out out
   ```

3. **上色并导出**：

   ```bash
   ./venv/bin/python paint.py out/ref_lan_raw.glb ref_lan_flat.png ../../assets/models/lan.glb --view 25.8,6.8 --tex 2048
   ```

   `--view 25.8,6.8` 是 `render_ref.cjs` 的机位。设定图是手绘、不知道机位时去掉这个参数，脚本会自己找。

4. 在 `src/creatures/species.js` 里给对应条目加上 `mesh: "./assets/models/lan.glb"` 和 `height`。

## 上色是怎么做的

TripoSG 只生成形状，不生成颜色。`paint.py` 的做法：

1. **找机位**：把网格的剪影和设定图的剪影对齐（偏航、俯仰、透视、缩放一起拟合）。
2. **正面贴图**：机位看得见的面直接用设定图当贴图，眼睛、花纹保持清晰。
3. **左右镜像**：左右对称的灵体，背向镜头的那一半借用朝向镜头那一半的贴图。
4. **背面补色**：还看不到的地方（后背、藏在身后的尾巴）沿着表面延续所属部位的颜色。
   - “所属部位”靠两条线索区分：部位之间的凹缝（翅根、脖子），以及厚薄的变化（翅膀薄、身体厚）。
     颜色不会跨过这两种边界，所以后脑勺跟头同色，翅膀的颜色不会渗到后背上。
   - 面积最大的颜色（身体主色）优先：藏在身后的尾巴取身体的颜色，而不是碰巧离得更近的肚皮色。
   - 薄的部件（翅膀、鳍、角）背面直接照搬正面：翼膜和翼缘的花纹在背面也有。

## 已知局限

- 背面没有任何设定图信息，只能延续颜色，画不出背上的花纹。要背面细节就需要再给一张背面设定图。
- 模型是一整块静态网格，没有骨骼。查看器里的待机和动作目前是整体的挤压、弹跳。
- 形状的好坏主要取决于设定图：造型简单、轮廓清楚的图效果好；细长的尾巴、薄翼、镂空容易丢。
- 每个模型约 2 MB（6 万个三角面 + 2048 贴图）。
