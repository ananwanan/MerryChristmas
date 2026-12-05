import { expect,test } from '@playwright/test';
import type { ChristmasTreeScene } from '../../src/scene/tree/ChristmasTreeScene';

test('Coco loads a private fallback, replays a fixed pose and accepts a single canvas click', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror',error=>errors.push(error.message));
  await page.setViewportSize({ width:480,height:360 });
  await page.goto('/?capture&scene=winter&quality=Low');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered','true',{ timeout:45_000 });
  const click = await page.evaluate(async () => {
    const lab = window.renderLab!, scene = lab.engine.scenes.current as ChristmasTreeScene;
    lab.settings({ cocoAppearance:'Private' });
    await lab.ready();
    lab.camera('coco-overview');
    const pixels = (time: number) => {
      lab.capture(time);
      const { gl } = lab.engine.renderer;
      const data = new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
      gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,data);
      return data;
    };
    const before = pixels(1.25);
    pixels(16);
    const after = pixels(1.25);
    const coco = scene.coco!;
    const projected = coco.getWorldPosition();
    projected.y += .23;
    projected.project(lab.engine.camera.camera);
    const bounds = lab.engine.renderer.canvas.getBoundingClientRect();
    const host = document.querySelector('main')!;
    host.addEventListener('christmas-coco',()=>host.setAttribute('data-coco-click','true'));
    return { state:coco.statistics,replay:before.every((value,i)=>value===after[i]),
      x:bounds.left+(projected.x+1)*bounds.width/2,y:bounds.top+(1-projected.y)*bounds.height/2 };
  });
  expect(click.state).toMatchObject({ source:'Public',bones:25,pickables:1,visible:true,lod:'Low' });
  expect(click.replay).toBe(true);
  await page.mouse.click(click.x,click.y);
  await expect(page.locator('main')).toHaveAttribute('data-coco-click','true');
  await expect(page.locator('#gift-greeting')).toBeHidden();
  const result = await page.evaluate(() => {
    const lab = window.renderLab!, scene = lab.engine.scenes.current as ChristmasTreeScene;
    const greeted = scene.coco!.statistics.state;
    const gift = scene.decorations!.heroGift!;
    lab.gift(gift.id);
    return { greeted,afterGift:scene.coco!.statistics.state,camera:lab.engine.camera.presetName };
  });
  expect(result).toEqual({ greeted:'Greeting',afterGift:'Walking',camera:'coco-overview' });
  expect(errors).toEqual([]);
});

test('Coco keeps its rig and selects the fur budget across four quality levels', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width:320,height:232 });
  await page.goto('/?capture&scene=winter&quality=Low');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered','true',{ timeout:45_000 });
  const levels = await page.evaluate(async () => {
    const lab=window.renderLab!, engine=lab.engine;
    const scene=engine.scenes.current as ChristmasTreeScene, coco=scene.coco!;
    lab.settings({ postProcessing:false,shadows:false });
    lab.camera('coco-overview');
    const levels=[];
    for (const quality of ['Low','Medium','High','Ultra'] as const) {
      lab.settings({ quality });
      await lab.ready();
      levels.push(coco.statistics);
    }
    return levels;
  });
  expect(levels.map(s=>s.lod)).toEqual(['Low','Medium','High','Ultra']);
  expect(levels.every(s=>s.visible && s.bones===25 && s.pickables===1)).toBe(true);
  expect(levels[3].cards).toBeGreaterThan(levels[1].cards);
});

test('Coco rebuilds, context restoration and scene replacement retain state and bounded resources', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width:320,height:232 });
  await page.goto('/?capture&scene=winter&quality=Low');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered','true',{ timeout:45_000 });
  const result = await page.evaluate(async () => {
    const lab=window.renderLab!, engine=lab.engine;
    const scene=engine.scenes.current as ChristmasTreeScene, coco=scene.coco!;
    lab.settings({ postProcessing:false,shadows:false });
    await lab.ready();
    lab.camera('coco-portrait');
    lab.capture(1.25);
    const memory=()=>({ ...engine.renderer.three.info.memory });
    const cycles=[];
    for (let i=0;i<2;i++) {
      lab.settings({ cocoEnabled:false });
      const hidden=coco.statistics;
      lab.settings({ cocoEnabled:true });
      await lab.ready();
      lab.capture(1.25);
      cycles.push({ hidden, shown:coco.statistics, memory:memory() });
    }
    coco.setDirectorMode(true);
    coco.requestBehavior('Sleeping');
    const before=coco.statistics;
    const { gl,canvas }=engine.renderer;
    const extension=gl.getExtension('WEBGL_lose_context')!;
    await new Promise<void>(resolve=>{
      canvas.addEventListener('webglcontextlost',()=>setTimeout(()=>extension.restoreContext(),600),{ once:true });
      canvas.addEventListener('webglcontextrestored',()=>resolve(),{ once:true });
      extension.loseContext();
    });
    await lab.ready();
    const after=coco.statistics;
    await lab.switchScene('tree');
    const noTreeCharacter=!(engine.scenes.current as ChristmasTreeScene).coco;
    await lab.switchScene('lab');
    const noLabCharacter=!('coco' in engine.scenes.current!) || !(engine.scenes.current as ChristmasTreeScene).coco;
    return { cycles,before,after,noTreeCharacter,noLabCharacter,former:[...scene.environment!.pickables()].length };
  });
  for (const cycle of result.cycles) {
    expect(cycle.hidden).toMatchObject({ visible:false,pickables:0 });
    expect(cycle.shown).toMatchObject({ visible:true,pickables:1 });
    expect(cycle.memory).toEqual(result.cycles[0].memory);
  }
  expect(result.before).toMatchObject({ state:'Sleeping',pickables:1 });
  expect(result.after).toMatchObject({ state:'Sleeping',position:result.before.position,pickables:1 });
  expect(result).toMatchObject({ noTreeCharacter:true,noLabCharacter:true,former:0 });
});

test('Coco settings persist in the production portrait layout with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.setViewportSize({ width:390,height:844 });
  await page.goto('/');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered','true',{ timeout:45_000 });
  await page.locator('#lab-panel > summary').click();
  await page.locator('[data-coco-settings] > summary').click();
  await page.locator('[name=cocoEnabled]').uncheck();
  await page.reload();
  await page.locator('#lab-panel > summary').click();
  await page.locator('[data-coco-settings] > summary').click();
  await expect(page.locator('[name=cocoEnabled]')).not.toBeChecked();
  await expect(page.locator('#tree-camera option[value=coco-portrait]')).toHaveCount(0);
});
