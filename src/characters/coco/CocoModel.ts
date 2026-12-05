import {
  BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DataTexture, Float32BufferAttribute,
  Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, Raycaster,
  RepeatWrapping, RGBAFormat, Shape, SkeletonHelper, SkinnedMesh, SphereGeometry, TubeGeometry,
  Uint16BufferAttribute, Vector3, type Material, type Object3D, type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ResourceManager } from '../../resources/ResourceManager';
import { SeededRandom } from '../../scene/tree/SeededRandom';
import { createCocoEyes } from './CocoEyes';

const assets = import.meta.env.BASE_URL + 'models/';
export const privateCocoUrl = import.meta.env.VITE_PRIVATE_COCO_URL as string | undefined;
const required = ['Pelvis','Spine','Chest','Neck','Head','Ear_L','Ear_R',
  ...['FrontL','FrontR','HindL','HindR'].flatMap(leg => ['Upper','Lower','Paw'].map(part => leg+part)),
  ...Array.from({ length: 6 }, (_, i) => 'Tail'+(i+1))];

function ownModel(owner: ResourceManager, root: Object3D) {
  root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    owner.own(object.geometry);
    if (object instanceof SkinnedMesh) owner.own(object.skeleton);
    const materials: Material[] = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      owner.own(material);
      for (const value of Object.values(material)) {
        if (value?.isTexture === true) owner.own(value as Texture);
      }
    }
  });
}

function shadowTexture(owner: ResourceManager) {
  const size = 128;
  const data = new Uint8Array(size*size*4);
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const px = (x+.5)/size*2-1, py = (y+.5)/size*2-1;
    data[(y*size+x)*4+3] = Math.round(124*Math.max(0,1-Math.hypot(px,py))**1.65);
  }
  const texture = owner.own(new DataTexture(data,size,size,RGBAFormat));
  texture.needsUpdate = true;
  return texture;
}

function muzzleSurface(coat: SkinnedMesh, head: Object3D) {
  // Facial details are fitted to the undeformed coat, including the reduced mesh.
  const rest = new Mesh(coat.geometry, coat.material);
  head.updateWorldMatrix(true,false);
  coat.updateWorldMatrix(true, false);
  rest.matrixWorld.copy(coat.matrixWorld);
  const ray = new Raycaster();
  const forward = new Vector3(0,0,-1).transformDirection(head.matrixWorld);
  return (x: number, y: number, offset = 0) => {
    ray.set(head.localToWorld(new Vector3(x,y,.16)),forward);
    const hit = ray.intersectObject(rest,false)[0];
    const z = hit ? head.worldToLocal(hit.point).z : .095;
    return new Vector3(x,y,z+offset);
  };
}

function noseGeometry() {
  const outline = new Shape();
  outline.moveTo(0,-.0068);
  outline.bezierCurveTo(.003,-.0068,.004,-.0034,.008,-.0016);
  outline.bezierCurveTo(.015,.0013,.013,.0068,.008,.0064);
  outline.bezierCurveTo(.0049,.0063,.002,.0052,0,.0054);
  outline.bezierCurveTo(-.002,.0052,-.0049,.0063,-.008,.0064);
  outline.bezierCurveTo(-.013,.0068,-.015,.0013,-.008,-.0016);
  outline.bezierCurveTo(-.004,-.0034,-.003,-.0068,0,-.0068);
  const edge = outline.getSpacedPoints(36).slice(0,-1);
  const positions = [0,0,.0048], colors = [.79,.68,.73], indices: number[] = [];
  for (const radius of [.25,.52,.78,1]) for (const { x,y } of edge) {
    const px = x*radius, py = y*radius;
    const nostrils = Math.exp(-(((Math.abs(px)-.0068)/.0032)**2+((py+.0008)/.0022)**2));
    positions.push(px,py,.0057*Math.sqrt(1-radius**2)-.0009*(1+nostrils));
    const tone = .86-.44*nostrils-.28*radius+.06*py/.0068;
    colors.push(tone,tone*.87,tone*.94);
  }
  const n = edge.length;
  for (let i=0; i<n; i++) {
    const next = (i+1)%n;
    indices.push(0,1+i,1+next);
    for (let ring=0; ring<3; ring++) {
      const a=1+ring*n+i, b=1+ring*n+next;
      indices.push(a,a+n,b+n,a,b+n,b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function taperedWhisker(curve: CatmullRomCurve3, radius: number) {
  const segments = 16, sides = 5;
  const geometry = new TubeGeometry(curve,segments,radius,sides,false);
  const positions = geometry.attributes.position;
  const center = new Vector3(), point = new Vector3();
  for (let i=0; i<=segments; i++) {
    const progress = i/segments;
    curve.getPointAt(progress,center);
    for (let side=0; side<=sides; side++) {
      const index = i*(sides+1)+side;
      point.fromBufferAttribute(positions,index).lerp(center,.84*progress**1.2);
      positions.setXYZ(index,point.x,point.y,point.z);
    }
  }
  return geometry;
}

function furTexture(owner: ResourceManager) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(256,256);
  const rng = new SeededRandom(904);
  const strands = Array.from({ length: 256 }, () => rng.range(-26,26));
  for (let y=0; y<256; y++) for (let x=0; x<256; x++) {
    const value = 124 + strands[(x + Math.floor(3*Math.sin(Math.PI*y/128)) + 256)%256] *
      (.65+.35*Math.sin(y/17+x)) + rng.range(-10,10);
    const i = (y*256+x)*4;
    image.data[i] = image.data[i+2] = value;
    image.data[i+1] = 215 + (value-124)*.67;
    image.data[i+3] = 255;
  }
  ctx.putImageData(image,0,0);
  const texture = owner.own(new CanvasTexture(canvas));
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(7,6);
  return texture;
}

function furCards(owner: ResourceManager, coat: SkinnedMesh, count: number) {
  const rng = new SeededRandom(5012);
  const geometry = coat.geometry;
  const attrs = geometry.attributes;
  const point = new Vector3(), normal = new Vector3(), across = new Vector3(), tangent = new Vector3();
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], joints: number[] = [], weights: number[] = [];
  for (let i=0; i<count; i++) {
    const v = Math.floor(rng.float()*attrs.position.count);
    point.fromBufferAttribute(attrs.position,v);
    normal.fromBufferAttribute(attrs.normal,v);
    tangent.set(rng.range(-.4,.4),-.5,-.7);
    tangent.addScaledVector(normal,-normal.dot(tangent)).normalize();
    across.crossVectors(normal,tangent).multiplyScalar(.00029);
    const length = rng.range(.0017,.0048) * (attrs.color.getX(v) > .2 ? 1.55 : 1);
    const tip = point.clone().addScaledVector(normal,length*.54).addScaledVector(tangent,length);
    for (const p of [point.clone().add(across),point.clone().sub(across),tip]) {
      positions.push(p.x,p.y,p.z);
      normals.push(normal.x,normal.y,normal.z);
      colors.push(attrs.color.getX(v)*.82,attrs.color.getY(v)*.82,attrs.color.getZ(v)*.82);
      const skin = attrs.skinIndex, weight = attrs.skinWeight;
      joints.push(skin.getX(v),skin.getY(v),skin.getZ(v),skin.getW(v));
      weights.push(weight.getX(v),weight.getY(v),weight.getZ(v),weight.getW(v));
    }
  }
  const cards = owner.own(new BufferGeometry());
  cards.setAttribute('position',new Float32BufferAttribute(positions,3));
  cards.setAttribute('normal',new Float32BufferAttribute(normals,3));
  cards.setAttribute('color',new Float32BufferAttribute(colors,3));
  cards.setAttribute('skinIndex',new Uint16BufferAttribute(joints,4));
  cards.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  const mesh = new SkinnedMesh(cards,owner.own(new MeshStandardMaterial({ vertexColors:true, side:2, roughness:.79,
    emissive:0x151421, emissiveIntensity:.13 })));
  mesh.bind(coat.skeleton,coat.bindMatrix);
  mesh.frustumCulled = false;
  return mesh;
}

const pawColors = {
  FrontL: [0x231b24,0x241c24,0x231b23,0x201b22,0x211b22],
  FrontR: [0x272027,0x251b23,0x251b23,0x221b21,0x30232a],
  HindL: [0x35262c,0xbe7984,0xcc8f92,0x42313a,0x3a2d33],
  HindR: [0x282127,0x221e22,0x251e23,0x261f21,0x231c25],
} as const;

export class CocoModel {
  readonly owner = new ResourceManager();
  readonly root = new Group();
  readonly bones = new Map<string,Object3D>();
  readonly eyes: ReturnType<typeof createCocoEyes>;
  readonly whiskers = new Group();
  readonly pickTarget: Mesh;
  readonly feet: Object3D[] = [];
  readonly fur?: SkinnedMesh;
  readonly furMap: Texture;
  readonly shadow: Mesh;
  readonly mat: Mesh;
  readonly skeleton: SkeletonHelper;
  private readonly coatMaterial: MeshStandardMaterial;
  constructor(readonly source: string, readonly model: Group, coat: SkinnedMesh, furCount: number) {
    ownModel(this.owner,model);
    this.root.add(model);
    this.root.name = 'Coco';
    this.root.userData.coco = true;
    for (const name of required) this.bones.set(name,model.getObjectByName(name)!);
    this.coatMaterial = coat.material as MeshStandardMaterial;
    this.coatMaterial.emissive = new Color(0x191e2d);
    this.coatMaterial.emissiveIntensity = .37;
    this.furMap = furTexture(this.owner);
    coat.frustumCulled = false;
    if (furCount && coat.geometry.attributes.color) {
      this.fur = furCards(this.owner,coat,furCount);
      coat.parent!.add(this.fur);
    }

    const head = this.bone('Head');
    const sphere = this.owner.own(new SphereGeometry(1,24,16));
    this.pickTarget = new Mesh(sphere, this.owner.own(new MeshBasicMaterial({ visible:false })));
    this.pickTarget.userData.coco = true;
    this.pickTarget.position.set(0,.25,.01);
    this.pickTarget.scale.set(.15,.25,.35);
    this.root.add(this.pickTarget);
    const physical = (color: number, roughness: number, clearcoat = .15) =>
      this.owner.own(new MeshPhysicalMaterial({ color,roughness,clearcoat,clearcoatRoughness:.27 }));

    const ellipsoid = (parent: Object3D, material: Material, coords: number[], scale: number[]) => {
      const mesh = new Mesh(sphere,material);
      mesh.position.fromArray(coords);
      mesh.scale.fromArray(scale);
      parent.add(mesh);
      return mesh;
    };

    const surface = muzzleSurface(coat,head);
    this.eyes = createCocoEyes(this.owner,head,source === 'Public' ? surface : undefined);
    if (source === 'Private') {
      const earMaterial = physical(0x483b42,.91,0);
      for (const [side,sign] of [['L',1],['R',-1]] as const) {
        const inner = ellipsoid(this.bone('Ear_'+side),earMaterial,[sign*.013,.037,.012],[.0165,.040,.005]);
        inner.rotation.z = -sign*.28;
      }
    }
    const noseMaterial = physical(0x3c2e35,.54,.2);
    noseMaterial.vertexColors = true;
    const nose = new Mesh(this.owner.own(noseGeometry()),noseMaterial);
    nose.position.copy(surface(0,-.005,.0007));
    nose.rotation.x = -.19;
    head.add(nose);

    const mouthParts = [taperedWhisker(new CatmullRomCurve3([
      surface(0,-.010,.0006),surface(0,-.014,.0007),surface(0,-.020,.0008),
    ]),.00085)];
    for (const sign of [-1,1]) {
      const lip = new CatmullRomCurve3([
        surface(0,-.020,.0008),surface(sign*.007,-.024,.001),
        surface(sign*.015,-.025,.001),surface(sign*.025,-.021,.0007),
      ]);
      mouthParts.push(taperedWhisker(lip,.00093));
    }
    head.add(new Mesh(this.owner.own(mergeGeometries(mouthParts)),physical(0x20171d,1,0)));
    mouthParts.forEach(geometry => geometry.dispose());

    const hairs: BufferGeometry[] = [];
    for (const sign of [-1,1]) for (let i=0; i<5; i++) {
      const start = surface(sign*(.019+i*.0031),-.0105-i*.0046,.0003);
      const middle = new Vector3(sign*(.059+i*.0015),-.007-i*.008,start.z+.011);
      const end = new Vector3(sign*(.092+Math.sin(i*.95+.22*sign)*.018),.008-i*.019,start.z+.014-i*.001);
      hairs.push(taperedWhisker(new CatmullRomCurve3([start,middle,end]),.00039-i*.000026));
    }
    const whiskers = new Mesh(this.owner.own(mergeGeometries(hairs)),physical(0xd4c7b4,.72,.04));
    hairs.forEach(geometry => geometry.dispose());
    this.whiskers.add(whiskers);
    head.add(this.whiskers);

    for (const leg of ['FrontL','FrontR','HindL','HindR'] as const) {
      const paw = this.bone(leg+'Paw');
      const front = leg.startsWith('Front');
      const y = front ? -.041 : -.078;
      const z = front ? .024 : .047;
      ellipsoid(paw,physical(pawColors[leg][0],.57),[0,y+.0016,z-.015],[.013,.0034,.013]);
      for (let i=0; i<4; i++) {
        ellipsoid(paw,physical(pawColors[leg][i+1],.55),[(i-1.5)*.010,y+.0014,z+.005+Math.sin(i*Math.PI/3)*.004],
          [.0051,.0032,.0072]);
      }
      const sole = new Group();
      sole.position.set(0,y,z);
      paw.add(sole);
      this.feet.push(sole);
    }

    this.shadow = new Mesh(this.owner.own(new PlaneGeometry(.65,1.04)),
      this.owner.own(new MeshBasicMaterial({ map:shadowTexture(this.owner), transparent:true, depthWrite:false,
        polygonOffset:true, polygonOffsetFactor:-1 })));
    this.shadow.rotation.x = -Math.PI/2;
    this.root.add(this.shadow);
    const fabric = physical(0x642535,.98,0);
    fabric.bumpMap = this.furMap;
    fabric.bumpScale = .002;
    const cushionGeometry = this.owner.own(new SphereGeometry(1,48,24).scale(.32,.043,.55));
    this.mat = new Mesh(cushionGeometry,fabric);
    const hem = new CatmullRomCurve3(Array.from({ length:48 },(_,i) => {
      const angle = i/48*Math.PI*2;
      return new Vector3(Math.cos(angle)*.311,-.010,Math.sin(angle)*.535);
    }),true);
    const piping = new Mesh(this.owner.own(new TubeGeometry(hem,96,.0034,6,true)),physical(0x9d7751,.88,0));
    this.mat.add(piping);
    this.skeleton = this.owner.own(new SkeletonHelper(model));
    // SkeletonHelper already reads the rig's world matrix.
    this.skeleton.visible = false;
    if (!Array.isArray(this.skeleton.material)) this.skeleton.material.depthTest = false;
    this.skeleton.renderOrder = 3;
  }

  bone(name: string) { return this.bones.get(name)!; }

  configure(fur: boolean, detail: boolean, debug: boolean) {
    if (this.fur) this.fur.visible = fur && detail;
    const next = fur ? this.furMap : null;
    if (this.coatMaterial.bumpMap !== next) {
      this.coatMaterial.bumpMap = this.coatMaterial.roughnessMap = next;
      this.coatMaterial.bumpScale = .00036;
      this.coatMaterial.needsUpdate = true;
    }
    this.whiskers.visible = detail;
    this.skeleton.visible = debug;
  }

  dispose() {
    this.root.removeFromParent();
    this.mat.removeFromParent();
    this.skeleton.removeFromParent();
    this.owner.dispose();
  }
}

export async function loadCoco(low: boolean, furCount: number, appearance: string, signal: AbortSignal) {
  const publicUrl = assets + (low ? 'coco-low.glb' : 'coco.glb');
  const urls = appearance === 'Private' && privateCocoUrl ? [privateCocoUrl,publicUrl] : [publicUrl];
  for (const url of urls) {
    const owner = new ResourceManager();
    try {
      const response = await fetch(url,{ signal });
      if (!response.ok) throw new Error('Coco asset HTTP '+response.status);
      const data = await response.arrayBuffer();
      const { scene } = await new GLTFLoader().parseAsync(data,new URL('.',response.url).href);
      ownModel(owner,scene);
      signal.throwIfAborted();
      const coat = scene.getObjectByName('Coat');
      if (!(coat instanceof SkinnedMesh) || !(coat.material instanceof MeshStandardMaterial) ||
          !required.every(name => scene.getObjectByName(name)?.type === 'Bone')) {
        throw new Error('Coco GLB is missing its coat or required joints');
      }
      const model = new CocoModel(url === publicUrl ? 'Public' : 'Private',scene,coat,furCount);
      // The successful model assumes ownership of the parsed resources.
      return model;
    } catch (error) {
      owner.dispose();
      if (signal.aborted || url === publicUrl) throw error;
    }
  }
  throw new Error('No Coco asset available');
}
