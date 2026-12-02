/**
 * 移动端 DOM 触摸 HUD。
 *
 * 为什么用 DOM 而不是 Phaser Text：
 * - 天然支持多指、pointer capture、CSS safe-area
 * - 不需要把同样的按钮在每个场景里重画
 * - 不参与 Phaser 的相机缩放，位置在屏幕上稳定
 *
 * 这里只负责把触摸动作翻译成回调；瞄准、技能、互动和 QTE 的游戏语义全部在
 * BattleScene/CombatSession 里，避免两套输入逻辑分叉。
 */
export interface TouchControlsHost {
  onMove(move: { x: number; y: number } | null): void
  onAttackDown(): void
  onAttackDrag(direction: { x: number; y: number }): void
  onAttackUp(): void
  onSkillDown(): void
  onSkillDrag(direction: { x: number; y: number }): void
  onSkillUp(cancelled: boolean): void
  onInteract(): void
  onWeaponSwitch(): void
  onPause(): void
  onQtePress(): void
}

const JOYSTICK_RADIUS = 46
const DRAG_THRESHOLD = 10
const SKILL_CANCEL_DISTANCE = 54

interface JoystickState {
  pointerId: number
  originX: number
  originY: number
}

export class TouchControls {
  private readonly root: HTMLDivElement
  private readonly joystickBase: HTMLDivElement
  private readonly joystickKnob: HTMLDivElement
  private readonly attack: HTMLButtonElement
  private readonly skill: HTMLButtonElement
  private readonly interact: HTMLButtonElement
  private readonly weapon: HTMLButtonElement
  private readonly pause: HTMLButtonElement
  private readonly qteLayer: HTMLDivElement
  private readonly rotateLayer: HTMLDivElement
  private readonly weaponChoice: HTMLDivElement
  private weaponChoiceSignature = ''
  private readonly performancePanel: HTMLDivElement
  private readonly performanceTitle: HTMLDivElement
  private readonly performanceMana: HTMLDivElement
  private readonly performanceTrack: HTMLDivElement
  private readonly performanceBeat: HTMLDivElement
  private readonly performanceTarget: HTMLDivElement
  private readonly performanceStacks: HTMLDivElement
  private readonly performanceHint: HTMLDivElement
  private joystick: JoystickState | null = null
  private attackPointer: number | null = null
  private attackOrigin: { x: number; y: number } | null = null
  private attackDragging = false
  private skillPointer: number | null = null
  private skillOrigin: { x: number; y: number } | null = null
  private skillDragging = false
  private placing = false
  private performing = false
  private performanceFeedback: { hit: boolean; until: number } | null = null

  constructor(private readonly host: TouchControlsHost) {
    this.root = document.createElement('div')
    this.root.id = 'touch-controls'
    this.root.style.cssText =
      'position:fixed;inset:0;z-index:9000;pointer-events:none;' +
      'font-family:system-ui,-apple-system,"Microsoft YaHei",sans-serif;' +
      'touch-action:none;user-select:none;-webkit-user-select:none'
    document.body.append(this.root)

    this.joystickBase = document.createElement('div')
    this.joystickBase.style.cssText =
      `position:absolute;left:calc(env(safe-area-inset-left,0px) + 18px);` +
      `bottom:calc(env(safe-area-inset-bottom,0px) + 18px);` +
      `width:${JOYSTICK_RADIUS * 2}px;height:${JOYSTICK_RADIUS * 2}px;border-radius:50%;` +
      'border:2px solid rgba(255,255,255,.35);background:rgba(10,18,28,.36);' +
      'pointer-events:auto;touch-action:none'
    this.joystickKnob = document.createElement('div')
    this.joystickKnob.style.cssText =
      'position:absolute;left:50%;top:50%;width:42px;height:42px;margin:-21px 0 0 -21px;' +
      'border-radius:50%;background:rgba(232,214,174,.72);box-shadow:0 0 18px rgba(255,213,138,.35);' +
      'pointer-events:none;touch-action:none'
    this.joystickBase.append(this.joystickKnob)
    this.root.append(this.joystickBase)

    // 右手布局（从下往上）：
    //   互动 攻击          ← 同一排，拇指最近
    //   技能 换武器        ← 同一排，换武器在技能右边
    this.attack = this.button('攻击', 'right', 78, 78, '#7d2d2d')
    this.interact = this.button('互动', 'right', 62, 62, '#2f6a5a', 28, 112)
    this.skill = this.button('技能', 'right', 62, 62, '#4b3d78', 110, 86)
    this.weapon = this.button('换武器', 'right', 54, 54, '#3c4654', 110)
    this.pause = this.button('暂停', 'right', 46, 46, '#2b3342')
    this.pause.style.top = 'calc(env(safe-area-inset-top,0px) + 12px)'
    this.pause.style.bottom = 'auto'
    this.pause.style.right = 'calc(env(safe-area-inset-right,0px) + 12px)'
    this.root.append(this.attack, this.skill, this.interact, this.weapon, this.pause)

    this.qteLayer = document.createElement('div')
    this.qteLayer.style.cssText =
      'position:absolute;inset:0;display:none;pointer-events:auto;touch-action:none;' +
      'background:rgba(255,60,60,.04)'
    this.qteLayer.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.host.onQtePress()
    })
    this.root.append(this.qteLayer)

    this.rotateLayer = document.createElement('div')
    this.rotateLayer.style.cssText =
      'position:absolute;inset:0;z-index:1;display:none;align-items:center;justify-content:center;' +
      'background:#0b0b10;color:#ffe8a3;font:600 18px/1.7 system-ui,sans-serif;' +
      'text-align:center;padding:24px;pointer-events:auto;touch-action:none'
    this.rotateLayer.textContent = '请旋转屏幕\n横屏游玩体验更好'
    this.root.append(this.rotateLayer)

    this.weaponChoice = document.createElement('div')
    this.weaponChoice.style.cssText =
      'position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 190px);' +
      'transform:translateX(-50%);width:min(560px,calc(100vw - 24px));display:none;' +
      'flex-direction:column;gap:6px;padding:8px;box-sizing:border-box;' +
      'background:rgba(10,18,28,.94);border:1px solid rgba(255,213,138,.75);border-radius:8px;' +
      'color:#ffe8a3;font:11px/1.4 system-ui,sans-serif;pointer-events:auto;touch-action:none'
    this.root.append(this.weaponChoice)

    this.performancePanel = document.createElement('div')
    this.performancePanel.style.cssText =
      'position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 10px);' +
      'transform:translateX(-50%);width:min(380px,calc(100vw - 360px));display:none;' +
      'flex-direction:column;gap:3px;padding:5px 8px;box-sizing:border-box;' +
      'background:rgba(8,14,20,.30);border:1px solid rgba(123,199,232,.35);border-radius:6px;' +
      'color:#edf7ff;font:10px/1.35 system-ui,sans-serif;pointer-events:none;touch-action:none;' +
      'text-shadow:0 1px 2px #000'
    const perfHead = document.createElement('div')
    perfHead.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px'
    this.performanceTitle = document.createElement('div')
    this.performanceTitle.textContent = '演奏中 · 技能键结束'
    this.performanceTitle.style.cssText = 'font:600 10px system-ui,sans-serif;color:#ffe8a3'
    this.performanceMana = document.createElement('div')
    this.performanceMana.style.cssText = 'color:#9bc8dd;white-space:nowrap;font-size:9px'
    perfHead.append(this.performanceTitle, this.performanceMana)
    this.performanceTrack = document.createElement('div')
    this.performanceTrack.style.cssText =
      'position:relative;height:7px;border-radius:4px;background:rgba(39,56,70,.72);' +
      'box-shadow:inset 0 0 0 1px rgba(123,199,232,.22)'
    this.performanceTarget = document.createElement('div')
    this.performanceTarget.style.cssText =
      'position:absolute;right:3px;top:50%;width:10px;height:10px;margin-top:-5px;' +
      'border-radius:50%;border:1.5px solid #ffdf8b;box-sizing:border-box'
    this.performanceBeat = document.createElement('div')
    this.performanceBeat.style.cssText =
      'position:absolute;top:50%;left:8px;width:10px;height:10px;margin-top:-5px;' +
      'border-radius:50%;background:#ffdf8b;transform:translateX(-50%);' +
      'box-shadow:0 0 8px rgba(255,223,139,.5)'
    this.performanceTrack.append(this.performanceTarget, this.performanceBeat)
    this.performanceStacks = document.createElement('div')
    this.performanceStacks.style.cssText = 'display:flex;gap:10px;color:#d7e4ec;font-size:9px'
    this.performanceHint = document.createElement('div')
    this.performanceHint.textContent = '攻击键红歌 · 互动键蓝歌 · 重合时命中'
    this.performanceHint.style.cssText = 'display:none;color:#9bc8dd;font-size:8px'
    this.performancePanel.append(
      perfHead,
      this.performanceTrack,
      this.performanceStacks,
      this.performanceHint,
    )
    this.root.append(this.performancePanel)
    this.syncOrientation()
    window.addEventListener('resize', this.syncOrientation)
    window.addEventListener('orientationchange', this.syncOrientation)

    this.bindJoystick()
    this.bindAttack()
    this.bindSkill()
    this.bindTap(this.interact, () => this.host.onInteract())
    this.bindTap(this.weapon, () => this.host.onWeaponSwitch())
    this.bindTap(this.pause, () => this.host.onPause())
  }

  /** 暂停/奖励/结算时只隐藏战斗按钮，QTE 覆盖层仍按自己的状态控制。 */
  setGameplayVisible(visible: boolean): void {
    const display = visible ? 'block' : 'none'
    this.joystickBase.style.display = display
    this.attack.style.display = display
    this.skill.style.display = display
    this.interact.style.display = display
    this.weapon.style.display = display
    this.pause.style.display = display
  }

  /** 抓取期间覆盖全屏，任意点击都算一次 QTE 点击。 */
  setQteMode(active: boolean): void {
    this.qteLayer.style.display = active ? 'block' : 'none'
  }

  /** 演奏模式：攻击/互动改为红蓝歌，技能变为结束。 */
  setPerformanceMode(active: boolean): void {
    this.performing = active
    this.attack.textContent = active ? '红歌' : '攻击'
    this.attack.style.background = active ? '#a8323b' : '#7d2d2d'
    this.interact.textContent = active ? '蓝歌' : '互动'
    this.interact.style.background = active ? '#2c5d9d' : '#2f6a5a'
    this.syncSkillButton()
  }

  /** 演奏节拍条：移动端没有 PC 的 SkillHud 演奏面板，这里补一条。 */
  setPerformanceSnapshot(
    snapshot: {
      beatProgress: number
      onBeat: boolean
      redStacks: number
      blueStacks: number
      maxStacks: number
      redRemainingMs: number
      blueRemainingMs: number
    } | null,
    mana?: { current: number; maximum: number; songCost: number },
  ): void {
    if (!snapshot) {
      this.performancePanel.style.display = 'none'
      this.performanceFeedback = null
      return
    }
    this.performancePanel.style.display = 'flex'
    this.performanceMana.textContent = mana
      ? `魔力 ${Math.ceil(mana.current)}/${Math.ceil(mana.maximum)} · 每首 ${mana.songCost}`
      : ''
    const timer = (ms: number): string => (ms > 0 ? ` ${Math.ceil(ms / 1000)}s` : '')
    this.performanceStacks.textContent =
      `红 ${snapshot.redStacks}/${snapshot.maxStacks}${timer(snapshot.redRemainingMs)} · ` +
      `蓝 ${snapshot.blueStacks}/${snapshot.maxStacks}${timer(snapshot.blueRemainingMs)}`
    const width = Math.max(16, this.performanceTrack.clientWidth)
    const progress = Math.max(0, Math.min(1, snapshot.beatProgress))
    this.performanceTitle.textContent = '演奏中 · 技能键结束'
    this.performanceTitle.style.color = '#ffe8a3'
    const now = performance.now()
    if (this.performanceFeedback && now >= this.performanceFeedback.until)
      this.performanceFeedback = null
    const feedback = this.performanceFeedback
    this.performanceTrack.style.background =
      feedback?.hit === true
        ? 'rgba(70,200,125,.52)'
        : feedback?.hit === false
          ? 'rgba(120,128,140,.45)'
          : 'rgba(39,56,70,.72)'
    this.performancePanel.style.borderColor =
      feedback?.hit === true
        ? 'rgba(110,240,160,.85)'
        : feedback?.hit === false
          ? 'rgba(160,170,185,.55)'
          : 'rgba(123,199,232,.35)'
    this.performanceBeat.style.left = `${8 + (width - 16) * progress}px`
    this.performanceBeat.style.background = feedback
      ? feedback.hit
        ? '#6cf0a2'
        : '#9aa4b2'
      : snapshot.onBeat
        ? '#fff3ba'
        : '#ffdf8b'
    this.performanceTarget.style.borderColor =
      feedback?.hit === true ? '#6cf0a2' : feedback?.hit === false ? '#9aa4b2' : '#ffdf8b'
    this.performanceTarget.style.borderWidth = snapshot.onBeat ? '2.5px' : '1.5px'
  }

  /**
   * 只在真正按下并结算后闪一次颜色：绿色=命中，灰色=没命中。
   * 不再用持续文字提示，避免把“处于命中窗口”误读成“已经命中”。
   */
  flashPerformanceFeedback(hit: boolean): void {
    this.performanceFeedback = { hit, until: performance.now() + 450 }
    this.performanceTrack.style.background = hit
      ? 'rgba(70,200,125,.52)'
      : 'rgba(120,128,140,.45)'
    this.performancePanel.style.borderColor = hit
      ? 'rgba(110,240,160,.85)'
      : 'rgba(160,170,185,.55)'
    this.performanceBeat.style.background = hit ? '#6cf0a2' : '#9aa4b2'
    this.performanceTarget.style.borderColor = hit ? '#6cf0a2' : '#9aa4b2'
  }

  /** 奕川放置棋子时提示技能键当前状态。 */
  setPlacingMode(active: boolean): void {
    this.placing = active
    this.syncSkillButton()
  }

  /**
   * 技能键的文案由「演奏」和「落子」两个状态共同决定。
   * 不能各写各的：每帧先 placing 再 performance(false)，后者会把「落子」冲回「技能」。
   */
  private syncSkillButton(): void {
    const highlighted = this.performing || this.placing
    this.skill.textContent = this.performing ? '结束' : this.placing ? '落子' : '技能'
    this.skill.style.background = highlighted ? '#8a5a18' : '#4b3d78'
    this.skill.style.borderColor = highlighted ? '#ffd58a' : 'rgba(255,255,255,.4)'
    this.skill.style.boxShadow = highlighted ? '0 0 22px rgba(255,190,90,.85)' : 'none'
  }

  /** 技能真正开启时让技能键跳一下——只靠文字变化太容易被战斗画面淹掉。 */
  pulseSkill(): void {
    this.skill.animate?.(
      [
        { transform: 'scale(1)', filter: 'brightness(1)' },
        { transform: 'scale(1.22)', filter: 'brightness(1.6)' },
        { transform: 'scale(1)', filter: 'brightness(1)' },
      ],
      { duration: 420, easing: 'ease-out' },
    )
  }

  /** 武器槽满：移动端用可点的槽位按钮代替键盘 1/2。 */
  showWeaponChoice(
    slots: readonly { label: string }[],
    onChoose: (slot: number) => void,
    onCancel: () => void,
  ): void {
    const signature = slots.map((slot) => slot.label).join('|')
    if (signature === this.weaponChoiceSignature && this.weaponChoice.style.display === 'flex')
      return
    this.weaponChoiceSignature = signature
    this.weaponChoice.replaceChildren()
    const title = document.createElement('div')
    title.textContent = '武器槽已满 · 选择要替换的武器'
    title.style.cssText = 'font-weight:600;text-align:center;color:#ffe8a3'
    this.weaponChoice.append(title)
    const row = document.createElement('div')
    row.style.cssText = 'display:flex;gap:6px'
    slots.forEach((slot, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = slot.label
      button.style.cssText =
        'flex:1;min-width:0;height:34px;padding:0 6px;border-radius:5px;cursor:pointer;' +
        'border:1px solid #d5b274;background:#3c5139;color:#fff4d4;' +
        'font:600 11px system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault()
        event.stopPropagation()
        onChoose(index)
      })
      row.append(button)
    })
    const cancel = document.createElement('button')
    cancel.type = 'button'
    cancel.textContent = '取消'
    cancel.style.cssText =
      'height:28px;border-radius:5px;cursor:pointer;border:1px solid #7585a0;' +
      'background:#2b3342;color:#dfe7f2;font:600 11px system-ui,sans-serif'
    cancel.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    })
    this.weaponChoice.append(row, cancel)
    this.weaponChoice.style.display = 'flex'
  }

  hideWeaponChoice(): void {
    this.weaponChoice.style.display = 'none'
    this.weaponChoiceSignature = ''
  }

  destroy(): void {
    window.removeEventListener('resize', this.syncOrientation)
    window.removeEventListener('orientationchange', this.syncOrientation)
    this.root.remove()
  }

  private readonly syncOrientation = (): void => {
    this.rotateLayer.style.display =
      window.innerHeight > window.innerWidth && window.innerWidth < 900 ? 'flex' : 'none'
  }

  private button(
    label: string,
    side: 'left' | 'right',
    width: number,
    height: number,
    background: string,
    bottom = 24,
    right = 24,
  ): HTMLButtonElement {
    const button = document.createElement('button')
    button.textContent = label
    button.style.cssText =
      `position:absolute;${side}:calc(env(safe-area-inset-${side},0px) + ${right}px);` +
      `bottom:calc(env(safe-area-inset-bottom,0px) + ${bottom}px);` +
      `width:${width}px;height:${height}px;border-radius:50%;` +
      `border:2px solid rgba(255,255,255,.4);background:${background};color:#fff;` +
      `font:600 ${width < 70 ? 12 : 14}px system-ui,sans-serif;pointer-events:auto;` +
      'touch-action:none;user-select:none;-webkit-user-select:none'
    button.addEventListener('contextmenu', (event) => event.preventDefault())
    return button
  }

  private bindTap(button: HTMLButtonElement, action: () => void): void {
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      button.setPointerCapture(event.pointerId)
      action()
    })
  }

  private bindJoystick(): void {
    this.joystickBase.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.joystickBase.setPointerCapture(event.pointerId)
      const rect = this.joystickBase.getBoundingClientRect()
      this.joystick = {
        pointerId: event.pointerId,
        originX: rect.left + rect.width / 2,
        originY: rect.top + rect.height / 2,
      }
      this.updateJoystick(event.clientX, event.clientY)
    })
    this.joystickBase.addEventListener('pointermove', (event) => {
      if (this.joystick?.pointerId !== event.pointerId) return
      event.preventDefault()
      this.updateJoystick(event.clientX, event.clientY)
    })
    const end = (event: PointerEvent): void => {
      if (this.joystick?.pointerId !== event.pointerId) return
      this.joystick = null
      this.joystickKnob.style.transform = 'translate(0,0)'
      this.host.onMove(null)
    }
    this.joystickBase.addEventListener('pointerup', end)
    this.joystickBase.addEventListener('pointercancel', end)
  }

  private updateJoystick(x: number, y: number): void {
    if (!this.joystick) return
    const dx = x - this.joystick.originX
    const dy = y - this.joystick.originY
    const length = Math.hypot(dx, dy)
    const clamped = Math.min(1, length / JOYSTICK_RADIUS)
    const nx = length > 0 ? (dx / length) * clamped : 0
    const ny = length > 0 ? (dy / length) * clamped : 0
    this.joystickKnob.style.transform = `translate(${nx * JOYSTICK_RADIUS}px,${ny * JOYSTICK_RADIUS}px)`
    this.host.onMove({ x: nx, y: ny })
  }

  private bindAttack(): void {
    this.attack.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.attack.setPointerCapture(event.pointerId)
      this.attackPointer = event.pointerId
      this.attackOrigin = { x: event.clientX, y: event.clientY }
      this.attackDragging = false
      this.host.onAttackDown()
    })
    this.attack.addEventListener('pointermove', (event) => {
      if (this.attackPointer !== event.pointerId || !this.attackOrigin) return
      event.preventDefault()
      const dx = event.clientX - this.attackOrigin.x
      const dy = event.clientY - this.attackOrigin.y
      if (!this.attackDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD) this.attackDragging = true
      if (this.attackDragging) this.host.onAttackDrag({ x: dx, y: dy })
    })
    const end = (event: PointerEvent): void => {
      if (this.attackPointer !== event.pointerId) return
      this.attackPointer = null
      this.attackOrigin = null
      this.attackDragging = false
      this.host.onAttackUp()
    }
    this.attack.addEventListener('pointerup', end)
    this.attack.addEventListener('pointercancel', end)
  }

  private bindSkill(): void {
    this.skill.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.skill.setPointerCapture(event.pointerId)
      this.skillPointer = event.pointerId
      this.skillOrigin = { x: event.clientX, y: event.clientY }
      this.skillDragging = false
      this.host.onSkillDown()
    })
    this.skill.addEventListener('pointermove', (event) => {
      if (this.skillPointer !== event.pointerId || !this.skillOrigin) return
      event.preventDefault()
      const dx = event.clientX - this.skillOrigin.x
      const dy = event.clientY - this.skillOrigin.y
      if (!this.skillDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD) this.skillDragging = true
      if (this.skillDragging) this.host.onSkillDrag({ x: dx, y: dy })
    })
    const end = (event: PointerEvent): void => {
      if (this.skillPointer !== event.pointerId) return
      const dy = this.skillOrigin ? event.clientY - this.skillOrigin.y : 0
      this.skillPointer = null
      this.skillOrigin = null
      this.skillDragging = false
      this.host.onSkillUp(dy < -SKILL_CANCEL_DISTANCE)
    }
    this.skill.addEventListener('pointerup', end)
    this.skill.addEventListener('pointercancel', end)
  }
}
