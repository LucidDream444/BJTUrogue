import { BattleScene, type BattleSceneData } from '@/domains/combat/BattleScene'
import { SkillLabHud } from './_SkillLabHud'
class YichuanArena extends BattleScene {
  private labHud!: SkillLabHud
  constructor() { super('') }
  override init(data: BattleSceneData = {}) {
    super.init({ ...data, skillLab: true, skillLabCharacterId: 'yichuan', characterId: 'yichuan', skillLabLevel: 1 })
  }
  override create(): void {
    super.create()
    const keyboard = this.input.keyboard
    if (!keyboard) return
    keyboard.on('keydown-MINUS', () => this.changeSkillLabLevel(-1))
    keyboard.on('keydown-PLUS', () => this.changeSkillLabLevel(1))
    keyboard.on('keydown-PAGE_UP', () => this.changeSkillLabDifficulty(-1))
    keyboard.on('keydown-PAGE_DOWN', () => this.changeSkillLabDifficulty(1))
    keyboard.addCapture(['MINUS', 'PLUS', 'PAGE_UP', 'PAGE_DOWN'])
    this.labHud = new SkillLabHud(this, this, false)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.labHud.destroy())
  }
  override update(time: number, delta: number): void {
    super.update(time, delta)
    this.labHud.update()
  }
}
export const arena = { displayName: 'D1 弈川 · 棋阵', description: '空格布棋，左键放置4颗延时十字爆破棋子，30秒补满。- / = 调技能等级，PageUp / PageDown 切难度。', scene: YichuanArena }

