from pathlib import Path
p=Path(r'D:/课后勇者/BJTUrogue-8090/client/src/domains/meta/ui/ArchiveUI.ts');s=p.read_text(encoding='utf-8');s=s.replace("textureKeyFor(this.scene, `editorial-rich-${name}`)","this.scene.textures.exists(`editorial-rich-${name}`) ? `editorial-rich-${name}` : '__WHITE'")
s=s.replace('textureKeyFor(this.scene, cleaned ? clean : resolved)', 'cleaned ? clean : textureKeyFor(this.scene, resolved)');p.write_text(s,encoding='utf-8')

