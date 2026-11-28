from pathlib import Path
p=Path(r'D:/课后勇者/BJTUrogue-8090/client/src/domains/meta/ui/editorialAssets.ts')
s=p.read_text(encoding='utf-8-sig');s=s.replace("  scene.load.json('achievements.json'", "  for (const name of ['companions', 'campus-tower', 'campus-strip', 'campus-photo', 'ticket-campus', 'paper-grain']) {\n    const key = `editorial-rich-${name}`\n    if (!scene.textures.exists(key)) scene.load.image(key, `${import.meta.env.BASE_URL}assets/ui/editorial/rich/${name}.${name === 'paper-grain' ? 'jpg' : 'png'}`)\n  }\n  scene.load.json('achievements.json'")
p.write_text(s,encoding='utf-8')
