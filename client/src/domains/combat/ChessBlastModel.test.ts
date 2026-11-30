import { describe, expect, it } from 'vitest'
import { ChessBlastModel, blastRulesForDamage, crossContains, type BlastRules } from './ChessBlastModel'
const rules:BlastRules={charges:4,refreshMs:30000,delayMs:1500,extent:216,halfWidth:72,damage:110,effectMs:700}
const origin={x:0,y:0}
describe('天下劫四子延时爆破',()=>{
  it('技能等级覆盖每颗棋子伤害，不改数量、范围或补满周期',()=>{
    expect(blastRulesForDamage(rules,220)).toMatchObject({
      damage:220,charges:4,refreshMs:30000,extent:216,halfWidth:72,
    })
    expect(blastRulesForDamage(rules,0)).toBe(rules)
  })
  it('四次落子后退出布棋，第五次不消耗或产生棋子',()=>{
    const m=new ChessBlastModel(rules);expect(m.toggle(0)).toBe(true)
    for(let i=0;i<4;i++)expect(m.deploy({x:i*60,y:0},100+i*10)).toBe(true)
    expect(m.stock).toBe(0);expect(m.placing).toBe(false)
    expect(m.deploy({x:300,y:0},150)).toBe(false);expect(m.pending).toHaveLength(4)
  })
  it('独立延时且每颗仅结算一次，重复时间不会重复伤害',()=>{
    const m=new ChessBlastModel(rules);m.toggle(0);m.deploy(origin,0);m.deploy({x:60,y:0},500)
    expect(m.update(1499)).toHaveLength(0);expect(m.update(1500)).toHaveLength(1)
    expect(m.update(1500)).toHaveLength(0);expect(m.update(2000)).toHaveLength(1)
    expect(m.update(5000)).toHaveLength(0)
  })
  it('首颗后30秒整批补满，取消和换房不重置冷却',()=>{
    const m=new ChessBlastModel(rules);m.toggle(0);m.deploy(origin,100)
    m.toggle(200);m.clear();expect(m.stock).toBe(3)
    m.refresh(30099);expect(m.stock).toBe(3)
    m.refresh(30100);expect(m.stock).toBe(4)
    m.toggle(31000);m.deploy(origin,31000);expect(m.refillAt).toBe(61000)
  })
  it('占用落点和无效输入不扣次数，换房取消未爆棋子',()=>{
    const m=new ChessBlastModel(rules);m.toggle(0);m.deploy(origin,0)
    expect(m.deploy(origin,10)).toBe(false)
    expect(m.deploy({x:NaN,y:0},10)).toBe(false);expect(m.stock).toBe(3)
    m.clear();expect(m.update(2000)).toHaveLength(0)
  })
  it('十字长臂命中、缺角不命中，圆形碰撞半径在边缘生效',()=>{
    expect(crossContains(origin,{x:210,y:60,radius:0},rules)).toBe(true)
    expect(crossContains(origin,{x:60,y:210,radius:0},rules)).toBe(true)
    expect(crossContains(origin,{x:150,y:150,radius:8},rules)).toBe(false)
    expect(crossContains(origin,{x:220,y:0,radius:5},rules)).toBe(true)
    expect(crossContains(origin,{x:222,y:0,radius:5},rules)).toBe(false)
  })
})

