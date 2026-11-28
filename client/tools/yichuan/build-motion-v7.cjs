/* eslint-disable @typescript-eslint/no-require-imports, no-undef */
const sharp=require('sharp'),path=require('node:path');
const root=path.resolve(__dirname,'../../public/assets/yichuan');
const out=path.resolve(__dirname,'../../../output/yichuan-motion');
(async()=>{
 const {data,info}=await sharp(path.join(out,'run-v7.png')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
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
 // Match clothing to the actual idle sprite, not a new generated palette.
 const blue=(r,g,b)=>b>r+5 && b>g+1 && b<155;
 const ref=[];
 for(let y=42;y<64;y++)for(let x=20;x<72;x++){
   const i=(y*96+x)*4,r=armed[i],g=armed[i+1],b=armed[i+2];
   if(armed[i+3]&&blue(r,g,b)&&r+g+b>75)ref.push([r,g,b]);
 }
 ref.sort((a,b)=>a[0]+a[1]+a[2]-b[0]-b[1]-b[2]);
 if(!ref.length)throw Error('No reference jacket palette');
 const palette=[.05,.25,.5,.75,.95].map(q=>ref[Math.floor(q*(ref.length-1))]);
 for(const frame of run){
   const candidates=[];
   for(let y=42;y<65;y++)for(let x=8;x<85;x++){
     const i=(y*96+x)*4,r=frame[i],g=frame[i+1],b=frame[i+2];
     if(frame[i+3]&&blue(r,g,b)&&r+g+b>65)candidates.push(i);
   }
   candidates.sort((a,b)=>frame[a]+frame[a+1]+frame[a+2]-frame[b]-frame[b+1]-frame[b+2]);
   candidates.forEach((i,n)=>{const color=palette[Math.min(4,Math.floor(n*5/candidates.length))];for(let k=0;k<3;k++)frame[i+k]=color[k]});
   // Charcoal trousers: remove the purple cast without touching skin/white shoes.
   for(let y=64;y<94;y++)for(let x=5;x<90;x++){
     const i=(y*96+x)*4,r=frame[i],g=frame[i+1],b=frame[i+2];
     if(frame[i+3]&&Math.max(r,g,b)<110&&b>g+2&&r>g){const v=Math.round((r+g+b)/3);frame[i]=v;frame[i+1]=v;frame[i+2]=Math.max(0,v-2)}
   }
 }
 console.log('Idle jacket palette',palette);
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
  let movingLayers=[];
  if(row>=3){
    // Locate the exposed near hand on THIS complete frame. Move only the distal wrist,
    // never the torso/waist/legs. The two-pixel shift overlaps the sleeve continuously.
    let sumX=0,sumY=0,count=0;
    for(let y=43;y<59;y++)for(let x=50;x<76;x++){
      const i=(y*96+x)*4,r=base[i],g=base[i+1],b=base[i+2];
      if(base[i+3]&&r>145&&g>85&&r>g*1.08&&g>b*1.12){sumX+=x;sumY+=y;count++}
    }
    if(count){
      const hx=Math.round(sumX/count),hy=Math.round(sumY/count);
      const left=hx-3,top=hy-3,w=8,h=8;
      const patch=await sharp(base,{raw:{width:96,height:96,channels:4}}).extract({left,top,width:w,height:h}).png().toBuffer();
      const shift=[0,-1,2,0][p],rise=band===1?-1:band===2?1:0;
      if(shift){
        for(let y=top;y<top+h;y++)for(let x=left;x<left+w;x++)base.fill(0,(y*96+x)*4,(y*96+x)*4+4);
        movingLayers.push({input:patch,left:left+shift,top:top+rise});
      }
      if(p!==2)movingLayers.push({input:stone,left:hx,top:hy-4});
    }
  }
  const input=await sharp(base,{raw:{width:96,height:96,channels:4}}).composite(row>=3 ? movingLayers : [
    {input:arm,left:48+ox[p],top:48+dy},
    ...(p===2?[]:[{input:stone,left:54+ox[p],top:49+dy}])
  ]).png().toBuffer();
  layers.push({input,left:col*96,top:row*96});
  frames.push(input);
 }
 await sharp({create:{width:768,height:27*96,channels:4,background:'#00000000'}}).composite(layers).png().toFile(path.join(root,'stone-steady-v7-atlas.png'));
 const old=await sharp(path.join(root,'movement-v3-atlas.png')).ensureAlpha().raw().toBuffer();
 old.fill(0,96*768*4,384*768*4);
 const moves=[];
 for(let i=0;i<8;i++)for(const row of [1,2,3]){
  let im=sharp(run[i],{raw:{width:96,height:96,channels:4}});if(row===3)im=im.flop();
  moves.push({input:await im.png().toBuffer(),left:i*96,top:row*96});
 }
 await sharp(old,{raw:{width:768,height:576,channels:4}}).composite(moves).png().toFile(path.join(root,'movement-v7-atlas.png'));
 // Animated review: standing fire and moving fire, enlarged without smoothing.
 const previews=[];
 for(let i=0;i<32;i++){
  const step=i%8,phase=i%8;
  previews.push(await sharp({create:{width:192,height:96,channels:4,background:'#26333f'}}).composite([
    {input:frames[phase],left:0,top:0},{input:frames[(3+step)*8+phase],left:96,top:0}
  ]).resize(576,288,{kernel:'nearest'}).raw().toBuffer());
 }
 await sharp(Buffer.concat(previews),{raw:{width:576,height:288*previews.length,channels:4,pageHeight:288}}).gif({delay:120,loop:0}).toFile(path.join(out,'steady-fire-preview.gif'));
 console.log('Built fixed-body throws and run v7; scale',scale);
})();







