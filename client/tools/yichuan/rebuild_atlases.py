from pathlib import Path
from PIL import Image
import numpy as np
root=Path('public/assets/yichuan')
def key(p):
 a=np.array(Image.open(p).convert('RGBA'));r,g,b=[a[:,:,i].astype(int) for i in range(3)];a[:,:,3]=np.where((r>g+30)&(b>g+30)&(r>100)&(b>100),0,255);return Image.fromarray(a)
def atlas(name,rows,out):
 im=key(root/name); h=im.height//3; result=Image.new('RGBA',(768,96*len(rows)))
 for rr,sr in enumerate(rows):
  cells=[];u=[9999,9999,0,0]
  for i in range(8):
   p=im.crop((i*128,sr*h,(i+1)*128,(sr+1)*h));b=p.getchannel('A').getbbox();cells.append(p);u=[min(u[0],b[0]),min(u[1],b[1]),max(u[2],b[2]),max(u[3],b[3])]
  scale=min(78/(u[2]-u[0]),80/(u[3]-u[1]))
  for i,p in enumerate(cells):
   p=p.crop(tuple(u));p=p.resize((round(p.width*scale),round(p.height*scale)),Image.Resampling.NEAREST);result.paste(p,(i*96+(96-p.width)//2,rr*96+88-p.height))
 result.save(root/out)
atlas('godot-yichuan-side-run-redesign.png',[0,1],'movement-side-atlas.png');atlas('godot-yichuan-side-stone-attacks-v2.png',[0,1,2],'stone-attack-atlas.png');print('atlases ready')
