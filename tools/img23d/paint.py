"""Colour an untextured image-to-3D mesh by projecting its reference image back onto it.

1. Find the camera the reference image was taken from (or take it from --view).
2. Faces that camera sees use the image as their texture, so eyes and markings stay crisp.
3. For a left/right symmetric creature, the half turned away borrows the half that faces the camera.
4. Everything still unseen (the back) continues the colour of the part it belongs to, as vertex colours.

Output: one GLB, upright, feet on the ground, facing +z, height 1.

    python paint.py raw.glb reference.png out.glb [--view yaw,pitch] [--tex 2048]
"""
import argparse
import json

import numpy as np
import trimesh
from PIL import Image
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

p = argparse.ArgumentParser()
p.add_argument("mesh")
p.add_argument("image", help="reference image on a white background, same view the mesh was generated from")
p.add_argument("out")
p.add_argument("--faces", type=int, default=60000, help="triangle budget of the result")
p.add_argument("--tex", type=int, default=1024, help="texture size in pixels")
p.add_argument("--view", default="auto",
               help='auto, or "yaw,pitch[,perspective]" (degrees; perspective = model half-diagonal / camera '
                    'distance) when the reference camera is known; then only the framing is fitted')
p.add_argument("--yaw", type=float, default=0.0, help="degrees to turn the result so it faces +z")
p.add_argument("--smooth", type=int, default=30, help="smoothing passes")
p.add_argument("--no-mirror", action="store_true", help="the creature is not left/right symmetric")
p.add_argument("--split", type=float, default=0.07, help="how far past the middle the mirror starts (share of width)")
p.add_argument("--crease", type=float, default=150.0, help="cost of spreading colour across a concave crease")
p.add_argument("--part", type=float, default=0.7,
               help="cost of spreading colour between thin and thick parts (model sizes per e-fold of thickness)")
p.add_argument("--rare", type=float, default=0.4,
               help="head start (in model sizes) that the commonest colour gets over the rarest when filling "
                    "hidden surface: a hidden tail takes the body colour, not the belly patch that happens to be nearer")
p.add_argument("--debug", default=None, help="write the silhouette match here (red = mesh, green = image)")
a = p.parse_args()


def load_mesh(path):
    m = trimesh.load(path, force="mesh", process=False)
    m.merge_vertices()
    return m


def foreground_mask(img):
    """Reference images are composited on white. Background = white touching the border, plus large
    enclosed white areas (the gap inside a curled tail); small ones are eye highlights and stay."""
    arr = np.asarray(img.convert("RGB")).astype(np.int16)
    white = (arr.min(axis=2) >= 248)
    lab, n = ndimage.label(white)
    border = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    sizes = ndimage.sum(white, lab, range(1, n + 1))
    big = 1 + np.flatnonzero(sizes > 0.0015 * white.size)
    bg = np.isin(lab, border[border > 0]) | np.isin(lab, big)
    fg = ~bg
    lab, n = ndimage.label(fg)
    if n > 1:
        sizes = ndimage.sum(fg, lab, range(1, n + 1))
        fg = np.isin(lab, 1 + np.flatnonzero(sizes > 0.002 * fg.sum()))
    return fg


def splat_depth(xy, depth, res):
    """Point-splat z-buffer: nearest depth per pixel (larger depth = closer to camera)."""
    z = np.full((res, res), -np.inf, np.float32)
    ij = np.clip((xy * res).astype(np.int64), 0, res - 1)
    np.maximum.at(z, (ij[:, 1], ij[:, 0]), depth.astype(np.float32))
    return z


def thickness(verts, normals_, size):
    """Radius of the largest ball that fits inside the mesh and touches each vertex.
    Small on wings, fins and horns, large on the head and torso."""
    v = verts.astype(np.float32)
    nn = normals_.astype(np.float32)
    # Vertices right next to the one being measured say nothing about the far wall, only about how
    # bumpy the surface is, so they are left out.
    near2 = np.float32((0.02 * size) ** 2)
    r = np.empty(len(v), np.float32)
    for i in range(0, len(v), 256):
        gap = v[i:i + 256, None] - v[None]  # from every other vertex to these ones
        d2 = np.einsum("ijk,ijk->ij", gap, gap)
        along = np.einsum("ijk,ik->ij", gap, nn[i:i + 256])
        ball = np.where((d2 > near2) & (along > 1e-6), d2 / (2 * np.maximum(along, 1e-6)), np.inf)
        r[i:i + 256] = ball.min(axis=1)
    return np.minimum(r, size).astype(np.float64)


def rot(yaw, pitch, roll):
    """Rows: right, up, toward-camera, for a camera turned `yaw` around the model's up axis (+y),
    raised by `pitch` and rolled by `roll` (radians). All zero = looking at the model's front (+z)."""
    d = np.array([np.sin(yaw) * np.cos(pitch), np.sin(pitch), np.cos(yaw) * np.cos(pitch)])
    r = np.array([np.cos(yaw), 0.0, -np.sin(yaw)])
    u = np.cross(d, r)
    c, s_ = np.cos(roll), np.sin(roll)
    return np.stack([c * r + s_ * u, -s_ * r + c * u, d])


def project(verts, cam):
    """cam = (yaw, pitch, roll, perspective, scale, tx, ty). Returns uv in [0,1] (v down) and depth."""
    yaw, pitch, roll, k, sc, tx, ty = cam
    q = (verts - CENTER) @ rot(yaw, pitch, roll).T / EXTENT
    f = 1.0 / (1.0 - k * q[:, 2])
    return np.stack([0.5 + tx + sc * q[:, 0] * f, 0.5 + ty - sc * q[:, 1] * f], axis=1), q[:, 2]


img = Image.open(a.image).convert("RGB")
mask = foreground_mask(img)
H, W = mask.shape
ys, xs = np.nonzero(mask)
box = (xs.min() / W, ys.min() / H, (xs.max() + 1) / W, (ys.max() + 1) / H)

mesh = load_mesh(a.mesh)
# marching-cubes output is stair-stepped: smooth before and after thinning it out
trimesh.smoothing.filter_taubin(mesh, iterations=a.smooth)
if a.faces and len(mesh.faces) > a.faces:
    mesh = mesh.simplify_quadric_decimation(face_count=a.faces)
    # drop specks that are not attached to the body
    parts = mesh.split(only_watertight=False)
    if len(parts) > 1:
        biggest = max(len(p_.faces) for p_ in parts)
        mesh = trimesh.util.concatenate([p_ for p_ in parts if len(p_.faces) > 0.01 * biggest])
        mesh.merge_vertices()
trimesh.smoothing.filter_taubin(mesh, iterations=a.smooth // 2)
if mesh.volume < 0:
    mesh.invert()
V, Fc = np.asarray(mesh.vertices, np.float64), np.asarray(mesh.faces)

# --- find which way the reference camera looks at the mesh -------------------------
R = 256
small = np.asarray(Image.fromarray(mask).resize((R, R), Image.BILINEAR)) > 0
pts = np.concatenate([V, V[Fc].mean(axis=1)])
CENTER = (V.max(axis=0) + V.min(axis=0)) / 2
EXTENT = float(np.linalg.norm(V.max(axis=0) - V.min(axis=0)) / 2)
edt_in = ndimage.distance_transform_edt(small)
edt_out = ndimage.distance_transform_edt(~small)


def silhouette(cam):
    uv, d = project(pts, cam)
    ok = (uv.min(axis=1) >= 0) & (uv.max(axis=1) < 1)
    sil = ndimage.binary_closing(np.isfinite(splat_depth(uv[ok], d[ok], R)), iterations=2)
    return sil, 1.0 - ok.mean()


def loss(cam):
    sil, outside = silhouette(cam)
    union = max((sil | small).sum(), 1)
    # area that disagrees, weighted by how far it is from the other outline
    miss = (edt_out[sil & ~small].sum() + edt_in[small & ~sil].sum()) / (union * R * 0.05)
    return (1.0 - (sil & small).sum() / union + 0.5 * miss + 2.0 * outside + 0.02 * abs(cam[0])
            + 10.0 * max(0.0, -cam[3], cam[3] - 0.5))


def initial(yaw, pitch):
    return initial_framing(np.array([yaw, pitch, 0.0, 0.0, 1.0, 0.0, 0.0]))


def initial_framing(cam):
    """Scale and shift so the projected bounding box matches the mask's."""
    cam = cam.copy()
    cam[4:] = [1.0, 0.0, 0.0]
    uv, _ = project(pts, cam)
    lo, hi = uv.min(axis=0) - 0.5, uv.max(axis=0) - 0.5
    sc = min((box[2] - box[0]) / (hi[0] - lo[0]), (box[3] - box[1]) / (hi[1] - lo[1]))
    cam[4] = sc
    cam[5] = (box[0] + box[2]) / 2 - 0.5 - sc * (lo[0] + hi[0]) / 2
    cam[6] = (box[1] + box[3]) / 2 - 0.5 - sc * (lo[1] + hi[1]) / 2
    return cam


def refine(cam, free=(5, 6, 4, 0, 1, 2, 3)):
    """Coordinate descent with shrinking steps: robust on this piecewise-constant loss."""
    cam, cur = cam.copy(), loss(cam)
    step = np.array([0.12, 0.12, 0.06, 0.1, 0.06, 0.03, 0.03])
    while step.max() > 2e-3:
        moved = False
        for i in free:
            for sgn in (1, -1):
                trial = cam.copy()
                trial[i] += sgn * step[i]
                val = loss(trial)
                if val < cur - 1e-6:
                    cam, cur, moved = trial, val, True
                    break
        if not moved:
            step *= 0.5
    return cam, cur


if a.view == "auto":
    starts = [initial(np.radians(y), np.radians(p_)) for y in range(-180, 180, 15) for p_ in (-15, 0, 15)]
    starts.sort(key=loss)
    CAM, _ = min((refine(c) for c in starts[:6]), key=lambda r: r[1])
else:
    known = [float(v) for v in a.view.split(",")]
    cam0 = initial(np.radians(known[0]), np.radians(known[1]))
    if len(known) > 2:  # perspective strength is known too: only fit the framing
        cam0[3] = known[2]
        cam0 = initial_framing(cam0)
    CAM, _ = refine(cam0, free=(5, 6, 4) if len(known) > 2 else (5, 6, 4, 3))
sil, _ = silhouette(CAM)
print("camera yaw %.1f pitch %.1f roll %.1f persp %.3f  iou %.3f" % (
    *np.degrees(CAM[:3]), CAM[3], (sil & small).sum() / (sil | small).sum()))
F = rot(*CAM[:3])[[2, 0, 1]]  # rows: toward-camera, right, up

# --- visibility from the reference camera ------------------------------------------
uv, depth = project(V, CAM)
Z = 512
# splat the vertices plus points inside every face, so the depth map has no pinholes
tri = V[Fc]
inside = [tri.mean(axis=1)] + [tri @ np.roll([0.6, 0.2, 0.2], k) for k in range(3)] \
    + [(tri[:, k] + tri[:, (k + 1) % 3]) / 2 for k in range(3)]
cuv, cdepth = project(np.concatenate(inside), CAM)
zbuf = splat_depth(np.clip(np.concatenate([uv, cuv]), 0, 0.9999), np.concatenate([depth, cdepth]), Z)
zbuf = ndimage.grey_dilation(zbuf, size=3)
span = depth.max() - depth.min()
eps = 0.02 * span
# depth discontinuities (one part in front of another): colours there are unreliable
zf = ndimage.grey_closing(np.where(np.isfinite(zbuf), zbuf, depth.min()), size=5)
edge = (ndimage.maximum_filter(zf, size=5) - ndimage.minimum_filter(zf, size=5)) > 0.12 * span
edge = ndimage.binary_dilation(edge, iterations=3)
normals = np.asarray(mesh.vertex_normals)
facing = normals @ F[0]
inner = ndimage.binary_erosion(mask, iterations=max(2, W // 110))
ij = np.clip((uv * Z).astype(np.int64), 0, Z - 1)
pij = np.clip((uv * [W, H]).astype(np.int64), 0, [W - 1, H - 1])
visible = ((facing > 0.3) & (depth >= zbuf[ij[:, 1], ij[:, 0]] - eps) & inner[pij[:, 1], pij[:, 0]]
           & ~edge[ij[:, 1], ij[:, 0]])

# close pinholes: a camera-facing vertex surrounded by visible ones is visible too
e_all = mesh.edges_unique
for _ in range(3):
    seen = np.zeros(len(V))
    cnt = np.zeros(len(V))
    for i, j in ((0, 1), (1, 0)):
        np.add.at(seen, e_all[:, i], visible[e_all[:, j]])
        np.add.at(cnt, e_all[:, i], 1)
    visible |= (facing > 0.2) & (seen >= 0.6 * np.maximum(cnt, 1)) & inner[pij[:, 1], pij[:, 0]]
seen_directly = visible.copy()

# --- left/right mirror: the side turned away from the camera borrows the side that faces it --------
mirror_ok = np.zeros(len(V), bool)
uv_m, pij_m, cx = uv, pij, 0.0
if not a.no_mirror:
    tree_v = cKDTree(V)
    sub = V[:: max(1, len(V) // 4000)]

    def asym(c):
        # median, so a tail that swings to one side does not hide an otherwise symmetric body
        return np.median(tree_v.query(sub * [-1, 1, 1] + [2 * c, 0, 0])[0])

    cx = (V[:, 0].max() + V[:, 0].min()) / 2
    width = V[:, 0].max() - V[:, 0].min()
    cx = min((cx + t * width for t in np.linspace(-0.06, 0.06, 25)), key=asym)
    err = asym(cx) / width
    print("mirror plane x=%.3f asymmetry %.4f" % (cx, err))
    if err < 0.01 and abs(np.degrees(CAM[0])) > 5:
        # test the mirrored point itself against the camera: no snapping, so the result is coherent
        Vm = V * [-1, 1, 1] + [2 * cx, 0, 0]
        uv_m, depth_m = project(Vm, CAM)
        ij_m = np.clip((uv_m * Z).astype(np.int64), 0, Z - 1)
        pij_m = np.clip((uv_m * [W, H]).astype(np.int64), 0, [W - 1, H - 1])
        facing_m = (normals * [-1, 1, 1]) @ F[0]
        on_surface = tree_v.query(Vm)[0] < 0.012 * width  # parts that are not symmetric have no mirror image
        mirror_ok = ((facing_m > 0.3) & (depth_m >= zbuf[ij_m[:, 1], ij_m[:, 0]] - 2 * eps) & on_surface
                     & inner[pij_m[:, 1], pij_m[:, 0]] & ~edge[ij_m[:, 1], ij_m[:, 0]])
# split a little past the middle so centred details (mouth, forehead mark) stay in one piece
far = ((V[:, 0] - cx) * np.sign(np.sin(CAM[0])) < -a.split * (V[:, 0].max() - V[:, 0].min())
       if mirror_ok.any() else np.zeros(len(V), bool))
mirror_ok &= far  # the far half prefers the mirror; where the mirror has no answer it keeps its own view
side_facing = np.where(far, (normals * [-1, 1, 1]) @ F[0], facing)  # how squarely each vertex meets its camera

# --- colours ------------------------------------------------------------------------
rgb = np.asarray(img).astype(np.float32) / 255.0
vcol = np.where(mirror_ok[:, None], rgb[pij_m[:, 1], pij_m[:, 0]], rgb[pij[:, 1], pij[:, 0]])
visible = visible | mirror_ok  # from here on: "has a colour from the image"
# Hidden surface takes the colour of the nearest *clean* visible vertex, measured along the surface,
# so the back of the head continues the head and the back of a wing continues that wing.
edges = mesh.edges_unique
length = mesh.edges_unique_length
diff = np.abs(vcol[edges[:, 0]] - vcol[edges[:, 1]]).max(axis=1)
rough = np.zeros(len(V))
np.maximum.at(rough, edges[:, 0], diff)
np.maximum.at(rough, edges[:, 1], diff)
both = visible[edges[:, 0]] & visible[edges[:, 1]]
rim = np.zeros(len(V), bool)  # visible vertices touching hidden ones sit on unreliable pixels
rim[edges[~both].ravel()] = True
for _ in range(2):
    rim[edges[rim[edges].any(axis=1)].ravel()] = True
clean = visible & (rough < 0.08) & ~rim
if clean.sum() < 50:
    clean = visible
# Parts meet in concave creases (a wing root, the neck). Crossing one is made expensive, so colour
# spreads around the part a hidden vertex belongs to instead of leaking in from its neighbour.
dvec = V[edges[:, 1]] - V[edges[:, 0]]
concave = np.maximum(0.0, -np.einsum("ij,ij->i", normals[edges[:, 1]] - normals[edges[:, 0]], dvec) / length)
length = length * (1.0 + a.crease * concave)
by_crease = length
# A wing can also join the back in a smooth fillet with no crease at all. What still tells the two apart
# is how thick they are, so a change of thickness along the way costs extra as well.
radius = thickness(V, normals, 2 * EXTENT)
logr = np.log(radius)
for _ in range(3):  # the ball shrinks to nothing along a sharp edge; that is not a different part
    np.maximum.at(logr, edges[:, 0], logr[edges[:, 1]])
    np.maximum.at(logr, edges[:, 1], logr[edges[:, 0]])
for _ in range(8):
    acc = np.zeros(len(V))
    cnt = np.zeros(len(V))
    for i, j in ((0, 1), (1, 0)):
        np.add.at(acc, edges[:, i], logr[edges[:, j]])
        np.add.at(cnt, edges[:, i], 1)
    logr = 0.5 * logr + 0.5 * acc / np.maximum(cnt, 1)
step = np.abs(logr[edges[:, 0]] - logr[edges[:, 1]])
length = length + a.part * 2 * EXTENT * np.maximum(0.0, step - 0.02)


def nearest_source(cost, sources, handicap=None):
    """Distance along the surface to the nearest source vertex, and which one it is. `handicap` is an
    extra distance per source, as if that source started further away."""
    n = len(V)
    idx = np.flatnonzero(sources)
    extra = np.zeros(len(idx)) if handicap is None else handicap[idx]
    # one extra node (n) joined to every source, so a single search handles the handicaps
    rows = np.concatenate([edges[:, 0], edges[:, 1], np.full(len(idx), n)])
    cols = np.concatenate([edges[:, 1], edges[:, 0], idx])
    graph = coo_matrix((np.concatenate([cost, cost, extra + 1e-9]), (rows, cols)), shape=(n + 1, n + 1)).tocsr()
    dist, before = dijkstra(graph, indices=n, return_predecessors=True)
    src = np.arange(n + 1)
    src[before < 0] = -1
    while True:  # walk every vertex back to the source its path starts from
        step_back = np.where(src >= 0, before[np.maximum(src, 0)], n)
        go = (step_back != n) & (step_back >= 0)
        if not go.any():
            break
        src[go] = step_back[go]
    return dist[:n], src[:n]


def rarity(colours, k=6):
    """0 for vertices of the commonest colour, up to 1 for a colour almost nothing else has."""
    centres = colours[[0]]
    for _ in range(k - 1):  # farthest-point start, so the result does not depend on chance
        far_ = np.linalg.norm(colours[:, None] - centres[None], axis=2).min(axis=1).argmax()
        centres = np.concatenate([centres, colours[[far_]]])
    for _ in range(8):
        label = np.linalg.norm(colours[:, None] - centres[None], axis=2).argmin(axis=1)
        centres = np.stack([colours[label == i].mean(axis=0) if (label == i).any() else centres[i]
                            for i in range(len(centres))])
    share = np.bincount(label, minlength=len(centres)) / len(label)
    return 1.0 - share[label] / share.max()


handicap = np.zeros(len(V))
handicap[clean] = a.rare * 2 * EXTENT * rarity(vcol[clean])
d_clean, n_clean = nearest_source(length, clean, handicap)
# Small parts (horns, crests) have no clean interior: let their own rim win when it is much closer
# and about as thick as the spot being coloured (so a wing's rim does not claim the back next to it).
smooth_vis = visible & (rough < 0.08)
d_any, n_any = nearest_source(by_crease, smooth_vis if smooth_vis.any() else visible)
reach = 0.03 * np.linalg.norm(V.max(axis=0) - V.min(axis=0))
own = (d_any + reach < d_clean) & (d_any < 2 * reach) & (np.abs(logr - logr[n_any]) < 0.6)
nearest = np.where(own, n_any, n_clean)
hid = np.flatnonzero(~visible)
ok = nearest[hid] >= 0
vcol[hid[ok]] = vcol[nearest[hid[ok]]]
if (~ok).any():  # pieces not connected to anything visible
    tree = cKDTree(V[clean])
    vcol[hid[~ok]] = vcol[np.flatnonzero(clean)[tree.query(V[hid[~ok]])[1]]]
# The back of a thin part (a wing, a fin, a horn) shows what its front shows: look straight through it.
across, opposite = cKDTree(V).query(V - 2 * radius[:, None] * normals)
through = (~visible & (radius < 0.025 * 2 * EXTENT) & (across < radius)
           & (side_facing[opposite] > 0.1) & (side_facing < side_facing[opposite])
           & (np.einsum("ij,ij->i", normals, normals[opposite]) < -0.3))
vcol[through] = vcol[opposite[through]]
hidden = ~visible
for _ in range(3):  # soften the borders between filled regions
    acc = np.zeros_like(vcol)
    cnt = np.zeros(len(V))
    for i, j in ((0, 1), (1, 0)):
        np.add.at(acc, edges[:, i], vcol[edges[:, j]])
        np.add.at(cnt, edges[:, i], 1)
    avg = acc / np.maximum(cnt, 1)[:, None]
    vcol[hidden] = 0.5 * vcol[hidden] + 0.5 * avg[hidden]

# --- build textured mesh: faces seen directly or through the mirror use the image, the rest vertex colours --
N = len(V)
f_own = seen_directly[Fc].all(axis=1)  # also used on the mirrored half where the mirror has no answer
f_mir = mirror_ok[Fc].all(axis=1)
mode = np.where(f_mir, 1, np.where(f_own, 0, 2))  # 0 image, 1 mirrored image, 2 vertex colour
T = a.tex
tex = np.asarray(img.resize((T, T), Image.LANCZOS)).copy()
# bleed foreground colours outward so filtering never picks up the white background
m_small = np.asarray(Image.fromarray(mask).resize((T, T), Image.NEAREST))
_, (iy, ix) = ndimage.distance_transform_edt(~ndimage.binary_erosion(m_small, iterations=2), return_indices=True)
tex = tex[iy, ix]
tex[:8, :8] = 255  # white texel block for vertex-coloured faces

new_faces = Fc + mode[:, None] * N
pos = np.concatenate([V, V, V])
nor = np.concatenate([normals, normals, normals])
flip = lambda t: np.stack([t[:, 0], 1.0 - t[:, 1]], axis=1)
uvs = np.concatenate([flip(uv), flip(uv_m), np.tile([[4.0 / T, 1.0 - 4.0 / T]], (N, 1))])
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
cols = np.concatenate([np.ones((2 * N, 3), np.float32), lin(vcol)])
used = np.unique(new_faces)
remap = np.full(3 * N, -1, np.int64)
remap[used] = np.arange(len(used))
pos, nor, uvs, cols, new_faces = pos[used], nor[used], uvs[used], cols[used], remap[new_faces]
face_vis = mode < 2

# --- upright, feet on the ground, facing +z, height 1 -------------------------------
if a.yaw:
    t = np.radians(a.yaw)
    Ry = np.array([[np.cos(t), 0, np.sin(t)], [0, 1, 0], [-np.sin(t), 0, np.cos(t)]])
    pos, nor = pos @ Ry.T, nor @ Ry.T
h = pos[:, 1].max() - pos[:, 1].min()
pos = pos / h
pos[:, 1] -= pos[:, 1].min()
pos[:, 0] -= (pos[:, 0].max() + pos[:, 0].min()) / 2
pos[:, 2] -= (pos[:, 2].max() + pos[:, 2].min()) / 2

material = trimesh.visual.material.PBRMaterial(
    baseColorTexture=Image.fromarray(tex), metallicFactor=0.0, roughnessFactor=0.9, doubleSided=False)
out = trimesh.Trimesh(pos, new_faces, vertex_normals=nor, process=False)
out.visual = trimesh.visual.TextureVisuals(uv=uvs, material=material)
out.visual.vertex_attributes["color"] = np.concatenate([cols, np.ones((len(cols), 1))], axis=1).astype(np.float32)
data = trimesh.Scene(out).export(file_type="glb")
with open(a.out, "wb") as fh:
    fh.write(data)
print(json.dumps({"verts": int(len(pos)), "faces": int(len(new_faces)), "visible_faces": int(face_vis.sum()),
                  "bytes": len(data)}))
if a.debug:
    dbg = np.zeros((R, R, 3), np.uint8)
    dbg[..., 0] = sil * 255
    dbg[..., 1] = small * 255
    Image.fromarray(dbg).resize((512, 512), Image.NEAREST).save(a.debug)
