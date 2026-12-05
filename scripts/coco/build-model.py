"""Build the original public Coco fallback GLB from an implicit surface.

Requires NumPy and scikit-image. Coordinates are metres, with +Z forward.
No texture, photograph, or external mesh is consumed.
"""
import json
import struct
from pathlib import Path

import numpy as np
from skimage.measure import marching_cubes


bones = []
shapes = []


def bone(name, parent, position):
    bones.append((name, parent, np.array(position)))
    return len(bones) - 1


def shape(joint, center, radii, pitch=0, roll=0):
    cx, sx = np.cos(pitch), np.sin(pitch)
    cz, sz = np.cos(roll), np.sin(roll)
    rotation = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array(
        [[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    shapes.append((joint, np.array(center), np.array(radii), rotation))


def segment(joint, start, end, width, depth):
    start, end = np.array(start), np.array(end)
    direction = end - start
    shape(joint, (start + end) / 2, (width, np.linalg.norm(direction) / 2 + width * .50, depth),
          np.arctan2(direction[2], direction[1]))


pelvis = bone("Pelvis", None, (0, .265, -.192))
spine = bone("Spine", pelvis, (0, .269, -.07))
chest = bone("Chest", spine, (0, .267, .10))
neck = bone("Neck", chest, (0, .295, .164))
head = bone("Head", neck, (0, .368, .227))

shape(pelvis, (0, .267, -.175), (.081, .091, .099))
shape(spine, (0, .262, -.046), (.075, .081, .167))
shape(chest, (0, .27, .101), (.080, .099, .106))
shape(neck, (0, .319, .179), (.060, .088, .070), .44)
shape(head, (0, .387, .230), (.081, .073, .070))
shape(head, (0, .362, .267), (.065, .052, .058))
shape(head, (0, .354, .301), (.042, .025, .034))
shape(head, (0, .369, .286), (.029, .036, .042), -.35)

for side, sign in [('L', 1), ('R', -1)]:
    ear = bone('Ear_' + side, head, (sign * .053, .429, .222))
    # Narrower, rounded tip aligned along the outer edge.
    for y, center_x, width, depth in [(.444, .055, .036, .022), (.471, .064, .027, .018),
                                       (.497, .075, .015, .012), (.514, .082, .007, .007)]:
        shape(ear, (sign * center_x, y, .221 - (y - .44) * .13), (width, .026, depth), roll=-sign * .23)
    for front in (True, False):
        prefix = ('Front' if front else 'Hind') + side
        x = sign * (.055 if front else .059)
        points = ([(x, .264, .113), (x, .153, .095), (x, .042, .135), (x, .019, .151)] if front
                  else [(x, .258, -.182), (x, .160, -.129), (x, .079, -.217), (x, .020, -.185)])
        parent = chest if front else pelvis
        for i, name in enumerate(('Upper', 'Lower', 'Paw')):
            parent = bone(prefix + name, parent, points[i])
            width = ([.032, .023, .019] if front else [.049, .028, .018])[i]
            segment(parent, points[i], points[i + 1], width, width * 1.04)
        shape(parent, (x, .020, points[3][2] + .015), (.026, .020, .035))

tail_points = [(0, .279, -.249), (0, .267, -.326), (0, .237, -.405), (0, .227, -.484),
               (0, .248, -.548), (0, .290, -.592), (0, .329, -.605)]
parent = pelvis
for i, (start, end) in enumerate(zip(tail_points, tail_points[1:])):
    parent = bone(f'Tail{i + 1}', parent, start)
    radius = .024 - i * .0026
    segment(parent, start, end, radius, radius)


def distance(points, center, radii, rotation):
    p = (points - center) @ rotation
    k0 = np.linalg.norm(p / radii, axis=-1)
    k1 = np.linalg.norm(p / radii ** 2, axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-8)


def smooth_min(a, b, radius):
    h = np.maximum(radius - np.abs(a - b), 0) / radius
    return np.minimum(a, b) - h * h * radius * .25


def mask(value, edge):
    t = np.clip(value / edge * .5 + .5, 0, 1)
    return t * t * (3 - 2 * t)


def coat(vertices):
    x, y, z = vertices.T
    noise = np.sin(504*x + 123*y)*np.sin(311*z - 211*y)
    bib = np.minimum(.075 - abs(x + .008 + .03 * (y - .25)) - .31 * (.34 - y),
                     np.minimum(y - .161, np.minimum(.321 - y, np.minimum(.281-z, z - (.176 + .28 * abs(x))))))
    chin = 1 - np.sqrt(((x + .003)/.025)**2 + ((y-.332)/.011)**2 + ((z-.325)/.019)**2)
    belly = np.minimum(.059 - abs(x - .013), np.minimum(.213 - y, .070 - abs(z + .037)))
    toe = np.minimum(.024 - y, np.minimum(x - .040, z - .168))
    white = np.maximum.reduce([mask(bib + noise*.0025, .006), mask(chin, .16),
                               mask(belly + noise*.004, .006), mask(toe + noise*.001, .003)])
    black = np.array([.012, .011, .013])
    cream = np.array([.72, .638, .52])
    return ((black + white[:, None] * (cream - black)) * (1 + noise[:, None] * .10)).astype('<f4')


def export(step, destination):
    origin = np.array([-.133, -.035, -.652])
    stop = np.array([.133, .558, .373])
    axes = [np.arange(a, b, step) for a, b in zip(origin, stop)]
    points = np.stack(np.meshgrid(*axes, indexing='ij'), -1).astype(np.float32)
    field = np.full(points.shape[:-1], 1.0, dtype=np.float32)
    for _, center, radii, rotation in shapes:
        field = smooth_min(field, distance(points, center, radii, rotation), .018)
    for sign in (-1, 1):
        socket = distance(points, np.array([sign*.042, .397, .302]), np.array([.025, .016, .022]), np.eye(3))
        field = -smooth_min(-field, socket, .008)
    # Clip the soles at ground level and round the perimeter.
    field = -smooth_min(-field, points[..., 1], .005)
    vertices, faces, normals, _ = marching_cubes(field, 0, spacing=(step,)*3, gradient_direction='ascent')
    vertices += origin
    geometric = np.cross(vertices[faces[:,1]] - vertices[faces[:,0]], vertices[faces[:,2]] - vertices[faces[:,0]])
    # Validate winding against the outward field gradient.
    outward = vertices[faces[:,0]] - np.array([0,.27,-.05])
    if np.sum(geometric * outward) < 0:
        faces = faces[:, [0, 2, 1]]
        geometric *= -1
    if np.sum(geometric * normals[faces[:,0]]) < 0:
        normals *= -1

    distances = np.full((len(vertices), len(bones)), np.inf)
    for joint, center, radii, rotation in shapes:
        distances[:, joint] = np.minimum(distances[:, joint], distance(vertices, center, radii, rotation))
    joints = np.argsort(distances, axis=1)[:, :4]
    nearest = np.take_along_axis(distances, joints, axis=1)
    weights = np.exp(-(nearest - nearest[:, :1]) / .013)
    weights /= np.sum(weights, axis=1, keepdims=True)

    blob = bytearray()
    views, accessors = [], []
    def accessor(data, kind, component, bounds=False):
        blob.extend(b'\0' * (-len(blob) % 4))
        offset = len(blob)
        blob.extend(data.tobytes())
        views.append(dict(buffer=0, byteOffset=offset, byteLength=data.nbytes))
        entry = dict(bufferView=len(views)-1, componentType=component, count=len(data), type=kind)
        if bounds:
            entry.update(min=data.min(axis=0).tolist(), max=data.max(axis=0).tolist())
        accessors.append(entry)
        return len(accessors)-1

    uv = np.stack((np.arctan2(vertices[:,0], vertices[:,1]-.25) / (2*np.pi) + .5, (vertices[:,2]+.65)/1.04), 1)
    indices = accessor(faces.astype('<u4').ravel(), 'SCALAR', 5125)
    attr = dict(POSITION=accessor(vertices.astype('<f4'), 'VEC3', 5126, True),
                NORMAL=accessor(normals.astype('<f4'), 'VEC3', 5126),
                TEXCOORD_0=accessor(uv.astype('<f4'), 'VEC2', 5126),
                COLOR_0=accessor(coat(vertices), 'VEC3', 5126),
                JOINTS_0=accessor(joints.astype('<u2'), 'VEC4', 5123),
                WEIGHTS_0=accessor(weights.astype('<f4'), 'VEC4', 5126))
    nodes = [dict(name='Coat', mesh=0, skin=0)]
    matrices = []
    for index, (name, parent, position) in enumerate(bones):
        relative = position if parent is None else position - bones[parent][2]
        children = [i+1 for i, (_, p, _) in enumerate(bones) if p == index]
        nodes.append(dict(name=name, translation=relative.tolist()))
        if children:
            nodes[-1]['children'] = children
        matrix = np.eye(4, dtype='<f4')
        matrix[3,:3] = -position
        matrices.append(matrix.ravel())
    bind = accessor(np.array(matrices), 'MAT4', 5126)
    model = dict(asset=dict(version='2.0', generator='MerryChristmas Coco'), scene=0, scenes=[dict(nodes=[0,1])],
                 nodes=nodes, skins=[dict(joints=list(range(1,len(nodes))), skeleton=1, inverseBindMatrices=bind)],
                 meshes=[dict(primitives=[dict(attributes=attr, indices=indices, material=0)])],
                 materials=[dict(name='Short Coat', pbrMetallicRoughness=dict(roughnessFactor=.79, metallicFactor=0))],
                 buffers=[dict(byteLength=len(blob))], bufferViews=views, accessors=accessors)
    payload = json.dumps(model, separators=(',', ':')).encode()
    payload += b' ' * (-len(payload) % 4)
    blob.extend(b'\0' * (-len(blob) % 4))
    destination.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(payload) + len(blob)) +
                            struct.pack('<I4s', len(payload), b'JSON') + payload +
                            struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print(destination, len(vertices), 'vertices', len(faces), 'triangles')


if __name__ == '__main__':
    output = Path(__file__).resolve().parents[2] / 'public/models'
    output.mkdir(parents=True, exist_ok=True)
    export(.0048, output / 'coco.glb')
    export(.0084, output / 'coco-low.glb')
