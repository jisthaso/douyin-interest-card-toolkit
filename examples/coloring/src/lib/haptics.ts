import Taro from '@tarojs/taro'

type DouyinTaroRuntime = typeof Taro & {
  vibrateShort?: (opts: { fail?: () => void }) => unknown
  vibrateLong?: (opts: { fail?: () => void }) => unknown
}
const runtime = Taro as DouyinTaroRuntime

let lastShortAt = 0

/** 填色轻震：节流防连点发麻，失败静默。 */
export function vibrateFill() {
  const now = Date.now()
  if (now - lastShortAt < 120) return
  lastShortAt = now
  try {
    runtime.vibrateShort?.({ fail: () => undefined })
  } catch {
    /* 静默 */
  }
}

/** 完成庆祝震：三记短震节奏。 */
export function vibrateCelebrate() {
  ;[0, 150, 300].forEach((off) => {
    setTimeout(() => {
      try {
        runtime.vibrateShort?.({ fail: () => undefined })
      } catch {
        /* 静默 */
      }
    }, off)
  })
}
