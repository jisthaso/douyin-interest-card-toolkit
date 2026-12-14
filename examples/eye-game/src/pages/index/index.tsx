/**
 * 样式强约束（兴趣卡落地页主应用）：
 * 布局、间距、字号、圆角、阴影、颜色等静态视觉必须优先使用 TailwindCSS className；
 * 禁止用成片内联 style 或页面级 SCSS/CSS 承接可用 Tailwind 表达的样式。
 * 内联 style 仅用于运行时动态值（色块颜色、倒计时条宽度、网格尺寸）或必要 Taro 补丁。
 * 禁止固定 px 的 Tailwind 任意值；优先 text-xs/sm/base/lg 等标准字号类。
 * 落地页 Tailwind bg-gradient-to-* 不生效，用纯色 + box-shadow。
 *
 * 99%的人过不了第10关：眼力找色限时挑战，纯本地玩法（状态只存在本页 state，
 * 历史最佳尝试 localStorage，不可用则内存），零输入框、零 UGC。
 */
import { View, Text } from '@tarojs/components'
import { useEffect, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { initFeedback, playSfx, vibrateLong, vibrateShort } from '@/lib/feedback'

type ModeKey = 'casual' | 'standard' | 'devil'
type Phase = 'intro' | 'playing' | 'result'

interface Mode {
  key: ModeKey
  name: string
  desc: string
  time: number
  penalty: number
  deltaScale: number
  titleAdjust: number
}

const MODES: Mode[] = [
  { key: 'casual', name: '休闲', desc: '90 秒 · 点错扣 1 秒 · 色差明显', time: 90, penalty: 1, deltaScale: 1.5, titleAdjust: -4 },
  { key: 'standard', name: '标准', desc: '60 秒 · 点错扣 2 秒 · 正常色差', time: 60, penalty: 2, deltaScale: 1, titleAdjust: 0 },
  { key: 'devil', name: '魔鬼', desc: '45 秒 · 点错扣 3 秒 · 色差极小', time: 45, penalty: 3, deltaScale: 0.65, titleAdjust: 4 },
]

const STAGES: { min: number; name: string }[] = [
  { min: 19, name: '传说局' },
  { min: 15, name: '地狱局' },
  { min: 12, name: '大师局' },
  { min: 9, name: '专家局' },
  { min: 7, name: '高手局' },
  { min: 5, name: '进阶局' },
  { min: 3, name: '入门局' },
  { min: 1, name: '热身局' },
]

interface Tier {
  min: number
  title: string
  comment: string
}

const TIERS: Tier[] = [
  { min: 23, title: '破妄天尊', comment: '甲方改的第 8 版你都能一眼看出改了哪，这眼力不去修仙可惜了。' },
  { min: 19, title: '天眼真君', comment: '色差再小也逃不过你，找茬游戏你从来没输过。' },
  { min: 16, title: '火眼金睛', comment: '已经是那 1% 里的尖子了，朋友圈没人敢跟你比眼力。' },
  { min: 13, title: '眼观六路', comment: '稳稳过了第 10 关，99% 的人只能在你身后看热闹。' },
  { min: 10, title: '初窥门径', comment: '摸到第 10 关的门槛了，再练两局就能把 99% 甩在身后。' },
  { min: 7, title: '肉眼凡胎', comment: '中规中矩，亮度拉满、眯起眼睛，能再进两关。' },
  { min: 4, title: '眼花缭乱', comment: '色块已经开始重影了，建议先揉揉眼睛再来。' },
  { min: 0, title: '蒙眼摸鱼', comment: '建议把手机亮度拉满再来一次，或者……你刚才是不是闭着眼睛点的？' },
]

function gridSize(level: number): number {
  if (level <= 2) return 3
  if (level <= 4) return 4
  if (level <= 6) return 5
  if (level <= 8) return 6
  if (level <= 11) return 7
  if (level <= 14) return 8
  if (level <= 18) return 9
  return 10
}

function stageName(level: number): string {
  return STAGES.find((s) => level >= s.min)?.name ?? '热身局'
}

interface Round {
  size: number
  baseColor: string
  oddColor: string
  oddIndex: number
}

function makeRound(level: number, mode: Mode): Round {
  const size = gridSize(level)
  const hue = Math.floor(Math.random() * 360)
  const sat = 68 + Math.floor(Math.random() * 18)
  const light = 44 + Math.floor(Math.random() * 12)
  const delta = Math.max(2, 15 * Math.pow(0.9, level - 1)) * mode.deltaScale
  const oddLight = Math.min(80, light + delta)
  return {
    size,
    baseColor: `hsl(${hue}, ${sat}%, ${light}%)`,
    oddColor: `hsl(${hue}, ${sat}%, ${oddLight}%)`,
    oddIndex: Math.floor(Math.random() * size * size),
  }
}

function loadBest(mode: ModeKey): number {
  try {
    const v = Number(localStorage.getItem(`eye-best-${mode}`))
    return Number.isFinite(v) && v > 0 ? v : 0
  } catch {
    return 0
  }
}

function saveBest(mode: ModeKey, level: number) {
  try {
    localStorage.setItem(`eye-best-${mode}`, String(level))
  } catch {
    // localStorage 不可用时只保留内存记录
  }
}

export default function IndexPage() {
  const [phase, setPhase] = useState<Phase>('intro')
  const [modeKey, setModeKey] = useState<ModeKey>('standard')
  const [level, setLevel] = useState(1)
  const [round, setRound] = useState<Round | null>(null)
  const [timeLeft, setTimeLeft] = useState(60)
  const [mistakes, setMistakes] = useState(0)
  const [hintsLeft, setHintsLeft] = useState(3)
  const [hintIdx, setHintIdx] = useState<number | null>(null)
  const [wrongIdx, setWrongIdx] = useState<number | null>(null)
  const [warmWrong, setWarmWrong] = useState<number | null>(null)
  const [warmMsg, setWarmMsg] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [best, setBest] = useState<Record<ModeKey, number>>({ casual: 0, standard: 0, devil: 0 })
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wrongTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastTickSecond = useRef<number | null>(null)

  const mode = MODES.find((m) => m.key === modeKey) ?? MODES[1]

  useEffect(() => {
    setBest({ casual: loadBest('casual'), standard: loadBest('standard'), devil: loadBest('devil') })
    initFeedback()
  }, [])

  // 倒计时最后 3 秒滴答，与红色倒计时特效同步（每整秒只响一次）
  useEffect(() => {
    if (phase !== 'playing') return
    const second = Math.ceil(timeLeft)
    if (second >= 1 && second <= 3 && lastTickSecond.current !== second) {
      lastTickSecond.current = second
      playSfx('tick')
    }
  }, [phase, timeLeft])

  // 结算称号揭晓：音效 + 短震（进入 result 时触发一次）
  useEffect(() => {
    if (phase !== 'result') return
    playSfx('result')
    vibrateShort()
  }, [phase])

  useEffect(() => {
    if (phase !== 'playing') return
    const timer = setInterval(() => {
      setTimeLeft((t) => {
        const next = Math.round((t - 0.1) * 10) / 10
        if (next <= 0) {
          clearInterval(timer)
          setPhase('result')
          return 0
        }
        return next
      })
    }, 100)
    return () => clearInterval(timer)
  }, [phase])

  useEffect(() => {
    if (phase !== 'result') return
    setBest((prev) => {
      if (level <= prev[modeKey]) return prev
      saveBest(modeKey, level)
      return { ...prev, [modeKey]: level }
    })
  }, [phase, level, modeKey])

  const showBanner = (text: string) => {
    setBanner(text)
    if (bannerTimer.current) clearTimeout(bannerTimer.current)
    bannerTimer.current = setTimeout(() => setBanner(null), 1600)
  }

  const start = () => {
    initFeedback()
    lastTickSecond.current = null
    setLevel(1)
    setMistakes(0)
    setHintsLeft(3)
    setHintIdx(null)
    setWrongIdx(null)
    setBanner(null)
    setTimeLeft(mode.time)
    setRound(makeRound(1, mode))
    setPhase('playing')
  }

  const tapWarm = (index: number) => {
    if (index === 6) {
      playSfx('correct')
      vibrateShort()
      start()
    } else {
      playSfx('wrong')
      vibrateLong()
      setWarmWrong(index)
      setWarmMsg('这块没毛病，再瞅瞅——点中不一样的那块直接开局')
      if (wrongTimer.current) clearTimeout(wrongTimer.current)
      wrongTimer.current = setTimeout(() => setWarmWrong(null), 450)
    }
  }

  // 每局 3 次提示：高亮异色块约 0.9 秒，不自动过关；每次扣 5 秒，
  // 扣时后时间 ≤0 按超时结算。提示不算点错、不影响称号。
  const useHint = () => {
    if (phase !== 'playing' || !round || hintsLeft <= 0 || hintIdx !== null) return
    playSfx('hint')
    vibrateShort()
    setHintsLeft((h) => h - 1)
    setHintIdx(round.oddIndex)
    if (hintTimer.current) clearTimeout(hintTimer.current)
    hintTimer.current = setTimeout(() => setHintIdx(null), 900)
    setTimeLeft((t) => {
      const next = Math.round((t - 5) * 10) / 10
      if (next <= 0) {
        setPhase('result')
        return 0
      }
      return next
    })
  }

  const tapTile = (index: number) => {
    if (phase !== 'playing' || !round) return
    if (index === round.oddIndex) {
      const next = level + 1
      const isMilestone = next === 10 || next === 11 || stageName(next) !== stageName(level)
      // 普通点对：叮 + 短震；里程碑过关（第 10/11 关、进新阶段）：小号角 + 短震
      playSfx(isMilestone ? 'levelup' : 'correct')
      vibrateShort()
      setHintIdx(null)
      setLevel(next)
      setRound(makeRound(next, mode))
      if (next === 10) {
        showBanner('第 10 关 · 99% 的人倒在这里')
      } else if (next === 11) {
        showBanner('你已经是那 1%！')
      } else if (stageName(next) !== stageName(level)) {
        showBanner(`进入${stageName(next)}`)
      }
    } else {
      playSfx('wrong')
      vibrateLong()
      setMistakes((m) => m + 1)
      setWrongIdx(index)
      setTimeLeft((t) => Math.max(0, Math.round((t - mode.penalty) * 10) / 10))
      if (wrongTimer.current) clearTimeout(wrongTimer.current)
      wrongTimer.current = setTimeout(() => setWrongIdx(null), 420)
    }
  }

  const adjusted = level + mode.titleAdjust
  const tier = TIERS.find((t) => adjusted >= t.min) ?? TIERS[TIERS.length - 1]
  const timePct = Math.max(0, Math.min(100, (timeLeft / mode.time) * 100))

  return (
    <View className="flex h-screen flex-col overflow-hidden bg-[#10101e]">
      <CustomNavSpace />
      <View className="flex min-h-0 flex-1 flex-col px-5 pb-5">
        {phase === 'intro' ? (
          <View className="flex min-h-0 flex-1 flex-col items-center justify-between py-1">
            <View className="rounded-full border border-[#ffd60a]/40 bg-[#ffd60a]/10 px-3 py-1">
              <Text className="block text-xs font-bold text-[#ffd60a]">眼力挑战 · 限时找色</Text>
            </View>

            <View className="flex flex-row items-baseline justify-center">
              <Text className="block text-4xl font-extrabold leading-tight text-[#ffd60a]">99%</Text>
              <Text className="block text-4xl font-extrabold leading-tight text-white">的人</Text>
            </View>
            <View className="flex flex-row items-baseline justify-center">
              <Text className="block text-4xl font-extrabold leading-tight text-white">过不了</Text>
              <Text className="block text-4xl font-extrabold leading-tight text-[#ff4d6d]">第10关</Text>
            </View>
            <Text className="block px-2 text-center text-sm text-white/70">
              找出不一样的那块，网格越来越大，色差越来越小
            </Text>

            <View className="w-3/5 rounded-3xl border border-white/10 bg-white/5 p-3 shadow-[0_10px_30px_rgba(0,0,0,0.45)]">
              <View className="flex flex-row flex-wrap justify-between">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                  <View
                    key={i}
                    className={
                      (i === 6 ? 'eye-breathe ' : '') +
                      (warmWrong === i ? 'eye-shake ' : '') +
                      'mb-2 rounded-xl'
                    }
                    onClick={() => tapWarm(i)}
                    style={{
                      width: '31.5%',
                      aspectRatio: '1',
                      backgroundColor: i === 6 ? '#5b8cff' : '#2563eb',
                    }}
                  />
                ))}
              </View>
              <Text className="block px-1 text-center text-xs text-white/60">
                {warmMsg ?? '先热个身：点中不一样的那块，直接开局'}
              </Text>
            </View>

            <View className="flex w-full flex-row gap-2">
              {MODES.map((m) => (
                <View
                  key={m.key}
                  className={
                    modeKey === m.key
                      ? 'flex min-w-0 flex-1 flex-col items-center rounded-2xl bg-[#ffd60a] px-1 py-2 shadow-[0_6px_18px_rgba(255,214,10,0.35)]'
                      : 'flex min-w-0 flex-1 flex-col items-center rounded-2xl border border-white/15 bg-white/5 px-1 py-2'
                  }
                  onClick={() => setModeKey(m.key)}
                >
                  <Text
                    className={
                      modeKey === m.key
                        ? 'block w-full text-center text-base font-extrabold text-[#10101e]'
                        : 'block w-full text-center text-base font-extrabold text-white'
                    }
                  >
                    {m.name}
                  </Text>
                  <Text
                    className={
                      modeKey === m.key
                        ? 'block w-full text-center text-xs font-bold text-[#10101e]/70'
                        : 'block w-full text-center text-xs text-white/60'
                    }
                  >
                    {m.time} 秒
                  </Text>
                </View>
              ))}
            </View>
            <Text className="block px-2 text-center text-xs text-white/60">
              {mode.desc} · 每局3次提示（每次-5秒）
              {best[modeKey] > 0 ? ` · 历史最佳 第${best[modeKey]}关` : ''}
            </Text>

            <View
              className="flex h-16 w-full items-center justify-center rounded-full bg-[#ffd60a] px-6 shadow-[0_10px_28px_rgba(255,214,10,0.45)]"
              onClick={start}
            >
              <Text className="block w-full px-2 text-center text-lg font-extrabold text-[#10101e]">我偏要过第10关</Text>
            </View>

            <Text className="block px-2 text-center text-sm font-bold text-[#ffd60a]/80">打完揭晓你的眼力境界</Text>
          </View>
        ) : null}

        {phase === 'playing' && round ? (
          <View className="flex min-h-0 flex-1 flex-col">
            <View className="flex flex-row items-end justify-between">
              <View className="flex flex-col">
                <Text className="block text-2xl font-extrabold text-white">第 {level} 关</Text>
                <Text className="block text-sm text-[#ffd60a]">{stageName(level)} · {mode.name}模式</Text>
              </View>
              <Text className={timeLeft <= 10 ? 'block text-2xl font-extrabold text-[#ff4d6d]' : 'block text-2xl font-extrabold text-white'}>
                {Math.ceil(timeLeft)}s
              </Text>
            </View>
            <View className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
              <View
                className="h-full rounded-full"
                style={{
                  width: `${timePct}%`,
                  backgroundColor: timeLeft <= 10 ? '#ff4d6d' : '#ffd60a',
                }}
              />
            </View>

            <View className="flex min-h-0 flex-1 flex-col justify-center">
            <View className="flex h-8 items-center justify-center">
              {banner ? (
                <Text className="mx-2 block rounded-full bg-[#ffd60a] px-4 py-1 text-center text-sm font-extrabold text-[#10101e]">
                  {banner}
                </Text>
              ) : (
                <Text className="block text-sm text-white/70">找出不一样的那块，点错扣 {mode.penalty} 秒</Text>
              )}
            </View>

            <View
              className="mx-auto mt-3 flex flex-row flex-wrap justify-between rounded-2xl bg-white/5 p-2"
              style={{ width: `${Math.min(98, 82 + round.size * 2)}%` }}
            >
              {Array.from({ length: round.size * round.size }, (_, i) => (
                <View
                  key={`${level}-${i}`}
                  className={
                    (wrongIdx === i ? 'eye-shake ' : '') + (hintIdx === i ? 'eye-hint ' : '') + 'mb-1 rounded-md'
                  }
                  style={{
                    width: `${100 / round.size - 1}%`,
                    aspectRatio: '1',
                    backgroundColor: i === round.oddIndex ? round.oddColor : round.baseColor,
                    opacity: wrongIdx === i ? 0.45 : 1,
                  }}
                  onClick={() => tapTile(i)}
                />
              ))}
            </View>

            <View className="mt-4 flex flex-row items-center justify-between px-1">
              <Text className="block text-sm text-white/60">
                已点错 {mistakes} 次 · 历史最佳 第{Math.max(best[modeKey], level)}关
              </Text>
              <View
                className={
                  hintsLeft > 0
                    ? 'flex items-center justify-center rounded-full border border-[#ffd60a]/60 bg-[#ffd60a]/15 px-4 py-2'
                    : 'flex items-center justify-center rounded-full border border-white/10 bg-white/5 px-4 py-2 opacity-40'
                }
                onClick={useHint}
              >
                <Text
                  className={
                    hintsLeft > 0
                      ? 'block text-sm font-extrabold text-[#ffd60a]'
                      : 'block text-sm font-extrabold text-white/50'
                  }
                >
                  提示 ×{hintsLeft} · -5秒
                </Text>
              </View>
            </View>
            </View>
          </View>
        ) : null}

        {phase === 'result' ? (
          <View className="flex min-h-0 flex-1 flex-col justify-center">
            <View className="flex flex-col items-center rounded-3xl border border-[#ffd60a]/40 bg-[#1a1a30] px-6 py-6 shadow-[0_10px_30px_rgba(0,0,0,0.45)]">
              <Text className="block text-sm font-bold text-white/60">99%的人过不了第10关</Text>
              <Text className="mt-4 block text-xs font-bold text-white/50">你的眼力境界</Text>
              <Text className="mt-1 block text-4xl font-extrabold text-[#ffd60a]">{tier.title}</Text>
              <Text className="mt-3 block text-center text-base leading-relaxed text-white/85">
                {tier.comment}
              </Text>
              <View className="mt-6 flex w-full flex-row justify-between">
                <View className="flex flex-col items-center">
                  <Text className="block text-2xl font-extrabold text-white">第{level}关</Text>
                  <Text className="block text-xs text-white/50">到达关卡</Text>
                </View>
                <View className="flex flex-col items-center">
                  <Text className="block text-2xl font-extrabold text-white">{mode.name}</Text>
                  <Text className="block text-xs text-white/50">挑战模式</Text>
                </View>
                <View className="flex flex-col items-center">
                  <Text className="block text-2xl font-extrabold text-white">{mistakes}次</Text>
                  <Text className="block text-xs text-white/50">点错</Text>
                </View>
                <View className="flex flex-col items-center">
                  <Text className="block text-2xl font-extrabold text-white">{3 - hintsLeft}次</Text>
                  <Text className="block text-xs text-white/50">用提示</Text>
                </View>
              </View>
              {level > 10 ? (
                <Text className="mt-5 block rounded-full bg-[#ffd60a] px-4 py-1 text-sm font-extrabold text-[#10101e]">
                  你已经是那 1%
                </Text>
              ) : (
                <Text className="mt-5 block text-sm text-white/60">
                  离第 10 关还差 {Math.max(0, 11 - level)} 关，99% 的人陪你一起倒下
                </Text>
              )}
            </View>

            <Text className="mt-5 block text-center text-sm text-white/60">
              截图发给朋友，比谁能过第 10 关；点右上角星标收藏，点「···」分享给好友
            </Text>

            <View
              className="mt-5 flex h-16 items-center justify-center rounded-full bg-[#ffd60a] px-6 shadow-[0_10px_28px_rgba(255,214,10,0.45)]"
              onClick={start}
            >
              <Text className="block w-full px-2 text-center text-lg font-extrabold text-[#10101e]">再来一局</Text>
            </View>
            <View
              className="mt-3 flex h-14 items-center justify-center rounded-full border border-white/20 bg-white/5 px-6"
              onClick={() => setPhase('intro')}
            >
              <Text className="block w-full px-2 text-center text-base font-bold text-white">换个难度</Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  )
}
