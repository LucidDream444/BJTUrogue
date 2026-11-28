/* eslint-disable @typescript-eslint/no-require-imports, no-undef */
const assert=require('node:assert/strict'),path=require('node:path'),sharp=require('sharp');
const {chromium}=require('playwright-core');
(async()=>{
 const atlas=path.resolve(__dirname,'../../public/assets/yichuan/stone-steady-v7-atlas.png');
 const {data,info}=await sharp(atlas).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.equal(info.height,27*96);
 let checked=0;
 for(let row=0;row<27;row++)for(let f=1;f<8;f++)for(let y=0;y<96;y++)for(let x=0;x<96;x++){
  if(x>=46&&x<=80&&y>=38&&y<=65)continue;
  const i=((row*96+y)*info.width+x)*4,j=((row*96+y)*info.width+f*96+x)*4;
  assert.ok(data.subarray(i,i+4).equals(data.subarray(j,j+4)),`body changed row ${row} frame ${f} at ${x},${y}`);checked++;
 }
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-sandbox','--enable-unsafe-swiftshader']});
 try{
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/BattleScene.ts*',async route=>{const r=await route.fetch();await route.fulfill({response:r,body:(await r.text()).replace('this.bindKeys();','window.probe=this;this.bindKeys();')})});
 await page.goto('http://127.0.0.1:5198/test.html?arena=d1_yichuan');await page.locator('.tr-card').first().click();await page.waitForFunction(()=>window.probe?.session&&!window.probe.session.clock.paused);
 const report=await page.evaluate(()=>{
  const s=window.probe.session,p=s.player; s.pause('user');p.castAt=-Infinity;p.model.hurtUntilMs=0;p.facingLeft=false;
  const rows=[];
  for(const dy of [-150,0,150])for(const moving of [false,true]){
   p.aimX=p.x+220;p.aimY=p.feetY-32+dy;p.moving=moving;p.runAnimationMs=360;
   p.model.attackUntilMs=0;p.draw();const idle=Number(p.sprite.frame.name);
   p.model.attackUntilMs=s.clock.nowMs+p.attackPoseMsValue-110;p.draw();const fired=Number(p.sprite.frame.name);
   rows.push({moving,dy,idle,fired,key:p.sprite.texture.key,origin:p.sprite.originY,scale:p.sprite.scaleX});
  }
  for(const moving of [false,true])for(const left of [false,true]) {
    p.moving=moving;p.facingLeft=left;p.model.attackUntilMs=0;p.castAt=-Infinity;p.draw();
    const before=[p.sprite.texture.key,p.sprite.frame.name,p.sprite.scaleX,p.sprite.scaleY,p.sprite.originY,p.sprite.flipX];
    for(const elapsed of [0,120,240,359,361]) {
      p.castAt=s.clock.nowMs-elapsed;p.draw();
      const during=[p.sprite.texture.key,p.sprite.frame.name,p.sprite.scaleX,p.sprite.scaleY,p.sprite.originY,p.sprite.flipX];
      if(before[0]!==during[0] || before.slice(2).some((v,i)=>v!==during[i+2]))throw Error('cast identity changed');
      if(moving && Math.floor(Number(before[1])/8)!==Math.floor(Number(during[1])/8))throw Error('cast resets gait');
    }
  }
  p.moving=false;p.castAt=-Infinity;p.model.attackUntilMs=0;p.draw();return rows;
 });
 for(const r of report){assert.equal(Math.floor(r.idle/8),Math.floor(r.fired/8));assert.equal(r.key,'yichuan-stone-attacks');assert.equal(r.origin,88/96)}
 assert.deepEqual(errors,[]);
 await page.screenshot({path:path.join(__dirname,'steady-fire-game.png')});
 console.log(JSON.stringify({fixedBodyPixelChecks:checked,transitions:report,errors},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});




