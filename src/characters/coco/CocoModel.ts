import {
  BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color, DataTexture, Float32BufferAttribute,
  Group, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry,
  RepeatWrapping, RGBAFormat, SkeletonHelper, SkinnedMesh, SphereGeometry, SRGBColorSpace, TubeGeometry,
  Uint16BufferAttribute, Vector3, type Material, type Object3D, type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ResourceManager } from '../../resources/ResourceManager';
import { SeededRandom } from '../../scene/tree/SeededRandom';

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

function radialTexture(owner: ResourceManager, iris: boolean) {
  const size = 128;
  const data = new Uint8Array(size*size*4);
  const rng = new SeededRandom(1275);
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const px = (x+.5)/size*2-1, py = (y+.5)/size*2-1;
    const r = Math.hypot(px,py), theta = Math.atan2(py,px);
    const offset = (y*size+x)*4;
    if (iris) {
      const spokes = .18*Math.sin(57*theta+.95*Math.sin(15*r)) + .11*Math.sin(113*theta-3*r) + rng.range(-.06,.06);
      const rim = 1 - MathUtils.smoothstep(r,.77,1)*.75;
      const inner = 1 - MathUtils.smoothstep(r,.24,.72);
      data[offset] = (139 + 75*inner + spokes*128)*rim;
      data[offset+1] = (154 + 18*inner + spokes*104)*rim;
      data[offset+2] = (71 - 21*inner + spokes*72)*rim;
      data[offset+3] = 255;
    } else {
      data[offset+3] = Math.round(124*Math.max(0,1-r)**1.65);
    }
  }
  const texture = owner.own(new DataTexture(data,size,size,RGBAFormat));
  if (iris) texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function furTexture(owner: ResourceManager) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(256,256);
  const rng = new SeededRandom(904);
  const strands = Array.from({ length: 256 }, () => rng.range(-35,35));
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
  readonly eyes: { frame: Group; gaze: Group; pupil: Mesh; lid: Mesh }[] = [];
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
    this.coatMaterial.emissive = new Color(0x14131f);
    this.coatMaterial.emissiveIntensity = .55;
    this.furMap = furTexture(this.owner);
    coat.frustumCulled = false;
    if (furCount && coat.geometry.attributes.color) {
      this.fur = furCards(this.owner,coat,furCount);
      coat.parent!.add(this.fur);
    }

    const head = this.bone('Head');
    const sphere = this.owner.own(new SphereGeometry(1,24,16));
    const disk = this.owner.own(new CircleGeometry(1,40));
    this.pickTarget = new Mesh(sphere, this.owner.own(new MeshBasicMaterial({ visible:false })));
    this.pickTarget.userData.coco = true;
    this.pickTarget.position.set(0,.25,.01);
    this.pickTarget.scale.set(.15,.25,.35);
    this.root.add(this.pickTarget);
    const physical = (color: number, roughness: number, clearcoat = .15) =>
      this.owner.own(new MeshPhysicalMaterial({ color,roughness,clearcoat,clearcoatRoughness:.27 }));
    const eyeMaterial = physical(0x514d2a,.38,.28);
    const irisMaterial = physical(0xffffff,.51,.27);
    irisMaterial.map = radialTexture(this.owner,true);
    const pupilMaterial = physical(0x08090a,.29,.39);
    const skin = physical(0x171116,.42,.58);
    const lidMaterial = physical(0x131019,.92,0);
    const earMaterial = physical(0x483b42,.91,0);

    const ellipsoid = (parent: Object3D, material: Material, coords: number[], scale: number[]) => {
      const mesh = new Mesh(sphere,material);
      mesh.position.fromArray(coords);
      mesh.scale.fromArray(scale);
      parent.add(mesh);
      return mesh;
    };

    for (const side of ['L','R']) {
      const sign = side === 'L' ? 1 : -1;
      const eye = new Group(), gaze = new Group();
      eye.position.set(sign*.042,.029,.058);
      eye.rotation.set(-.045,sign*.16,sign*.16);
      head.add(eye);
      eye.add(gaze);
      ellipsoid(gaze,eyeMaterial,[0,0,.006],[.024,.014,.010]);
      const iris = new Mesh(disk,irisMaterial);
      iris.position.z = .0162;
      iris.scale.set(.0145,.0135,1);
      gaze.add(iris);
      const pupil = ellipsoid(gaze,pupilMaterial,[0,0,.0173],[.0056,.0117,.0015]);
      const lid = ellipsoid(eye,lidMaterial,[0,-.001,.004],[.025,.013,.009]);
      lid.visible = false;
      this.eyes.push({ frame:eye, gaze,pupil,lid });
      const ear = this.bone('Ear_'+side);
      const inner = ellipsoid(ear,earMaterial,[sign*.013,.037,.012],[.0165,.040,.005]);
      inner.rotation.z = -sign*.28;
    }
    const nose = ellipsoid(head,skin,[0,-.006,.111],[.016,.008,.008]);
    nose.rotation.x = -.26;
    const mouth = ellipsoid(head,lidMaterial,[0,-.019,.111],[.0013,.007,.002]);
    mouth.rotation.x = .26;

    const hairs: BufferGeometry[] = [];
    for (const sign of [-1,1]) for (let i=0; i<6; i++) {
      const start = new Vector3(sign*(.019+i*.0019),-.013-i*.0037,.097-i*.002);
      const middle = new Vector3(sign*(.059+i*.0025),-.009-i*.008,.117-i*.0039);
      const end = new Vector3(sign*(.095+Math.sin(i*.7)*.019),.006-i*.016,.121-i*.0052);
      hairs.push(new TubeGeometry(new CatmullRomCurve3([start,middle,end]),12,.00045-i*.000025,4,false));
    }
    const whiskers = new Mesh(this.owner.own(mergeGeometries(hairs)),physical(0xcec3a8,.54));
    hairs.forEach(geometry => geometry.dispose());
    this.whiskers.add(whiskers);
    head.add(this.whiskers);

    for (const leg of ['FrontL','FrontR','HindL','HindR'] as const) {
      const paw = this.bone(leg+'Paw');
      const front = leg.startsWith('Front');
      const y = front ? -.041 : -.078;
      const z = front ? .024 : .047;
      ellipsoid(paw,physical(pawColors[leg][0],.57),[0,y,z-.015],[.013,.0032,.013]);
      for (let i=0; i<4; i++) {
        ellipsoid(paw,physical(pawColors[leg][i+1],.55),[(i-1.5)*.010,y,z+.005+Math.sin(i*Math.PI/3)*.004],
          [.0051,.0028,.0072]);
      }
      const sole = new Group();
      sole.position.set(0,y,z);
      paw.add(sole);
      this.feet.push(sole);
    }

    this.shadow = new Mesh(this.owner.own(new PlaneGeometry(.65,1.04)),
      this.owner.own(new MeshBasicMaterial({ map:radialTexture(this.owner,false), transparent:true, depthWrite:false,
        polygonOffset:true, polygonOffsetFactor:-1 })));
    this.shadow.rotation.x = -Math.PI/2;
    this.root.add(this.shadow);
    const fabric = physical(0x63212c,.98,0);
    fabric.bumpMap = this.furMap;
    fabric.bumpScale = .002;
    const cushionGeometry = this.owner.own(new SphereGeometry(1,40,20));
    this.mat = new Mesh(cushionGeometry,fabric);
    this.mat.scale.set(.32,.043,.55);
    const piping = new Mesh(cushionGeometry,physical(0x9b6038,.84,0));
    piping.scale.set(1.017,.47,1.012);
    piping.position.y = -.39;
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
      this.coatMaterial.bumpScale = .00062;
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
