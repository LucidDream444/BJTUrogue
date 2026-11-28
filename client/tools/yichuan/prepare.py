"""Deterministic chroma-key slicing; fixed scale per source, no per-pose stretch."""
from pathlib import Path
from PIL import Image, ImageDraw
import numpy as np
root=Path(__file__).resolve().parents[2]/'public/assets/yichuan'
def keyed(name):
 a=np.array(Image.open(root/name).convert('RGBA'));r,g,b=[a[:,:,i].astype(int) for i in range(3)]
 a[:,:,3]=np.where((r>g+30)&(b>g+30)&(r>100)&(b>100),0,255)
 return Image.fromarray(a)
def body(name,ys,scale,out):
 im=keyed(name); sheet=Image.new('RGBA',(8*96,len(ys)*96))
 for row,(top,bottom,base) in enumerate(ys):
  for col in range(8):
   # Fixed source cell and row baseline retain height, jump and recoil.
   p=im.crop((col*128,top,(col+1)*128,bottom));p=p.resize((round(128*scale),round((bottom-top)*scale)),Image.Resampling.NEAREST)
   sheet.paste(p,(col*96+round(48-64*scale),row*96+round(88-(base-top)*scale)))
 sheet.save(root/out)
body('unarmed-movement.png',[(0,185,177),(190,349,338),(359,510,499),(520,671,658),(686,846,835),(856,1016,991)],.40,'movement-atlas.png')

def overlay_side_rows(name, mapping, out):
 """Replace only the side-run rows in the six-row movement atlas."""
 im=keyed(name)
 src_h=im.height//2
 sheet=Image.open(root/out).convert('RGBA')
 draw=ImageDraw.Draw(sheet)
 for dst_row,src_row in mapping:
  draw.rectangle((0,dst_row*96,768,(dst_row+1)*96),fill=(0,0,0,0))
  cells=[]
  union=[9999,9999,0,0]
  for col in range(8):
   p=im.crop((col*128,src_row*src_h,(col+1)*128,(src_row+1)*src_h))
   box=p.getchannel('A').getbbox()
   if box:
    cells.append((p,box));union=[min(union[0],box[0]),min(union[1],box[1]),max(union[2],box[2]),max(union[3],box[3])]
   else:
    cells.append((p,None))
  if union[0]==9999:
   continue
  scale=min(78/(union[2]-union[0]),80/(union[3]-union[1]))
  for col,(p,box) in enumerate(cells):
   if not box:
    continue
   p=p.crop(tuple(union)).resize((round((union[2]-union[0])*scale),round((union[3]-union[1])*scale)),Image.Resampling.NEAREST)
   sheet.alpha_composite(p,(col*96+(96-p.width)//2,dst_row*96+88-p.height))
 sheet.save(root/out)

overlay_side_rows('godot-yichuan-side-run-redesign.png',[(2,0),(3,1)],'movement-atlas.png')
body('gun-actions.png',[(61,265,254),(306,512,500),(567,756,746),(805,1005,986)],.34,'gun-atlas.png')
im=keyed('chess-explosions.png');sheet=Image.new('RGBA',(8*160,4*256))
for row,(top,bottom,center) in enumerate([(75,274,174),(291,458,378),(490,703,594),(702,944,818)]):
 for col in range(8):
  p=im.crop((col*128,top,(col+1)*128,bottom));sheet.paste(p,(col*160+16,row*256+128-(center-top)))
sheet.save(root/'explosion-atlas.png')
print('Wrote movement 768x576, gun 768x384, explosion 1280x1024 (RGBA).')
