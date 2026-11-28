/* eslint-disable @typescript-eslint/no-require-imports, no-undef */
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-sandbox','--enable-unsafe-swiftshader']});try{
 const page=await browser.newPage({viewport:{width:1200,height:800}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/BattleScene.ts*',async route=>{const r=await route.fetch();await route.fulfill({response:r,body:(await r.text()).replace('this.bindKeys();','window.probe=this;this.bindKeys();')})});
 await page.goto('http://127.0.0.1:5198/test.html?arena=d1_yichuan');await page.locator('.tr-card').first().click();await page.waitForFunction(()=>window.probe?.session&&!window.probe.session.clock.paused);
 const report=await page.evaluate(()=>{
  const s=window.probe.session,p=s.player;s.pause('user');const out=[];
  for(const id of ['pencil','pulse','venom','flare','rail','smg'])for(const left of [false,true])for(const dy of [-140,0,140]){
   const w=s.cfg.weapons.find(w=>w.id===id);p.setWeapon(w);p.castAt=-Infinity;p.moving=false;p.facingLeft=left;p.aimX=p.x+(left?-220:220);p.aimY=p.feetY-40+dy;p.model.attackUntilMs=s.clock.nowMs+p.attackPoseMsValue;p.draw();
   const a=p.weaponSprite,art=p.yichuanWeaponPose(),m=p.muzzle();
   out.push({id,left,dy,key:a.texture.key,visible:a.visible,error:Math.hypot(m.x-art.muzzle.x,m.y-art.muzzle.y),frame:p.sprite.frame.name});
  }
  p.setWeapon(s.cfg.weapons.find(w=>w.id==='rail'));p.facingLeft=false;p.aimX=p.x+300;p.aimY=p.feetY-35;p.draw();return out;
 });
 assert.equal(new Set(report.map(r=>r.key)).size,6);assert.ok(report.every(r=>r.visible&&r.error<0.001));assert.deepEqual(errors,[]);
 await page.screenshot({path:path.join(__dirname,'weapon-layer-preview.png')});console.log(JSON.stringify({checks:report.length,textures:[...new Set(report.map(r=>r.key))],errors},null,2));
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
