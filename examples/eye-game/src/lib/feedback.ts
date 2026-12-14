/**
 * 音频 / 触感反馈（本地准备，V1.0.5 审核通过上线后随下一版发布）。
 *
 * - 震动：tt.vibrateShort / tt.vibrateLong，经 Taro 运行时调用，失败静默。
 * - 音效：tt.createInnerAudioContext 预创建实例池 + 预加载，失败静默，
 *   不阻塞玩法。页面挂载即 initFeedback() 建池并给每个实例设 src 触发
 *   加载（onCanplay 标记就绪），SFX_URLS 填入后即自动预加载，
 *   首次点击不用再等下载/解码。
 * - BGM：由 feed-card.json 的 BgMusicUrl + BgmConfig 由宿主播放，
 *   本模块不接管、不手动压低 BGM。ducking 只靠
 *   BgmConfig.bgm_ducking_volume（当前 0.85，接近 1 的小幅压低），
 *   避免每次音效都深压再弹回的泵动感。BackgroundAudioManager
 *   文档未声明 volume 属性，手动改它既不可靠又会与宿主 ducking
 *   叠加成双重深压，故这里绝不碰它，也绝不 pause/stop 平台 BGM。
 * - 同步：playSfx 里 audio.play() 是唯一关键动作（无 stop/seek 前置、
 *   无 ducking 前置），页面紧接着调 vibrateShort/Long，
 *   音效与震动同帧触发。
 */
import Taro from '@tarojs/taro'

export type SfxName = 'correct' | 'wrong' | 'levelup' | 'result' | 'tick' | 'hint'

// TODO(待发): 待发版时平台生成/托管后填入各音效的 https URL
// （点对叮 / 点错嗡 / 过关小号角 / 结算称号揭晓 / 倒计时最后 3 秒滴答）。
// URL 为空字符串期间 playSfx 直接 no-op，震动不受影响；
// 一旦填入，initFeedback() 建池时即给每个实例设 src 预加载。
// 填入时注意：音频域名需在 request 合法域名白名单内（见 capability 文档）；
// 素材本身要干净自然、起音无空白段（前导静音会直接变成听感延迟）、
// 峰值不过载，短音效时长控制在约 0.2~0.5s、过关/结算约 0.8~1.2s。
const SFX_URLS: Record<SfxName, string> = {
  correct: '',
  wrong: '',
  levelup: '',
  result: '',
  tick: '',
  hint: '',
}

// 干净自然优先：音量克制，不靠大音量盖 BGM（ducking 已小幅让位）。
const SFX_VOLUME: Record<SfxName, number> = {
  correct: 0.5,
  wrong: 0.45,
  levelup: 0.6,
  result: 0.6,
  tick: 0.4,
  hint: 0.45,
}

interface InnerAudioContextLike {
  src: string
  startTime: number
  autoplay: boolean
  loop: boolean
  obeyMuteSwitch: boolean
  volume: number
  play: () => void
  stop: () => void
  seek: (position: number) => void
  destroy: () => void
  onCanplay: (callback: () => void) => void
  onError: (callback: (error: unknown) => void) => void
  onEnded: (callback: () => void) => void
}

type DouyinTaroRuntime = typeof Taro & {
  createInnerAudioContext?: () => InnerAudioContextLike
  vibrateShort?: (options: { fail?: (error: unknown) => void }) => unknown
  vibrateLong?: (options: { fail?: (error: unknown) => void }) => unknown
}

const runtime = Taro as DouyinTaroRuntime

interface PooledSfx {
  audio: InnerAudioContextLike
  /** onCanplay 已触发，资源可播（预加载完成）。 */
  ready: boolean
  /** 已起播且尚未自然结束；复用时才需要 seek(0) 重触发。 */
  playing: boolean
}

/** 每个音效预创建 2 个实例轮换，避免快速连点时互相打断。 */
const POOL_SIZE = 2
const pool = new Map<SfxName, PooledSfx[]>()
const poolCursor = new Map<SfxName, number>()
let poolReady = false

/**
 * 预创建音效实例池并预加载（页面挂载 / 首次用户点击时调用，
 * 重复调用无副作用；运行时暂不可用时不锁死，下次调用可重试）。
 * 设 src 即触发宿主下载/解码；不做静音试播预热——那会触发宿主
 * ducking 让 BGM 在进页时无故下沉，也可能漏出可闻的起音。
 */
export function initFeedback() {
  if (poolReady) return
  try {
    const createAudio = runtime.createInnerAudioContext
    if (typeof createAudio !== 'function') return
    ;(Object.keys(SFX_URLS) as SfxName[]).forEach((name) => {
      const instances: PooledSfx[] = []
      for (let i = 0; i < POOL_SIZE; i += 1) {
        const audio = createAudio()
        const entry: PooledSfx = { audio, ready: false, playing: false }
        audio.autoplay = false
        audio.loop = false
        audio.obeyMuteSwitch = true
        audio.startTime = 0
        audio.volume = SFX_VOLUME[name]
        audio.onCanplay(() => {
          entry.ready = true
        })
        audio.onEnded(() => {
          entry.playing = false
        })
        audio.onError(() => {
          // 加载/播放失败静默，不阻塞玩法；下次 play() 由宿主重试加载
          entry.ready = false
          entry.playing = false
        })
        // URL 未填（待发 TODO）时不设置 src，避免无效资源报错；
        // 填入后此处立即设 src 预加载，首次点击零等待。
        if (SFX_URLS[name]) audio.src = SFX_URLS[name]
        instances.push(entry)
      }
      pool.set(name, instances)
      poolCursor.set(name, 0)
    })
    poolReady = true
  } catch {
    // 实例池创建失败静默，后续 playSfx 自动 no-op，下次 init 可重试
    pool.clear()
    poolCursor.clear()
    poolReady = false
  }
}

export function playSfx(name: SfxName) {
  const url = SFX_URLS[name]
  if (!url) return // TODO(待发): URL 未填入前直接 no-op
  try {
    initFeedback()
    const instances = pool.get(name)
    if (!instances || instances.length === 0) return
    const cursor = poolCursor.get(name) ?? 0
    poolCursor.set(name, (cursor + 1) % instances.length)
    const entry = instances[cursor]
    if (!entry.audio.src) entry.audio.src = url
    if (entry.playing) {
      // 仅复用未播完的实例时才 seek 回起点重触发；
      // 已预加载且停在起点的实例直接 play()，不加 stop/seek 延迟，
      // 保证与紧随其后的震动同步、起音干净。
      try {
        entry.audio.seek(0)
      } catch {
        // seek 失败忽略，继续 play
      }
    }
    entry.playing = true
    entry.audio.play()
  } catch {
    // 音效失败静默，不阻塞玩法
  }
}

function vibrate(kind: 'short' | 'long') {
  try {
    const fn = kind === 'short' ? runtime.vibrateShort : runtime.vibrateLong
    if (typeof fn !== 'function') return
    const result = fn({
      fail: () => {
        // 震动不可用/无权限时静默，不阻塞玩法
      },
    }) as { catch?: (onRejected: () => void) => void } | undefined
    result?.catch?.(() => undefined)
  } catch {
    // 震动失败静默，不阻塞玩法
  }
}

/** 点对 / 过关 / 结算揭晓：短震。 */
export function vibrateShort() {
  vibrate('short')
}

/** 点错：长震。 */
export function vibrateLong() {
  vibrate('long')
}
