import { BattleScene, type BattleSceneData } from '@/domains/combat/BattleScene'
import { SkillLabHud } from './_SkillLabHud'

/**
 * 新角色“演奏家大鹅”的完整战斗入口。
 *
 * 使用正式 BattleScene、正式敌人和正式 meta 技能表，只把测试档预设为演奏家大鹅，
 * 因此不污染本地存档。打开后先按 Space 开始演奏，再跟着底部节拍条按左键 / 右键；
 * 每首歌消耗魔力，耗尽自动结束，再按 Space 可手动停止。
 */
class PerformerArena extends BattleScene {
  private labHud!: SkillLabHud

  constructor() {
    super('')
  }

  override init(data: BattleSceneData = {}): void {
    super.init({
      ...data,
      skillLab: true,
      skillLabCharacterId: 'performer',
      characterId: 'performer',
      skillLabLevel: 4,
    })
  }

  override create(): void {
    super.create()
    const keyboard = this.input.keyboard
    if (!keyboard) return
    keyboard.on('keydown-MINUS', () => this.changeSkillLabLevel(-1))
    keyboard.on('keydown-PLUS', () => this.changeSkillLabLevel(1))
    keyboard.on('keydown-PAGE_UP', () => this.changeSkillLabDifficulty(-1))
    keyboard.on('keydown-PAGE_DOWN', () => this.changeSkillLabDifficulty(1))
    keyboard.addCapture(['SPACE', 'MINUS', 'PLUS', 'PAGE_UP', 'PAGE_DOWN'])
    this.labHud = new SkillLabHud(this, this, false)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.labHud.destroy())
  }

  override update(time: number, delta: number): void {
    super.update(time, delta)
    this.labHud.update()
  }
}

export const arena = {
  displayName: 'D1 演奏家大鹅',
  description:
    'Space 开始/结束演奏；节拍圆重合时左键红歌、右键蓝歌叠层并消耗魔力。- / = 调技能等级，PageUp / PageDown 切难度。',
  scene: PerformerArena,
}
