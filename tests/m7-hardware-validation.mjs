import { createHash } from 'node:crypto';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { fixedTime,openEvidence,requireHardware,seed,warmupSeconds } from './render-evidence-shared.mjs';

export async function configureCoco(page,{ quality='High', camera='winter', settings={} }) {
  await page.evaluate(async ({ quality,camera,settings,seed,fixedTime }) => {
    const lab=window.renderLab;
    lab.capture(fixedTime);
    lab.settings({ quality,environmentSeed:128305,lightingPreset:'Winter Night',...settings });
    await lab.treeOptions({ seed,snowCoverage:.41,crownProfile:'Natural' });
    await lab.ready();
    lab.camera(camera);
    lab.capture(fixedTime);
  },{ quality,camera,settings,seed,fixedTime });
}

export async function validateHardware({ browser,open,errors,platform }) {
  const seconds=Number(process.env.M7_SAMPLE_SECONDS ?? 15);
  if (!Number.isFinite(seconds) || seconds < 3) throw new Error('Use a sample window of at least three seconds.');
  const baseline=process.env.M7_BASELINE_DIST;
  if (!baseline) throw new Error('Set M7_BASELINE_DIST to the preserved M6 build.');
  await mkdir('.m7-results',{ recursive:true });
  const results=[];
  const indexSha256=createHash('sha256').update(await readFile(resolve(process.env.EVIDENCE_DIST ?? 'dist','index.html'))).digest('hex');
  const health=page => page.evaluate(() => {
    const { engine }=window.renderLab;
    const { gl, capabilities, three }=engine.renderer;
    return { renderer:capabilities,coco:engine.scenes.current.coco?.statistics ?? null,
      drawingBuffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],webglError:gl.getError(),
      programs:three.info.programs?.length,memory:{ ...three.info.memory },userAgent:navigator.userAgent };
  });
  const sampleOnce=async (page,scenario) => {
    const { width=1920,height=1080, duration=seconds }=scenario;
    await page.setViewportSize({ width,height });
    await page.bringToFront();
    await configureCoco(page,{ ...scenario, settings:{ cocoEnabled:true,cocoFurEnabled:true,
      cocoAutonomousBehavior:false,...scenario.settings } });
    const environment=await health(page);
    requireHardware(environment.renderer);
    if (!/RTX 4060 Ti/i.test(environment.renderer.gpu)) throw new Error('Expected RTX 4060 Ti: '+environment.renderer.gpu);
    await page.evaluate(({ pose,setDirector,gift }) => {
      const lab=window.renderLab;
      const scene=lab.engine.scenes.current;
      if (pose) {
        scene.coco.setDirectorMode(setDirector ?? true);
        scene.coco.requestBehavior(pose);
      }
      if (gift) lab.gift(scene.decorations.heroGift.id);
      lab.engine.resume('capture');
    },scenario);
    await page.waitForTimeout(warmupSeconds*1000);
    await page.evaluate(() => window.renderLab.engine.statistics.beginSample());
    await page.waitForTimeout(duration*1000);
    const statistics=await page.evaluate(() => {
      const lab=window.renderLab;
      const sample=lab.engine.statistics.endSample();
      lab.engine.pause('capture');
      lab.engine.scenes.current.coco?.setDirectorMode(false);
      return sample;
    });
    const state=await health(page);
    if (!statistics.samples || state.webglError) throw new Error('Invalid hardware sample: '+scenario.name);
    return { ...scenario,width,height,duration,warmupSeconds,statistics,...state };
  };
  const sample=async (page,scenario) => {
    let result;
    try { result=await sampleOnce(page,scenario); }
    catch (error) {
      if (!/Execution context was destroyed|Target closed|no frames|Invalid hardware sample/i.test(error.message)) throw error;
      console.warn('Retrying '+scenario.name+': '+error.message);
      await page.reload();
      await page.waitForFunction(()=>window.renderLab && document.querySelector('canvas')?.dataset.rendered);
      result=await sampleOnce(page,scenario);
      result.retried=true;
    }
    results.push(result);
    await writeFile('.m7-results/hardware-partial.json',JSON.stringify({ platform,results },null,2)+'\n');
    console.log(scenario.name,result.statistics.samples,result.statistics.gpuMs);
  };
  const resolutions=[{ name:'1080p High' },{ name:'1440p High',width:2560,height:1440 },
    { name:'4K Ultra',width:3840,height:2160,quality:'Ultra' }];
  const server=await preview({ build:{ outDir:resolve(baseline) },preview:{ host:'127.0.0.1',port:4197,strictPort:true } });
  try {
    const old=await openEvidence(browser,'http://127.0.0.1:4197',errors,{ width:1280,height:800 },false,'winter');
    for (const r of resolutions) await sample(old.page,{ ...r,name:'M6 '+r.name });
    await old.context.close();
  } finally { await server.close(); }

  const { page,context }=await open({ width:1280,height:800 },false,'winter');
  for (const r of resolutions) {
    for (const [label,settings] of [['Off',{ cocoEnabled:false }],['Fur Off',{ cocoEnabled:true,cocoFurEnabled:false }],
      ['Fur On',{ cocoEnabled:true,cocoFurEnabled:true }]]) {
      await sample(page,{ ...r,name:'M7 '+r.name+' '+label,settings:{ ...settings,cocoAutonomousBehavior:false } });
    }
  }
  for (const scenario of [
    { name:'Portrait static sitting fur on',camera:'coco-portrait',pose:'Sitting' },
    { name:'Portrait static sitting fur off',camera:'coco-portrait',pose:'Sitting',settings:{ cocoFurEnabled:false } },
    { name:'Watching snow',camera:'coco-overview',pose:'WatchingSnow' },
    { name:'Gift reaction',camera:'coco-gifts',gift:true },
    { name:'Continuous autonomous run',duration:300,settings:{ cocoAutonomousBehavior:true } },
  ]) await sample(page,scenario);

  const rebuilds=[];
  for (let i=0;i<5;i++) {
    await page.evaluate(async () => {
      const lab=window.renderLab;
      lab.settings({ cocoEnabled:false });
      lab.settings({ cocoEnabled:true });
      await lab.ready();
      lab.capture(1.25);
    });
    rebuilds.push(await health(page));
  }
  if (!rebuilds.every(state => state.coco?.pickables===1 && state.coco.visible &&
      JSON.stringify(state.memory)===JSON.stringify(rebuilds[0].memory))) {
    throw new Error('Coco rebuilds did not return to stable resource counts');
  }
  const qualities=[];
  for (const quality of ['Low','Ultra','Medium','High']) {
    await configureCoco(page,{ quality });
    qualities.push(await health(page));
  }
  const recovery=await page.evaluate(async () => {
    const lab=window.renderLab, scene=lab.engine.scenes.current;
    const ext=lab.engine.renderer.gl.getExtension('WEBGL_lose_context');
    if (!ext) throw new Error('WEBGL_lose_context unavailable');
    const before=scene.coco.statistics;
    const canvas=lab.engine.renderer.canvas;
    const transition=type=>new Promise((done,fail)=>{
      const timeout=setTimeout(()=>fail(new Error(type+' timed out')),20_000);
      canvas.addEventListener(type,()=>{ clearTimeout(timeout); done(); },{ once:true });
    });
    const lost=transition('webglcontextlost');
    ext.loseContext();
    await lost;
    const restored=transition('webglcontextrestored');
    await new Promise(done=>setTimeout(done,600));
    ext.restoreContext();
    await restored;
    await lab.ready();
    return { before,after:scene.coco.statistics };
  });
  await context.close();
  if (errors.length) throw new Error(errors.join('\n'));
  const report={ platform,indexSha256,browser:browser.version(),mode:'Default requestAnimationFrame pacing',
    refreshHz:'Unmeasured',uncappedThroughput:'Not sampled',seconds,results,rebuilds,qualities,recovery };
  if (recovery.before.state!==recovery.after.state || recovery.after.pickables!==1 || !recovery.after.visible) {
    throw new Error('Coco state or registration was lost during graphics recovery');
  }
  await writeFile('docs/validation/m7-rtx4060ti.json',JSON.stringify(report,null,2)+'\n');
}
