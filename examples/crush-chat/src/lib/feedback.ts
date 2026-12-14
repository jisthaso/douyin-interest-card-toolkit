/**
 * 深夜聊天音频/触感反馈：短音效经平台托管后以 https 地址播放，
 * tt.createInnerAudioContext 预创建、失败静默；震动 tt.vibrateShort/Long。
 * 音量克制、遵循系统静音开关；BGM ducking 由 feed-card.json BgmConfig 控制。
 */
import Taro from '@tarojs/taro'

type SfxKey = 'msg' | 'send' | 'heatUp' | 'heatDown' | 'endingGood' | 'endingBad'

const SFX: Record<SfxKey, { src: string; volume: number }> = {
  // crush 消息到达提示音（0.45s）
  msg: {
    src: 'https://example.com/your-audio.mp3',
    volume: 0.55,
  },
  // 发送音（0.22s，仿微信咻+啵，短促轻快）
  send: {
    src: 'https://example.com/your-audio.mp3',
    volume: 0.45,
  },
  // 热度涨微音效（0.5s，极克制）
  heatUp: {
    src: 'https://example.com/your-audio.mp3',
    volume: 0.32,
  },
  // 热度落微音效（0.5s，更轻）
  heatDown: {
    src: 'https://example.com/your-audio.mp3',
    volume: 0.22,
  },
  // 好结局揭晓音（1.3s）
  endingGood: {
    src: 'https://example.com/your-audio.mp3',
    volume: 0.6,
  },
  // 坏结局低沉音（1.1s）
  endingBad: {
    src: 'https://example.com/your-audio.mp3',
    volume: 0.55,
  },
}

interface AudioCtx {
  src: string
  volume: number
  obeyMuteSwitch: boolean
  autoplay: boolean
  loop: boolean
  play: () => void
  seek: (pos: number) => void
  onError: (cb: (err: unknown) => void) => void
}

type FeedbackRuntime = typeof Taro & {
  createInnerAudioContext?: () => AudioCtx
  vibrateShort?: (opts: { fail?: () => void }) => void
  vibrateLong?: (opts: { fail?: () => void }) => void
}

const runtime = Taro as FeedbackRuntime
const contexts: Partial<Record<SfxKey, AudioCtx>> = {}
let initialized = false

/** 预创建全部音效上下文（封面挂载/首次点击时调用），失败静默 */
export function initFeedback() {
  if (initialized) return
  initialized = true
  try {
    if (typeof runtime.createInnerAudioContext !== 'function') return
    ;(Object.keys(SFX) as SfxKey[]).forEach((key) => {
      try {
        const ctx = runtime.createInnerAudioContext!()
        ctx.autoplay = false
        ctx.loop = false
        ctx.obeyMuteSwitch = true
        ctx.volume = SFX[key].volume
        ctx.onError(() => undefined)
        ctx.src = SFX[key].src
        contexts[key] = ctx
      } catch {
        // 单个音效创建失败不影响玩法
      }
    })
  } catch {
    // 静默
  }
}

function play(key: SfxKey) {
  try {
    initFeedback()
    const ctx = contexts[key]
    if (!ctx) return
    try {
      ctx.seek(0)
    } catch {
      // ignore
    }
    ctx.play()
  } catch {
    // 静默，不打断聊天节奏
  }
}

export function vibrateShort() {
  try {
    runtime.vibrateShort?.({ fail: () => undefined })
  } catch {
    // 静默
  }
}

export function vibrateLong() {
  try {
    runtime.vibrateLong?.({ fail: () => undefined })
  } catch {
    // 静默
  }
}

/** crush 消息到达：提示音 + 双短震（单次30ms太轻，双脉冲才有来消息感） */
export function feedbackMsgArrived() {
  play('msg')
  vibrateShort()
  setTimeout(vibrateShort, 140)
}

/** 自己发送：咻声 */
export function feedbackSend() {
  play('send')
}

/** 热度涨：微音效（与涨特效同步，调用方做短延迟错开消息音） */
export function feedbackHeatUp() {
  play('heatUp')
}

/** 热度落：更轻的微音效 */
export function feedbackHeatDown() {
  play('heatDown')
}

/** 结局揭晓：好结局上行暖音+短震，坏结局低沉音+长震 */
export function feedbackEnding(good: boolean) {
  if (good) {
    play('endingGood')
    vibrateShort()
  } else {
    play('endingBad')
    vibrateLong()
  }
}
