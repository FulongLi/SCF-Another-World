"""Image -> 3D mesh with TripoSG (MIT licence), on a plain CPU. No GPU, no paid service.

TripoSG's own script assumes CUDA and half precision. This runner loads the same pipeline in
float32 on the CPU and replaces its GPU-only mesh extraction with an equivalent CPU one.
The result is geometry only (no colour); paint.py adds the colour afterwards.

    python generate.py ref.png --repo /path/to/TripoSG --weights /path/to/weights --out out/

Expect roughly 20 minutes per image on 4 cores (25 steps).
"""
import argparse, os, sys, time
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image
from skimage import measure

p = argparse.ArgumentParser()
p.add_argument("images", nargs="+")
p.add_argument("--repo", required=True, help="checkout of github.com/VAST-AI-Research/TripoSG")
p.add_argument("--weights", required=True, help="folder holding the VAST-AI/TripoSG weights")
p.add_argument("--out", required=True)
p.add_argument("--steps", type=int, default=25)
p.add_argument("--tokens", type=int, default=2048)
p.add_argument("--guidance", type=float, default=7.0)
p.add_argument("--dense", type=int, default=7, help="2**dense cells in the first, full grid")
p.add_argument("--depth", type=int, default=8, help="2**depth cells in the final grid")
p.add_argument("--seed", type=int, default=42)
a = p.parse_args()
sys.path.insert(0, a.repo)

import trimesh
import rembg
import triposg.pipelines.pipeline_triposg as pt
from triposg.pipelines.pipeline_triposg import TripoSGPipeline


@torch.no_grad()
def cpu_extract(geometric_func, device, bounds, dense_octree_depth=8, hierarchical_octree_depth=9):
    t0 = time.time()
    if isinstance(bounds, float):
        bounds = [-bounds] * 3 + [bounds] * 3
    bmin = torch.tensor(bounds[0:3], dtype=torch.float32)
    bmax = torch.tensor(bounds[3:6], dtype=torch.float32)
    size = bmax - bmin
    n = 2 ** dense_octree_depth
    ax = [torch.linspace(bmin[i], bmax[i], n) for i in range(3)]
    xyz = torch.stack(torch.meshgrid(*ax, indexing="ij"), dim=-1).view(-1, 3)
    grid = geometric_func(xyz.unsqueeze(0)).float().view(n, n, n)
    print("dense", n, round(time.time() - t0, 1), flush=True)
    for i in range(hierarchical_octree_depth - dense_octree_depth):
        gs = 2 ** (dense_octree_depth + i + 1)
        off = gs / 2
        hi = F.interpolate(grid[None, None], scale_factor=2)[0, 0]
        band = torch.zeros_like(grid, dtype=torch.bool)
        # only cells near the surface are worth sampling again (|logit| small)
        band[1:-1, 1:-1, 1:-1] = grid[1:-1, 1:-1, 1:-1].abs() < 8.0
        k = 5 if gs // 2 < 512 else 3
        grown = F.max_pool3d(band[None, None].float(), kernel_size=k, stride=1, padding=k // 2)[0, 0] > 0
        lo = torch.nonzero(grown, as_tuple=False)
        offs = torch.tensor([[x, y, z] for x in (0, 1) for y in (0, 1) for z in (0, 1)])
        coords = (lo[:, None, :] * 2 + offs[None]).reshape(-1, 3)
        norm = (coords.float() - off) * (abs(bounds[0]) / off)
        vals = geometric_func(norm.unsqueeze(0)).float()[0, :, 0]
        hi[coords[:, 0], coords[:, 1], coords[:, 2]] = vals
        grid = hi
        print("refine", gs, len(coords), round(time.time() - t0, 1), flush=True)
    v, f, _, _ = measure.marching_cubes(grid.numpy(), 0, method="lewiner")
    v = v / (2 ** hierarchical_octree_depth) * size.numpy() + bmin.numpy()
    return [(v.astype(np.float32), np.ascontiguousarray(f))]


pt.hierarchical_extract_geometry = cpu_extract


def prepare(path, session, pad=0.1):
    """Cut out the subject, centre it on white with a margin, 1024 x 1024."""
    src = Image.open(path)
    if not (src.mode == "RGBA" and np.array(src)[..., 3].min() < 250):
        src = rembg.remove(src.convert("RGB"), session=session)
    arr = np.array(src).astype(np.float32) / 255.0
    alpha = arr[..., 3:4]
    ys, xs = np.where(alpha[..., 0] > 0.5)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    rgb = (arr[..., :3] * alpha + (1 - alpha))[y0:y1, x0:x1]
    h, w = rgb.shape[:2]
    side = int(max(h, w) * (1 + 2 * pad))
    canvas = np.ones((side, side, 3), np.float32)
    oy, ox = (side - h) // 2, (side - w) // 2
    canvas[oy:oy + h, ox:ox + w] = rgb
    return Image.fromarray((canvas * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS)


t = time.time()
pipe = TripoSGPipeline.from_pretrained(a.weights).to("cpu", torch.float32)
print("load", round(time.time() - t, 1), flush=True)
session = rembg.new_session("isnet-general-use")  # Apache-2.0 background remover
os.makedirs(a.out, exist_ok=True)
for path in a.images:
    name = os.path.splitext(os.path.basename(path))[0]
    img = prepare(path, session)
    img.save(os.path.join(a.out, name + "_input.png"))
    t = time.time()
    out = pipe(
        image=img,
        generator=torch.Generator(device="cpu").manual_seed(a.seed),
        num_inference_steps=a.steps,
        num_tokens=a.tokens,
        guidance_scale=a.guidance,
        dense_octree_depth=a.dense,
        hierarchical_octree_depth=a.depth,
    ).samples[0]
    mesh = trimesh.Trimesh(out[0].astype(np.float32), np.ascontiguousarray(out[1]))
    if mesh.volume < 0:
        mesh.invert()
    print(name, "total", round(time.time() - t, 1), len(mesh.vertices), len(mesh.faces), flush=True)
    mesh.export(os.path.join(a.out, name + "_raw.glb"))
