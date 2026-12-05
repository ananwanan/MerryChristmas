import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { preview } from 'vite';
import { fixedTime, openEvidence, seed, withEvidence } from './render-evidence-shared.mjs';
import { validateHardware, configureCoco } from './m7-hardware-validation.mjs';

const output = 'docs/screenshots';
const hardware = process.argv.includes('--hardware');
const gpu = hardware || process.argv.includes('--gpu-review');
const quick = process.argv.includes('--quick');
await mkdir(output, { recursive:true });
await withEvidence({ port:Number(process.env.M7_EVIDENCE_PORT ?? 4187),gpu,async run({ browser,open,errors,platform }) {
  if (hardware) {
    await validateHardware({ browser,open,errors,platform });
    return;
  }
  const viewport = { width:1280,height:800 };
  const { page,context } = await open(viewport,false,'winter');
  await configureCoco(page,{});
  const hidden = 'main > header, main > .toolbar { visibility:hidden }';
  await page.addStyleTag({ content:hidden });
  const capture = async (name, camera, { pose, direction, offset, distance, time=fixedTime } = {}) => {
    await page.evaluate(({ camera,pose,direction,offset,distance,time }) => {
      const lab = window.renderLab;
      const coco = lab.engine.scenes.current.coco;
      coco.setDirectorMode(false);
      lab.capture(time);
      coco.setDirectorMode(true);
      if (pose) { coco.requestBehavior(pose); lab.capture(time); }
      lab.camera(camera);
      if (direction) {
        const target = coco.getWorldPosition().add(coco.getWorldPosition().set(...offset));
        const position = coco.getWorldPosition().set(...direction).normalize().multiplyScalar(distance).add(target);
        lab.engine.camera.restore({ position:position.toArray(),target:target.toArray(),quaternion:[0,0,0,1] });
        lab.engine.requestRender();
      }
    },{ camera,pose,direction,offset,distance,time });
    await page.locator('canvas').screenshot({ path:join(output,'m7-'+name+'.png') });
  };
  console.log(await page.evaluate(() => ({ renderer:window.renderLab.engine.renderer.capabilities,
    coco:window.renderLab.engine.scenes.current.coco.statistics })));
  await capture('overview','coco-tree');
  await capture('coco-portrait','coco-portrait');
  await capture('coco-eye-macro','coco-eye');
  await capture('coco-sleeping','coco-sleeping',{ pose:'Sleeping',time:2 });
  if (quick) return;
  await capture('coco-front','coco-overview',{ direction:[-.21,.12,1],offset:[0,.26,.06],distance:1.05 });
  await capture('coco-side','coco-overview',{ direction:[1,.2,.19],offset:[0,.29,-.01],distance:1.44 });
  await capture('coco-back','coco-overview',{ direction:[.20,.23,-1],offset:[0,.25,-.04],distance:1.18 });
  await capture('coco-paws','coco-paws',{ pose:'Playing',time:1.83,direction:[.47,-.10,1],offset:[0,.15,.22],distance:.43 });
  await capture('coco-fur-macro','coco-portrait',{ direction:[1,.16,.74],offset:[0,.34,.145],distance:.49 });
  await capture('coco-watching-snow','coco-overview',{ pose:'WatchingSnow' });
  await capture('coco-gifts','coco-gifts',{ pose:'InvestigatingGift' });
  await page.evaluate(() => window.renderLab.settings({ debug:true,cocoDebugBounds:true,cocoDebugSkeleton:true }));
  await capture('coco-debug','coco-overview');
  await page.evaluate(() => window.renderLab.settings({ debug:false }));
  if (process.env.M7_BASELINE_DIST) {
    const baseline = await preview({ build:{ outDir:resolve(process.env.M7_BASELINE_DIST) },
      preview:{ host:'127.0.0.1',port:4197,strictPort:true } });
    try {
      const old = await openEvidence(browser,'http://127.0.0.1:4197',errors,viewport,false,'winter');
      await old.page.addStyleTag({ content:hidden });
      await old.page.evaluate(async ({ seed,fixedTime }) => {
        window.renderLab.settings({ quality:'High',environmentSeed:128305,lightingPreset:'Winter Night' });
        await window.renderLab.treeOptions({ seed,snowCoverage:.41,crownProfile:'Natural' });
        window.renderLab.camera('clearing');
        window.renderLab.capture(fixedTime);
      },{ seed,fixedTime });
      await capture('comparison-current','clearing');
      const tmp = await mkdtemp(join(tmpdir(),'coco-comparison-'));
      try {
        const before = join(tmp,'before.png');
        await old.page.locator('canvas').screenshot({ path:before });
        execFileSync('python',['-c',`from PIL import Image,ImageDraw
import sys
a,b=map(Image.open,sys.argv[1:3])
out=Image.new('RGB',(a.width+b.width,max(a.height,b.height)+38),'#12192a')
out.paste(a,(0,38)); out.paste(b,(a.width,38))
d=ImageDraw.Draw(out); d.text((16,13),'M6 baseline',fill='white'); d.text((a.width+16,13),'M7 Coco',fill='white')
out.save(sys.argv[3])`,before,join(output,'m7-comparison-current.png'),join(output,'m7-m6-comparison.png')]);
      } finally { await rm(tmp,{ recursive:true,force:true }); }
      await rm(join(output,'m7-comparison-current.png'));
      await old.context.close();
    } finally { await baseline.close(); }
  }
  const mobile = await open({ width:390,height:844 },true,'winter');
  await configureCoco(mobile.page,{ quality:'Low',camera:'coco-overview' });
  await mobile.page.screenshot({ path:join(output,'m7-mobile.png') });
  await mobile.context.close();

  const frames = await mkdtemp(join(tmpdir(),'coco-animation-'));
  try {
    await page.setViewportSize({ width:640,height:400 });
    await page.evaluate(() => {
      const lab=window.renderLab;
      lab.settings({ quality:'Medium' });
      lab.camera('coco-overview');
      lab.engine.scenes.current.coco.setDirectorMode(false);
    });
    await page.evaluate(() => window.renderLab.ready());
    for (let i=0;i<24;i++) {
      await page.evaluate(time => window.renderLab.capture(time),i/8+1);
      await page.locator('canvas').screenshot({ path:join(frames,String(i).padStart(2,'0')+'.png') });
    }
    execFileSync('python',['-c',`from PIL import Image
from pathlib import Path
import sys
frames=[Image.open(p).convert('RGB') for p in sorted(Path(sys.argv[1]).glob('*.png'))]
frames[0].save(sys.argv[2],save_all=True,append_images=frames[1:],duration=125,loop=0,quality=82)`,frames,join(output,'m7-animation.webp')]);
  } finally { await rm(frames,{ recursive:true,force:true }); }
  await context.close();
}});
