import { describe, expect, it } from 'vitest'
import { detectInputMode, resolveInputMode, type InputSignals } from './deviceMode'

const phone: InputSignals = {
  coarsePointer: true,
  hover: false,
  maxTouchPoints: 5,
  userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
}

const tablet: InputSignals = {
  coarsePointer: true,
  hover: false,
  maxTouchPoints: 5,
  userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
}

const touchLaptop: InputSignals = {
  coarsePointer: false,
  hover: true,
  maxTouchPoints: 10,
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120',
}

const desktop: InputSignals = {
  coarsePointer: false,
  hover: true,
  maxTouchPoints: 0,
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120',
}

const ipadDesktopMode: InputSignals = {
  coarsePointer: false,
  hover: false,
  maxTouchPoints: 5,
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15',
}

describe('detectInputMode', () => {
  it('手机/平板触屏默认触屏', () => {
    expect(detectInputMode(phone)).toBe('touch')
    expect(detectInputMode(tablet)).toBe('touch')
  })

  it('触屏笔记本默认键鼠', () => {
    expect(detectInputMode(touchLaptop)).toBe('desktop')
  })

  it('普通桌面默认键鼠', () => {
    expect(detectInputMode(desktop)).toBe('desktop')
  })

  it('iPadOS 桌面模式仍识别为触屏', () => {
    expect(detectInputMode(ipadDesktopMode)).toBe('touch')
  })

  it('UA 单独不能把无触摸设备判成触屏', () => {
    expect(
      detectInputMode({ ...phone, maxTouchPoints: 0, coarsePointer: false, hover: true }),
    ).toBe('desktop')
  })
})

describe('resolveInputMode', () => {
  it('手动覆盖优先于自动判断', () => {
    expect(resolveInputMode('desktop', phone)).toBe('desktop')
    expect(resolveInputMode('touch', desktop)).toBe('touch')
  })

  it('auto 使用自动判断', () => {
    expect(resolveInputMode('auto', phone)).toBe('touch')
    expect(resolveInputMode('auto', touchLaptop)).toBe('desktop')
  })
})
