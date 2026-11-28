from PIL import Image,ImageFilter
from pathlib import Path
import numpy as np
src=Path(r'D:/课后勇者/output/ui-masses-v2')
out=Path(r'D:/课后勇者/BJTUrogue-8090/client/public/assets/ui/editorial/rich');out.mkdir(exist_ok=True)
def crop(name,file,box,fade=12):
 im=Image.open(src/file).convert('RGB').crop(box)
 a=np.asarray(im,dtype=float); lum=a.mean(axis=2)
 # Blue ink with no baked paper rectangles; source art remains readable on the live paper.
 alpha=np.clip((248-lum)/155,0,1)**.82
 h,w=alpha.shape; yy,xx=np.mgrid[:h,:w]
 edge=np.minimum(np.minimum(xx,w-1-xx),np.minimum(yy,h-1-yy))
 alpha*=np.clip(edge/fade,0,1)
 rgba=np.zeros((h,w,4),dtype=np.uint8);rgba[:,:,:3]=[68,90,172];rgba[:,:,3]=(alpha*255).astype('uint8')
 Image.fromarray(rgba).save(out/(name+'.png'))
crop('companions','03-upgrade.png',(0,817,534,1125),14)
crop('campus-tower','01-achievements.png',(0,568,285,823),20)
crop('campus-strip','05-run-setup.png',(0,792,420,925),12)
crop('campus-photo','02-settings.png',(630,0,1024,167),12)
crop('ticket-campus','05-run-setup.png',(602,79,1008,218),8)
# Deterministic clean paper grain, without repeating text fragments.
rng=np.random.default_rng(20261128)
noise=rng.normal(0,1.65,(900,1600,1));paper=np.clip(np.array([246,245,240])[None,None,:]+noise,0,255).astype('uint8')
Image.fromarray(paper).save(out/'paper-grain.jpg',quality=88)
print('Prepared 6 collage assets from supplied visual mockups')
