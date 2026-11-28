from pathlib import Path
from PIL import Image
import numpy as np
root=Path(r'D:/课后勇者/BJTUrogue-8090/client/public/assets/ui/editorial')
for name in ['medal','book','flag','clock','flask','star']:
 im=np.asarray(Image.open(root/(name+'-icon.png')).convert('RGB'),dtype=float)
 lum=im.mean(axis=2); blue=im[:,:,2]-im[:,:,0]
 alpha=np.clip((220-lum)/110,0,1)*np.clip(blue/18,0,1)
 rgba=np.full((*lum.shape,4),255,dtype=np.uint8);rgba[:,:,3]=(alpha*255).astype('uint8')
 Image.fromarray(rgba).save(root/'rich'/(name+'-icon.png'))
p=Path(r'D:/课后勇者/BJTUrogue-8090/client/src/domains/meta/ui/editorialAssets.ts');s=p.read_text(encoding='utf-8');s=s.replace("'companions', 'campus-tower'", "'medal-icon', 'book-icon', 'flag-icon', 'clock-icon', 'flask-icon', 'star-icon', 'companions', 'campus-tower'");p.write_text(s,encoding='utf-8')
p=p.parent/'ArchiveUI.ts';s=p.read_text(encoding='utf-8');s=s.replace('    const resolved = icons[key] ?? key\n    const image', "    const resolved = icons[key] ?? key\n    const clean = resolved.replace('ui_editorial_', 'editorial-rich-').replaceAll('_', '-')\n    const cleaned = resolved.endsWith('_icon') && this.scene.textures.exists(clean)\n    const image")
s=s.replace('textureKeyFor(this.scene, resolved)))','textureKeyFor(this.scene, cleaned ? clean : resolved)))\n    if (cleaned) image.setTint(A.cobalt)');p.write_text(s,encoding='utf-8')
