import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { Vector3 } from 'three';
import { CocoBehavior } from '../../../src/characters/coco/CocoBehavior';
import { CocoNavigation } from '../../../src/characters/coco/CocoNavigation';
import { EnvironmentLayout } from '../../../src/scene/environment/EnvironmentLayout';
import { defaultEnvironmentConfig } from '../../../src/scene/environment/EnvironmentConfig';
import { validateSettings } from '../../../src/settings/SettingsManager';

test('public GLBs have indexed, normalized skinned surfaces and matching skeletons', () => {
  const joints: string[][] = [];
  let largest = 0;
  for (const file of ['coco.glb','coco-low.glb']) {
    const bytes = readFileSync('public/models/'+file);
    expect(bytes.toString('ascii',0,4)).toBe('glTF');
    expect(bytes.readUInt32LE(8)).toBe(bytes.length);
    const length = bytes.readUInt32LE(12);
    const gltf = JSON.parse(bytes.toString('utf8',20,20+length));
    const bin = 28+length;
    const skin = gltf.skins[0];
    joints.push(skin.joints.map((index: number) => gltf.nodes[index].name));
    const { attributes,indices } = gltf.meshes[0].primitives[0];
    const accessor = (i: number) => {
      const info = gltf.accessors[i];
      return { count:info.count,offset:bin+gltf.bufferViews[info.bufferView].byteOffset };
    };
    const vertices = accessor(attributes.POSITION);
    const weights = accessor(attributes.WEIGHTS_0);
    const ids = accessor(attributes.JOINTS_0);
    const normals = accessor(attributes.NORMAL);
    const index = accessor(indices);
    expect(weights.count).toBe(vertices.count);
    expect(accessor(attributes.TEXCOORD_0).count).toBe(vertices.count);
    expect(index.count % 3).toBe(0);
    expect(index.count).toBeGreaterThan(15000);
    if (largest) expect(index.count).toBeLessThan(largest);
    largest = index.count;
    for (let i=0;i<index.count;i++) {
      if (bytes.readUInt32LE(index.offset+i*4)>=vertices.count) throw new Error('Out of range index');
    }
    for (let v=0;v<vertices.count;v++) {
      let total=0,normal=0;
      for (let i=0;i<4;i++) {
        const weight=bytes.readFloatLE(weights.offset+v*16+i*4);
        const joint=bytes.readUInt16LE(ids.offset+v*8+i*2);
        if (!(weight>=0 && weight<=1) || joint>=skin.joints.length) throw new Error('Invalid skin attribute');
        total+=weight;
        if (i<3) {
          if (!Number.isFinite(bytes.readFloatLE(vertices.offset+v*12+i*4))) throw new Error('Non-finite vertex');
          normal+=bytes.readFloatLE(normals.offset+v*12+i*4)**2;
        }
      }
      if (Math.abs(total-1)>1e-5 || Math.abs(normal-1)>1e-4) throw new Error('Invalid normal or skin weight');
    }
  }
  expect(joints[0]).toEqual(joints[1]);
  expect(joints[0]).toContain('Tail6');
});

test('seeded simulation follows walkable terrain and deterministically resumes at the pad', () => {
  const layout = new EnvironmentLayout(defaultEnvironmentConfig);
  const nav = new CocoNavigation(layout,undefined,validateSettings(null));
  const simulate = (seed: number) => {
    const behavior = new CocoBehavior(seed);
    behavior.navigation = nav;
    behavior.reset();
    behavior.moveTo(nav.home.clone().add(new Vector3(.6,0,.3)));
    const result: string[] = [];
    for (let i=0;i<2400;i++) {
      behavior.step(1/30,true,true,true);
      if (!nav.clear(behavior.position.x,behavior.position.z)) throw new Error('Navigation entered obstacle');
      if (behavior.position.y!==nav.height(behavior.position.x,behavior.position.z)) throw new Error('Invalid height');
      if (i%30===0) result.push(behavior.state+behavior.position.toArray().join('/'));
    }
    return result;
  };
  expect(simulate(25)).toEqual(simulate(25));
  expect(simulate(25)).not.toEqual(simulate(26));
  expect(simulate(25).some(s=>s.startsWith('Walking'))).toBe(true);
  expect(nav.segment(new Vector3(-2,0,0),new Vector3(2,0,0))).toBe(false);
  const route = nav.route(new Vector3(-2,0,0),new Vector3(2,0,0));
  expect(route.length).toBeGreaterThan(1);
});
