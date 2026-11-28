/* eslint-disable @typescript-eslint/no-require-imports, no-undef */
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-sandbox','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1200,height:800}});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/BattleScene.ts*',async route=>{const res=await route.fetch();await route.fulfill({response:res,body:(await res.text()).replace('this.bindKeys();','window.probe=this;this.bindKeys();')})});
  await page.goto('http://127.0.0.1:5198/test.html?arena=d1_yichuan');
  await page.locator('.tr-card').first().click();
  await page.waitForFunction(()=>window.probe?.session?.skill?.chess && !window.probe.session.clock.paused);
  const result=await page.evaluate(()=>{
   const s=window.probe,session=s.session,p=session.player,f=session.skill.chess,now=session.clock.nowMs;
   const x=p.x+120,y=p.feetY-80,hits=[];
   const original=f.enemies;
   f.enemies={targets:()=>[{id:1,x:x+200,y,radius:5},{id:2,x:x+150,y:y+150,radius:5}],hit:(...a)=>{hits.push(a)}};
   session.weapons.firing=true;
   const activated=session.activateSkill({x,y});
   const stopped=!session.weapons.firing;
   const camera=s.cameras.main;
   session.onDown({button:0,x:(x-camera.scrollX)*camera.zoom,y:(y-camera.scrollY)*camera.zoom,leftButtonDown:()=>true});
   const clicked=f.model.pending.length===1 && !session.weapons.firing;
   for(let i=1;i<4;i++)f.deploy({x:x-i*60,y},now);
   const fifth=f.deploy({x:x+300,y},now);
   session.pause('user');
   f.update(now+1499);const earlyHits=hits.length;
   f.update(now+1500);const damage=hits.slice();f.update(now+1500);
   const once=hits.length===damage.length;
   const remaining=f.model.pending.length;
   const stockBefore=f.model.stock;
   f.update(now+29999);const beforeRefill=f.model.stock;
   f.update(now+30000);const afterRefill=f.model.stock;
   // Render a single representative blast for visual inspection.
   f.effects=[{x,y,startedAt:now+30000}];f.update(now+30080);
   p.draw();f.enemies=original;
   return {activated,stopped,clicked,fifth,earlyHits,damage,once,remaining,stockBefore,beforeRefill,afterRefill,castTexture:p.sprite.texture.key,castSize:[p.sprite.frame.width,p.sprite.frame.height]};
  });
  assert.ok(result.activated&&result.stopped&&result.clicked&&result.once);
  assert.equal(result.fifth,false);assert.equal(result.earlyHits,0);assert.equal(result.remaining,0);
  assert.equal(result.stockBefore,0);assert.equal(result.beforeRefill,0);assert.equal(result.afterRefill,4);
  assert.ok(result.damage.some(h=>h[0]===1&&h[2]===1000));assert.ok(result.damage.every(h=>h[0]!==2));
  assert.deepEqual(result.castSize,[96,96]);assert.deepEqual(errors,[]);
  await page.screenshot({path:path.join(__dirname,'four-stone-preview.png')});
  console.log(JSON.stringify(result,null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
