from pathlib import Path
from PIL import Image,ImageOps,ImageDraw,ImageFont
root=Path(r'D:/课后勇者/BJTUrogue-8090');out=root/'output/ui-editorial-live'
names=['achievements','settings','upgrade','codex','run-setup']
canvas=Image.new('RGB',(1600,1450),'#f6f5f0')
font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',22)
for i,name in enumerate(names):
 im=Image.open(out/(name+'.png')).convert('RGB').resize((780,439))
 x=10+(i%2)*800;y=10+(i//2)*480
 canvas.paste(im,(x,y));ImageDraw.Draw(canvas).text((x+10,y+443),['01 成就','02 设置','03 成长升级','04 怪物图鉴','05 开始闯关'][i],fill='#445ac0',font=font)
canvas.save(out/'live-overview.jpg',quality=92)
html='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>课后勇者 · 实际界面</title><style>body{background:#f6f5f0;color:#29344f;margin:0;padding:32px;font:16px/1.6 system-ui}h1{font-family:serif;color:#445ac0}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(460px,1fr));gap:24px}figure{margin:0}img{width:100%;border:1px solid #c2c8da}a{color:#445ac0}</style><h1>课后勇者 / 实际运行截图</h1><p>这五张来自改造后的游戏运行画面。测试涵盖奖励、保存设置、升级、图鉴、难度选择和实际进入战斗。</p><main>'''
for name,title in zip(names,['成就','设置','成长升级','怪物图鉴','开始闯关']):html+=f'<figure><a href="{name}.png"><img src="{name}.png" alt="{title}"></a><figcaption>{title}</figcaption></figure>'
(out/'index.html').write_text(html+'</main>',encoding='utf-8')
p=root/'持续更新11.28.md';s=p.read_text(encoding='utf-8-sig');first,rest=s.split('\n',1)
entry='''

## 11.28 — D4 纸面钴蓝界面重制并接入真实交互

重做成就、设置、成长升级、怪物图鉴和出发准备页：大幅衬线标题、干净纸纹、校园建筑与人物拼贴、票签、网点、环形铭文、测绘刻度和缓慢旋转的构造弧；统一五页底部导航与正常/悬停/按下/禁用按钮。19 个原始按钮切片保留在 editorial/buttons；动态文字与点击区域独立绘制。成长页沿用真实四阶技能与消耗，图鉴显示真实敌人属性和应对笔记，不使用设计稿虚构数值。

成就新增配置表 achievements.json；领取记录与金币在同一次 ProfileStore 更新中保存，防止重复领奖；存档 schema 6→7 保留旧进度并补齐领取列表。发布时客户端与新增配置、editorial/rich 及 buttons 资源必须一起更新。其他域无需改代码。

验证：局外域原有 144 项测试、新增 2 项成就/迁移测试、TypeScript、相关文件 ESLint 与生产构建通过。浏览器实点验证设置保存/按键入口、一次性领奖/分类、技能购买/角色解锁、图鉴翻页与笔记、难度选择、1280×720/1024×768 布局及开始战斗，零页面异常。实际截图与交互记录：output/ui-editorial-live/。本次仅完成本地构建，尚未发布服务器；后续发布使用 8090。
'''
p.write_text(first+entry+rest,encoding='utf-8')
