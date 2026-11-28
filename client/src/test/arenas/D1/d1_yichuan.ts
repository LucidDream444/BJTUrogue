import { BattleScene, type BattleSceneData } from '@/domains/combat/BattleScene'
class YichuanArena extends BattleScene {
  constructor() { super('') }
  override init(data: BattleSceneData = {}) {
    super.init({ ...data, skillLab: true, skillLabCharacterId: 'yichuan', characterId: 'yichuan', skillLabLevel: 1 })
  }
}
export const arena = { displayName: 'D1 弈川 · 棋阵', description: '空格布棋，左键放置4颗延时十字爆破棋子，30秒补满。', scene: YichuanArena }

