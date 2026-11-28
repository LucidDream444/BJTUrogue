/* eslint-disable @typescript-eslint/no-require-imports, no-undef */
const sharp=require('sharp'),path=require('node:path');
const root=path.resolve(__dirname,'../../public/assets/yichuan');
const out=path.resolve(__dirname,'../../../output/yichuan-motion');
(async()=>{
 const {data,info}=await sharp(path.join(out,'run-v6.png')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 for(let i=0;i<data.length;i+=4)if(data[i]>data[i+1]+40&&data[i+2]>data[i+1]+40)data.fill(0,i,i+4);
 const cells=[];
 for(let n=0;n<8;n++){
  const c=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).extract({left:n%4*256,top:Math.floor(n/4)*512,width:256,height:512}).raw().toBuffer();
  let l=256,t=512,r=0,b=0;
  for(let y=0;y<512;y++)for(let x=0;x<256;x++)if(c[(y*256+x)*4+3]){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}
  cells.push({c,l,t,r,b});
 }
 const scale=76/[...cells].map(c=>c.b-c.t+1).sort((a,b)=>a-b)[4];
 const run=[];
 for(const c of cells){
  let l=256,r=0;
  for(let y=c.t;y<c.t+80;y++)for(let x=0;x<256;x++)if(c.c[(y*256+x)*4+3]){l=Math.min(l,x);r=Math.max(r,x)}
  const sprite=await sharp(c.c,{raw:{width:256,height:512,channels:4}}).extract({left:c.l,top:c.t,width:c.r-c.l+1,height:c.b-c.t+1}).resize(Math.round((c.r-c.l+1)*scale),Math.round((c.b-c.t+1)*scale),{kernel:'nearest'}).png().toBuffer();
  run.push(await sharp({create:{width:96,height:96,channels:4,background:'#00000000'}}).composite([{input:sprite,left:Math.round(46-((l+r)/2-c.l)*scale),top:12}]).raw().toBuffer());
 }
 const armed=await sharp(path.join(root,'armed-body-atlas.png')).extract({left:0,top:0,width:96,height:96}).ensureAlpha().raw().toBuffer();
 // Standing throws move only a forearm patch. Moving frames always use the complete source figure.
 const arm=await sharp(armed,{raw:{width:96,height:96,channels:4}}).extract({left:48,top:48,width:13,height:12}).png().toBuffer();
 const body=Buffer.from(armed);
 for(let y=48;y<60;y++)for(let x=48;x<61;x++)body.fill(0,(y*96+x)*4,(y*96+x)*4+4);
 const stone=await sharp(path.join(root,'stone.png')).resize(5,5,{kernel:'nearest'}).png().toBuffer();
 const layers=[], frames=[];
 const phase=[0,0,1,2,2,3,0,0],ox=[0,-1,3,0];
 for(let row=0;row<27;row++)for(let col=0;col<8;col++){
  const band=row<3?row:Math.floor((row-3)/8),step=(row-3)%8;
  const base=Buffer.from(row>=3 ? run[step] : body);

  const p=phase[col],dy=(band===1?-1:band===2?1:0)*(p===2?2:p===1?1:0);
  const input=await sharp(base,{raw:{width:96,height:96,channels:4}}).composite(row>=3 ? [] : [
    {input:arm,left:48+ox[p],top:48+dy},
    ...(p===2?[]:[{input:stone,left:54+ox[p],top:49+dy}])
  ]).png().toBuffer();
  layers.push({input,left:col*96,top:row*96});
  frames.push(input);
 }
 await sharp({create:{width:768,height:27*96,channels:4,background:'#00000000'}}).composite(layers).png().toFile(path.join(root,'stone-steady-v6-atlas.png'));
 const old=await sharp(path.join(root,'movement-v3-atlas.png')).ensureAlpha().raw().toBuffer();
 old.fill(0,96*768*4,384*768*4);
 const moves=[];
 for(let i=0;i<8;i++)for(const row of [1,2,3]){
  let im=sharp(run[i],{raw:{width:96,height:96,channels:4}});if(row===3)im=im.flop();
  moves.push({input:await im.png().toBuffer(),left:i*96,top:row*96});
 }
 await sharp(old,{raw:{width:768,height:576,channels:4}}).composite(moves).png().toFile(path.join(root,'movement-v6-atlas.png'));
 // Animated review: standing fire and moving fire, enlarged without smoothing.
 const previews=[];
 for(let i=0;i<32;i++){
  const step=i%8,phase=i%8;
  previews.push(await sharp({create:{width:192,height:96,channels:4,background:'#26333f'}}).composite([
    {input:frames[phase],left:0,top:0},{input:frames[(3+step)*8+phase],left:96,top:0}
  ]).resize(576,288,{kernel:'nearest'}).raw().toBuffer());
 }
 await sharp(Buffer.concat(previews),{raw:{width:576,height:288*previews.length,channels:4,pageHeight:288}}).gif({delay:120,loop:0}).toFile(path.join(out,'steady-fire-preview.gif'));
 console.log('Built fixed-body throws and run v6; scale',scale);
})();




