/* eslint-disable @typescript-eslint/no-require-imports, no-undef */
const sharp=require('sharp'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../public/assets/yichuan');
const sources=path.resolve(__dirname,'../../../output/yichuan-motion');
async function cells(name){
 const {data,info}=await sharp(path.join(sources,name)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 for(let i=0;i<data.length;i+=4)if(data[i]>data[i+1]+40&&data[i+2]>data[i+1]+40){data[i]=data[i+1]=data[i+2]=data[i+3]=0}
 const result=[];
 for(let n=0;n<8;n++){
  const x=n%4*256,y=Math.floor(n/4)*512;
  const buf=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).extract({left:x,top:y,width:256,height:512}).raw().toBuffer();
  let l=256,t=512,r=0,b=0;
  for(let yy=0;yy<512;yy++)for(let xx=0;xx<256;xx++)if(buf[(yy*256+xx)*4+3]){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,yy);b=Math.max(b,yy)}
  result.push({buf,l,t,r,b});
 }
 const heights=result.map(c=>c.b-c.t+1).sort((a,b)=>a-b),scale=76/heights[4];
 const frames=[];const grips=[];
 for(const c of result){
  // Head center is unaffected by arm extension or leg stride.
  let hl=256,hr=0;
  for(let yy=c.t;yy<c.t+80;yy++)for(let xx=0;xx<256;xx++)if(c.buf[(yy*256+xx)*4+3]){hl=Math.min(hl,xx);hr=Math.max(hr,xx)}
  const w=Math.round((c.r-c.l+1)*scale),h=Math.round((c.b-c.t+1)*scale);
  const left=Math.round(46-((hl+hr)/2-c.l)*scale),top=12;
  const sprite=await sharp(c.buf,{raw:{width:256,height:512,channels:4}}).extract({left:c.l,top:c.t,width:c.r-c.l+1,height:c.b-c.t+1}).resize(w,h,{kernel:'nearest'}).png().toBuffer();
  const frame=await sharp({create:{width:96,height:96,channels:4,background:'#00000000'}}).composite([{input:sprite,left,top}]).png().toBuffer();frames.push(frame);
  // Skin centroid of the lower-chest grip, excluding the face.
  let sx=0,sy=0,count=0;
  for(let yy=c.t+130;yy<c.t+180;yy++)for(let xx=110;xx<200;xx++){
    const i=(yy*256+xx)*4,r=c.buf[i],g=c.buf[i+1],b=c.buf[i+2];
    if(c.buf[i+3]&&r>140&&g>85&&r>g*1.08&&g>b*1.1){sx+=xx;sy+=yy;count++}
  }
  grips.push(count?[left+(sx/count-c.l)*scale,top+(sy/count-c.t)*scale]:[54,53]);
 }
 return {frames,grips,scale};
}
(async()=>{
 const run=await cells('run-v3.png'),armed=await cells('armed-v3.png');
 const base=await sharp(path.join(root,'movement-atlas.png')).raw().toBuffer({resolveWithObject:true});
 base.data.fill(0,96*768*4,96*768*4*4);
 const layers=[];
 for(let i=0;i<8;i++)for(const row of [1,2,3])layers.push({input:row===3?await sharp(run.frames[i]).flop().png().toBuffer():run.frames[i],left:i*96,top:row*96});
 await sharp(base.data,{raw:{width:768,height:576,channels:4}}).composite(layers).png().toFile(path.join(root,'movement-v3-atlas.png'));
 await sharp({create:{width:768,height:96,channels:4,background:'#00000000'}}).composite(armed.frames.map((input,i)=>({input,left:i*96,top:0}))).png().toFile(path.join(root,'armed-body-atlas.png'));
 const cfgPath=path.resolve(__dirname,'../../public/config/yichuan.json');const cfg=JSON.parse(fs.readFileSync(cfgPath,'utf8').replace(/^\uFEFF/,''));
 cfg.art={grips:armed.grips.map(p=>p.map(v=>Math.round(v))),weaponScale:0.65,recoilPx:2,armedRunMs:110};
 fs.writeFileSync(cfgPath,JSON.stringify(cfg,null,2)+'\n');
 console.log(JSON.stringify({runScale:run.scale,armedScale:armed.scale,grips:cfg.art.grips}));
})();
