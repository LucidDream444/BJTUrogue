/* eslint-disable @typescript-eslint/no-require-imports, no-undef */
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-sandbox','--enable-unsafe-swiftshader']});try{
const p=await b.newPage({viewport:{width:1200,height:800}});
await p.route('**/BattleScene.ts*',async route=>{const r=await route.fetch();await route.fulfill({response:r,body:(await r.text()).replace('this.bindKeys();','window.probe=this;this.bindKeys();')})});
await p.goto('http://127.0.0.1:5198/test.html?arena=d1_yichuan');await p.locator('.tr-card').first().click();await p.waitForFunction(()=>window.probe?.session&&!window.probe.session.clock.paused);
const before=await p.evaluate(()=>{const s=window.probe.session;return {x:s.player.x,shots:s.weapons.shots}});
await p.mouse.move(1000,400);await p.keyboard.down('d');await p.mouse.down();await p.waitForTimeout(1100);
const during=await p.evaluate(()=>{const s=window.probe.session;return {x:s.player.x,shots:s.weapons.shots,speed:Math.hypot(s.player.body.velocity.x,s.player.body.velocity.y),moving:s.player.moving,firing:s.weapons.firing,frame:Number(s.player.sprite.frame.name)}});
await p.mouse.up();await p.keyboard.up('d');assert.ok(during.x-before.x>50);assert.ok(during.shots-before.shots>=3);assert.ok(during.moving&&during.firing&&during.speed>0);assert.ok(during.frame>=24);
console.log(JSON.stringify({before,during},null,2));
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
