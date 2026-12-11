import shutil
from pathlib import Path
target = Path('packages/download')
target.mkdir(parents=True, exist_ok=True)
for name in ['index.html', 'download.js', 'sw.js']:
    shutil.copyfile(Path('download') / name, target / name)
shutil.copyfile('public/assets/maps/ui_title_bjtu_crest.png', target / 'cover.png')
print('Prepared static download/migration page:', target)
