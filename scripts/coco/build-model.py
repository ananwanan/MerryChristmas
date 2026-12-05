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


def rotation(pitch=0, yaw=0, roll=0):
    cx, sx = np.cos(pitch), np.sin(pitch)
    cy, sy = np.cos(yaw), np.sin(yaw)
    cz, sz = np.cos(roll), np.sin(roll)
    return (np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @
            np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @
            np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]))


def shape(joint, center, radii, pitch=0, roll=0, blend=.018):
    shapes.append((joint, np.array(center), np.array(radii), rotation(pitch=pitch, roll=roll), blend))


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

shape(pelvis, (0, .255, -.174), (.084, .084, .106))
shape(spine, (0, .258, -.039), (.074, .070, .164), .04, blend=.024)
shape(chest, (0, .267, .094), (.084, .082, .106), .16, blend=.026)
shape(neck, (0, .321, .179), (.064, .083, .064), .52, blend=.022)
shape(head, (0, .387, .237), (.083, .069, .077), blend=.019)
shape(head, (0, .360, .268), (.073, .045, .052), blend=.017)
shape(head, (0, .361, .292), (.025, .036, .036), -.24, blend=.015)
shape(head, (0, .336, .290), (.037, .021, .026), blend=.012)

ears = []
paws = []
for side, sign in [('L', 1), ('R', -1)]:
    ear = bone('Ear_' + side, head, (sign * .053, .429, .222))
    shape(head, (sign * .022, .349, .301), (.027, .021, .030), roll=-sign*.21, blend=.014)
    for y, center_x, center_z, width, height, depth in [
        (.449, .053, .222, .034, .029, .026), (.472, .062, .221, .024, .026, .020),
        (.490, .071, .220, .014, .018, .014), (.500, .078, .219, .008, .011, .009)
    ]:
        shape(ear, (sign*center_x, y, center_z), (width, height, depth), roll=-sign*.27, blend=.012)
    ears.append((np.array([sign*.064, .469, .247]), np.array([.017, .029, .014]), rotation(yaw=sign*.10, roll=-sign*.31)))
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
        sole = np.array([x, .012, points[3][2] + .015])
        shape(parent, sole, (.030 if front else .031, .015, .035), blend=.011)
        paws.append((parent, sole))

tail_points = [(0, .279, -.249), (0, .267, -.326), (0, .237, -.405), (0, .227, -.484),
               (0, .248, -.548), (0, .290, -.592), (0, .329, -.605)]
parent = pelvis
for i, (start, end) in enumerate(zip(tail_points, tail_points[1:])):
    parent = bone(f'Tail{i + 1}', parent, start)
tail_joints = [i for i, (name, _, _) in enumerate(bones) if name.startswith('Tail')]


def distance(points, center, radii, rotation):
    p = (points - center) @ rotation
    k0 = np.linalg.norm(p / radii, axis=-1)
    k1 = np.linalg.norm(p / radii ** 2, axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-8)


def smooth_min(a, b, radius):
    h = np.maximum(radius - np.abs(a - b), 0) / radius
    return np.minimum(a, b) - h * h * radius * .25


def tail_segments():
    """Sample a continuous taper through the existing joint pivot positions."""
    points = np.array([tail_points[0], *tail_points, tail_points[-1]])
    radii = np.array([.033, .031, .029, .026, .022, .018, .013])
    for i in range(len(tail_points) - 1):
        a, b, c, d = points[i:i+4]
        def position(t):
            return .5 * ((2*b) + (-a+c)*t + (2*a-5*b+4*c-d)*t*t + (-a+3*b-3*c+d)*t*t*t)
        for sample in range(4):
            start, end = sample/4, (sample+1)/4
            yield tail_joints[i], position(start), position(end), np.interp([start, end], [0, 1], radii[i:i+2])


def tail_distance(points, start, end, radii):
    delta = points - start
    axis = end - start
    t = np.clip(np.sum(delta*axis, axis=-1) / np.dot(axis, axis), 0, 1)
    radius = radii[0] + t*(radii[1]-radii[0])
    return np.linalg.norm(delta - t[..., None]*axis, axis=-1) - radius


def mask(value, edge):
    t = np.clip(value / edge * .5 + .5, 0, 1)
    return t * t * (3 - 2 * t)


def coat(vertices):
    x, y, z = vertices.T
    noise = np.sin(491*x + 123*y)*np.sin(312*z - 211*y)
    offset = x + .006 + .014*np.sin((y-.24)*20)
    collar_width = .057*mask(y-.255, .092) + .010
    bib = np.minimum.reduce([collar_width-abs(offset), y-.17, .322-y, z-.169-.38*abs(offset), .281-z])
    chin = 1 - np.sqrt(((x + .002)/.032)**2 + ((y-.332)/.015)**2 + ((z-.311)/.025)**2)
    belly = np.minimum(.049 - abs(x - .009), np.minimum(.213 - y, .080 - abs(z + .034)))
    sock = np.minimum(.039 - y, np.minimum(x - .025, z - .135 + .008*np.sin(x*120)))
    tip = np.minimum(.021-y, np.minimum(-x-.044, z-.163))
    white = np.maximum.reduce([mask(bib + noise*.0035, .008), mask(chin + noise*.09, .24),
                               mask(belly + noise*.005, .008), mask(sock + noise*.002, .005), mask(tip, .003)])

    warm = (mask(y-.365, .125)*mask(z-.137, .10))[:, None]
    black = np.array([.013, .012, .016]) + warm*np.array([.007, .005, .009])
    cream = np.array([.68, .60, .49])
    color = black + white[:, None]*(cream-black)
    for center, _, basis in ears:
        u, v, w = ((vertices-center) @ basis).T
        taper = .017 - .004*mask(v, .023)
        inner = 1-np.sqrt((u/taper)**2+(v/.029)**2)
        tint = mask(inner + .07*noise, .23)*mask(w+.02, .007)*mask(y-.441, .008)
        color += tint[:, None]*(np.array([.20, .091, .085])-color)
    return (color*(1 + noise[:, None]*.055)).astype('<f4')


def export(step, destination):
    origin = np.array([-.133, -.035, -.652])
    stop = np.array([.133, .558, .373])
    axes = [np.arange(a, b, step) for a, b in zip(origin, stop)]
    points = np.stack(np.meshgrid(*axes, indexing='ij'), -1).astype(np.float32)
    field = np.full(points.shape[:-1], 1.0, dtype=np.float32)
    for _, center, radii, basis, blend in shapes:
        field = smooth_min(field, distance(points, center, radii, basis), blend)
    tail_end = np.searchsorted(axes[2], -.207)
    tail_field = np.full(field[:, :, :tail_end].shape, 1.0, dtype=np.float32)
    for _, start, end, radii in tail_segments():
        tail_field = np.minimum(tail_field, tail_distance(points[:, :, :tail_end], start, end, radii))
    field[:, :, :tail_end] = smooth_min(field[:, :, :tail_end], tail_field, .019)
    for center, radii, basis in ears:
        field = -smooth_min(-field, distance(points, center, radii, basis), .004)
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
    for joint, center, radii, basis, _ in shapes:
        distances[:, joint] = np.minimum(distances[:, joint], distance(vertices, center, radii, basis))
    for joint, start, end, radii in tail_segments():
        distances[:, joint] = np.minimum(distances[:, joint], tail_distance(vertices, start, end, radii))
    for joint, center in paws:
        local = vertices - center
        sole = mask(.018-local[:, 1], .020)*mask(.042 - np.hypot(local[:, 0], local[:, 2]), .012)
        distances[:, joint] -= sole*.075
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
