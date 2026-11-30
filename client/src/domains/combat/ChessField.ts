import Phaser from 'phaser'
import { allocActorId } from '@/core/actor/ActorModel'
import { ChessBlastModel, blastRulesForDamage, crossContains, crossOutline } from './ChessBlastModel'
import type { Point, BlastRules } from './ChessBlastModel'
import type { EnemyBridge } from './EnemyBridge'
import type { Player } from './Player'
import type { CharacterSkillConfig } from './config'

/** All fuses and refills use the pausable game clock. */
export class ChessField {
  private readonly model:ChessBlastModel
  private readonly ink:Phaser.GameObjects.Graphics
  private readonly rules:BlastRules
  private effects:(Point & {startedAt:number})[]=[]
  constructor(scene:Phaser.Scene,private player:Player,private enemies:EnemyBridge,
    private rank:CharacterSkillConfig,_now:number,private readonly click:(heavy:boolean)=>void){
    this.rules=blastRulesForDamage(scene.cache.json.get('yichuan.json').blast,rank.pageDamage)
    this.model=new ChessBlastModel(this.rules)
    this.ink=scene.add.graphics()
  }
  get ultimate():boolean {return this.model.placing}
  activate(_aim:Point,now:number):boolean {return this.model.toggle(now)}
  deploy(aim:Point,now:number):boolean {
    const placed=this.model.deploy(aim,now)
    if(placed)this.click(false)
    return placed
  }
  private outline(p:Point,alpha:number,width:number):void {
    const points=crossOutline(this.rules).map(v=>({x:p.x+v.x,y:p.y+v.y}))
    this.ink.lineStyle(width,0xffd68a,alpha).strokePoints(points,true)
  }
  update(now:number):void {
    for(const stone of this.model.update(now)){
      const source=allocActorId()
      for(const target of this.enemies.targets()){
        if(crossContains(stone,target,this.rules))this.enemies.hit(target.id,source,this.rules.damage,null)
      }
      this.effects.push({...stone,startedAt:now});this.click(true)
    }
    this.effects=this.effects.filter(e=>now-e.startedAt<this.rules.effectMs)
    this.ink.clear().setDepth(this.player.feetY+1)
    for(const s of this.model.pending){
      const progress=Math.min(1,(now-s.plantedAt)/this.rules.delayMs)
      this.outline(s,0.12+progress*0.3,2)
      const halo=24+progress*24
      this.ink.lineStyle(6,0xffbc51,0.12+progress*0.15).strokeCircle(s.x,s.y,halo)
      for(let i=0;i<6;i++) {
        const angle=i*Math.PI/3+progress*Math.PI*2
        const radius=70*(1-progress)+22
        this.ink.fillStyle(0xffecaf,0.4+progress*0.6)
          .fillRect(s.x+Math.cos(angle)*radius-2,s.y+Math.sin(angle)*radius-2,4,4)
      }
      this.ink.fillStyle(0x111018).fillCircle(s.x,s.y,11)
        .lineStyle(3,0xffd98c,0.9).strokeCircle(s.x,s.y,14)
        .lineStyle(2,0xfff6da,0.9).beginPath()
        .arc(s.x,s.y,20,-Math.PI/2,-Math.PI/2+Math.PI*2*progress,false).strokePath()
      this.ink.fillStyle(0xfff5d5).fillCircle(s.x-3,s.y-4,3)
    }
    for(const e of this.effects){
      const life=1-(now-e.startedAt)/this.rules.effectMs
      const points=crossOutline(this.rules).map(v=>({x:e.x+v.x,y:e.y+v.y}))
      this.ink.fillStyle(0xffdf91,life*0.22).fillPoints(points,true)
      this.outline(e,life*0.12,18);this.outline(e,life*0.55,7);this.outline(e,life,2)
      const age=(now-e.startedAt)/this.rules.effectMs
      const flash=Math.max(0,1-age*5)
      this.ink.fillStyle(0xfff5c9,flash*0.55).fillPoints(points,true)
      for(let ring=0;ring<3;ring++) {
        const radius=this.rules.extent*Math.min(1,age*2+ring*0.09)
        this.ink.lineStyle(8-ring*2,ring===0?0xffffff:0xffc466,life*(0.35-ring*0.08))
          .strokeCircle(e.x,e.y,radius)
      }
      // Fixed-count deterministic sparks: pause freezes them, no emitter allocation.
      for(let i=0;i<36;i++) {
        const angle=i*2.39996, speed=0.45+(i%7)*0.1
        const radius=this.rules.extent*age*speed
        const px=e.x+Math.cos(angle)*radius,py=e.y+Math.sin(angle)*radius-age*18
        this.ink.lineStyle(i%3===0?3:1, i%2?0xffc05a:0xfff6d4,life)
          .lineBetween(px,py,px-Math.cos(angle)*16*life,py-Math.sin(angle)*16*life)
      }
      const corners=crossOutline(this.rules)
      for(const v of corners) {
        this.ink.lineStyle(2,0xffefb4,life).lineBetween(e.x+v.x,e.y+v.y,e.x+v.x,e.y+v.y-28*life)
        this.ink.fillStyle(0xfff4c8,life).fillRect(e.x+v.x-2,e.y+v.y-2,4,4)
      }
      const reach=this.rules.extent
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4,dx=Math.cos(angle),dy=Math.sin(angle)
        this.ink.lineStyle(2,0xfff9e3,life).beginPath().moveTo(e.x+dx*28,e.y+dy*28)
          .lineTo(e.x+dx*reach*0.4-dy*16,e.y+dy*reach*0.4+dx*16)
          .lineTo(e.x+dx*reach*0.68+dy*10,e.y+dy*reach*0.68-dx*10)
          .lineTo(e.x+dx*reach*0.85,e.y+dy*reach*0.85).strokePath()
      }
      const length=reach*0.6*(0.7+life*0.3),width=7
      this.ink.fillStyle(0x09090d,life).fillPoints([
        {x:e.x,y:e.y-length},{x:e.x+width,y:e.y-width},{x:e.x+length,y:e.y},
        {x:e.x+width,y:e.y+width},{x:e.x,y:e.y+length},{x:e.x-width,y:e.y+width},
        {x:e.x-length,y:e.y},{x:e.x-width,y:e.y-width}],true)
    }
  }
  status(now:number){
    const remainingMs=Math.max(0,(this.model.refillAt??now)-now),seconds=Math.ceil(remainingMs/1000)
    return {name:'天下劫',level:this.rank.level,ready:this.model.stock>0,
      cooldownRemainingMs:remainingMs,
      state:`棋子 ${this.model.stock}/${this.rules.charges} · 每颗${this.rules.damage}伤害 · ${seconds ? `${seconds}秒后补满` : '已就绪'}`,
      detail:this.ultimate ? '左键落子 · 1.5秒后十字爆炸 · 空格退出' : '空格布棋 · 每30秒补满4颗'}
  }
  clear():void {this.model.clear();this.effects=[];this.ink.clear()}
  destroy():void {this.clear();this.ink.destroy()}
}

