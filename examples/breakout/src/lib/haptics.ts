/**
 * 打砖块大作战 · 触感反馈（无游戏音效版）
 *
 * 背景：平台只有 tt.createInnerAudioContext 一种音频 API（capability 文档
 * 核实：无 WebAudioContext/预解码/低延迟通道），播放管线固有延迟压不掉，
 * 碎砖/接球这类高频碰撞音效必然滞后于画面，越响越出戏。故去掉全部游戏
 * 音效，只保留宿主 BGM（feed/feed-card.json BgMusicUrl）+ 本模块震动。
 *
 * 震动 API 只有两档（文档核实）：tt.vibrateShort（Android 30ms/iOS 15ms）、
 * tt.vibrateLong（400ms），无强度参数。分档靠节奏型 + 节流实现：
 * - 挡板接球：单记短震，节流 130ms（最高频，必须跟手、不能糊）
 * - 碎砖：单记短震，节流 240ms（连碎合并成一下，不连震发麻）
 * - 爆炸砖：双记短震（间隔 90ms），节流 350ms
 * - 正面道具：双记短震（间隔 120ms）；负面胶囊：双记慢震（间隔 180ms）
 * - Boss 受击：单记短震，节流 300ms
 * - 过关：三记短震节奏（0/130/260ms）
 * - 掉弹球：长震；Boss 击败：长震 + 450ms 后补一记短震
 * 全局仲裁：长震触发时取消未执行的节奏尾巴；短震之间全局最小间隔 60ms，
 * 挡板接球可越过碎砖的节流（接球手感优先），但不越过自己的节流。
 * 全部失败静默 catch，绝不阻塞游戏循环。
 */
import Taro from '@tarojs/taro'

type DouyinTaroRuntime = typeof Taro & {
  vibrateShort?: (opts: { fail?: () => void }) => unknown
  vibrateLong?: (opts: { fail?: () => void }) => unknown
}
const runtime = Taro as DouyinTaroRuntime

function nowMs(): number {
  try {
    return performance.now()
  } catch {
    return Date.now()
  }
}

let lastAnyShortAt = -Infinity
let lastLongAt = -Infinity
let patternTimers: ReturnType<typeof setTimeout>[] = []

function rawShort() {
  lastAnyShortAt = nowMs()
  try {
    runtime.vibrateShort?.({ fail: () => undefined })
  } catch {
    /* 静默 */
  }
}

function rawLong() {
  lastLongAt = nowMs()
  // 长震是大事件，取消之前排队的节奏尾巴，避免糊在一起
  patternTimers.forEach((t) => clearTimeout(t))
  patternTimers = []
  try {
    runtime.vibrateLong?.({ fail: () => undefined })
  } catch {
    /* 静默 */
  }
}

/** 节奏型：offsets 为相对触发时刻的短震时间点（ms），首记立即执行。 */
function pattern(offsets: number[]) {
  offsets.forEach((off) => {
    if (off <= 0) rawShort()
    else patternTimers.push(setTimeout(rawShort, off))
  })
}

const lastAt = new Map<string, number>()
function throttled(key: string, minIntervalMs: number): boolean {
  const now = nowMs()
  if (now - (lastAt.get(key) ?? -Infinity) < minIntervalMs) return true
  lastAt.set(key, now)
  return false
}

/** 挡板接球：与反弹同帧，单记短震。手感优先级最高。 */
export function vibratePaddleBounce() {
  if (throttled('paddle', 130)) return
  if (nowMs() - lastLongAt < 250) return
  rawShort()
}

/** 碎砖：单记短震，连碎合并。combo 高时节奏不变（API 无强度档），靠节流防糊。 */
export function vibrateBrick() {
  if (throttled('brick', 240)) return
  if (nowMs() - lastAnyShortAt < 60) return
  if (nowMs() - lastLongAt < 250) return
  rawShort()
}

/** 爆炸砖：双记急震，与屏震同帧起震。 */
export function vibrateExplosion() {
  if (throttled('explosion', 350)) return
  pattern([0, 90])
}

/** 道具激发：正面双记轻快，负面双记拖沓，一摸就知道好坏。 */
export function vibratePowerup(bad: boolean) {
  if (throttled('powerup', 300)) return
  pattern(bad ? [0, 180] : [0, 120])
}

/** Boss 受击：单记短震，高频命中靠节流。 */
export function vibrateBossHit() {
  if (throttled('bossHit', 300)) return
  if (nowMs() - lastAnyShortAt < 60) return
  rawShort()
}

/** 掉弹球：长震。 */
export function vibrateDropBall() {
  if (throttled('dropBall', 500)) return
  rawLong()
}

/** 过关：三记短震节奏。 */
export function vibrateLevelClear() {
  if (throttled('levelClear', 600)) return
  pattern([0, 130, 260])
}

/** Boss 击败：长震 + 补一记短震收尾。 */
export function vibrateBossDefeat() {
  if (throttled('bossDefeat', 600)) return
  rawLong()
  patternTimers.push(setTimeout(rawShort, 450))
}
