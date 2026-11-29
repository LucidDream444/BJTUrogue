export interface Point { x: number; y: number }
export interface BlastRules { charges:number; refreshMs:number; delayMs:number; extent:number; halfWidth:number; damage:number; effectMs:number }
export interface Stone extends Point { plantedAt:number; explodesAt:number }

/** 技能等级只覆盖伤害；数量、范围、延迟与补满周期仍来自 yichuan.json。 */
export function blastRulesForDamage(rules:BlastRules,damage:number):BlastRules {
  if(!Number.isFinite(damage)||damage<=0)return rules
  return {...rules,damage}
}

export function crossContains(p:Point,t:Point & {radius:number},r:BlastRules):boolean {
  const x=Math.abs(t.x-p.x),y=Math.abs(t.y-p.y)
  const rect=(w:number,h:number)=>Math.hypot(Math.max(0,x-w),Math.max(0,y-h))<=t.radius
  return rect(r.extent,r.halfWidth)||rect(r.halfWidth,r.extent)
}
export function crossOutline(r:BlastRules):Point[] {
  const e=r.extent,w=r.halfWidth
  return [[-w,-e],[w,-e],[w,-w],[e,-w],[e,w],[w,w],[w,e],[-w,e],[-w,w],[-e,w],[-e,-w],[-w,-w]].map(([x,y])=>({x:x!,y:y!}))
}
export class ChessBlastModel {
  stock:number
  refillAt:number|null=null
  placing=false
  pending:Stone[]=[]
  constructor(readonly rules:BlastRules){this.stock=rules.charges}
  refresh(now:number):void {
    if(this.refillAt!==null && now>=this.refillAt){this.stock=this.rules.charges;this.refillAt=null}
  }
  toggle(now:number):boolean {
    this.refresh(now)
    if(this.placing){this.placing=false;return true}
    if(!this.stock)return false
    this.placing=true;return true
  }
  deploy(p:Point,now:number):boolean {
    this.refresh(now)
    if(!this.placing||!this.stock||!Number.isFinite(p.x)||!Number.isFinite(p.y))return false
    if(this.pending.some(s=>Math.hypot(s.x-p.x,s.y-p.y)<1))return false
    this.pending.push({...p,plantedAt:now,explodesAt:now+this.rules.delayMs})
    this.stock--;this.refillAt??=now+this.rules.refreshMs
    if(!this.stock)this.placing=false
    return true
  }
  update(now:number):Stone[] {
    this.refresh(now)
    const due=this.pending.filter(s=>now>=s.explodesAt)
    this.pending=this.pending.filter(s=>now<s.explodesAt)
    return due
  }
  clear():void {this.pending=[];this.placing=false}
}
