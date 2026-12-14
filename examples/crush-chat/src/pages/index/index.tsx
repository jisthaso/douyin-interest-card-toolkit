/**
 * 《crush凌晨发来一条消息》定版落地页（与试玩版等同还原）：
 * 精致封面一屏零滚动、中央大按钮；聊天页仿微信深夜界面一屏零滚动；
 * 10 轮选项打乱；聊天热度模糊条（无数字、延迟抖动、与真实好感脱钩）
 * + 涨跌特效 + 状态词；隐藏三维决定 12 结局，只揭晓打出的那个。
 * 静态视觉用 Tailwind className，内联 style 仅运行时动态值。
 */
import { ScrollView, Text, View } from '@tarojs/components'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import {
  feedbackEnding,
  feedbackHeatDown,
  feedbackHeatUp,
  feedbackMsgArrived,
  feedbackSend,
  initFeedback,
  vibrateShort,
} from '@/lib/feedback'
import {
  KIND_EFFECT,
  ROUNDS,
  START,
  resolveEnding,
  statusWord,
  tierOf,
  type ChatOption,
} from './story-data'

type Phase = 'intro' | 'chat' | 'ending'

interface Msg {
  id: number
  from: 'crush' | 'me'
  text: string
  time?: string
  photo?: boolean
}

interface Particle {
  id: number
  dx: number
  size: number
  delay: number
  color: string
  up: boolean
}

let seq = 0
const nextId = () => ++seq
const clamp = (v: number) => Math.max(0, Math.min(100, v))

function Heart({ size, color, beat }: { size: number; color: string; beat?: boolean }) {
  return (
    <View
      className={beat ? 'animate-[crush-heart-beat_0.9s_ease-in-out]' : ''}
      style={{
        width: size,
        height: size,
        backgroundColor: color,
        transform: 'rotate(45deg)',
        borderRadius: 2,
        position: 'relative',
        flexShrink: 0,
      }}
    >
      <View
        style={{
          position: 'absolute',
          left: -size / 2,
          top: 0,
          width: size,
          height: size,
          borderRadius: '50%',
          backgroundColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: 0,
          top: -size / 2,
          width: size,
          height: size,
          borderRadius: '50%',
          backgroundColor: color,
        }}
      />
    </View>
  )
}

function CrushAvatar({ onClick }: { onClick?: () => void }) {
  return (
    <View
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FF6B9D] shadow-[0_2px_10px_rgba(255,107,157,0.5)]"
      onClick={onClick}
    >
      <Heart size={9} color="#FFFFFF" />
    </View>
  )
}

function MyAvatar({ onClick }: { onClick?: () => void }) {
  return (
    <View
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#3B82F6] shadow-[0_2px_10px_rgba(59,130,246,0.45)]"
      onClick={onClick}
    >
      <Text className="text-sm font-bold text-white">我</Text>
    </View>
  )
}

function PhotoBubble({
  big,
  onClick,
}: {
  big?: boolean
  onClick?: () => void
}) {
  return (
    <View
      className={`flex ${big ? 'h-44 w-36' : 'h-32 w-24'} flex-col items-center justify-center gap-2 rounded-2xl bg-[#2A2140] shadow-[0_4px_14px_rgba(0,0,0,0.35)]`}
      onClick={onClick}
    >
      <View className="relative flex h-12 w-12 items-center justify-center rounded-full bg-[#FFD9E4]">
        <View className="absolute -top-1 h-5 w-12 rounded-t-full bg-[#4A2C3A]" />
        <View className="mt-3 flex flex-row gap-2.5">
          <View className="h-1.5 w-1.5 rounded-full bg-[#4A2C3A]" />
          <View className="h-1.5 w-1.5 rounded-full bg-[#4A2C3A]" />
        </View>
        <View className="mt-1.5 h-1 w-4 rounded-full bg-[#FF6B9D]" />
      </View>
      <Text className="text-xs text-white/70">
        {big ? '刚拍的照片 · 点一下收起' : '刚拍的照片 · 点一下放大'}
      </Text>
    </View>
  )
}

export default function IndexPage() {
  const [phase, setPhase] = useState<Phase>('intro')
  const [messages, setMessages] = useState<Msg[]>([])
  const [roundIndex, setRoundIndex] = useState(0)
  const [stats, setStats] = useState({ ...START })
  const [counts, setCounts] = useState({ oily: 0, end: 0 })
  const [typing, setTyping] = useState(false)
  const [showOptions, setShowOptions] = useState(false)
  const [particles, setParticles] = useState<Particle[]>([])
  const [fx, setFx] = useState<'up' | 'down' | 'flat' | null>(null)
  const [seed, setSeed] = useState(1)
  // 交互反馈状态：每个看似可点的元素点击后都有可见变化
  const [pressed, setPressed] = useState(false)
  const [badgeLit, setBadgeLit] = useState(false)
  const [pickedText, setPickedText] = useState<string | null>(null)
  const [likedIds, setLikedIds] = useState<number[]>([])
  const [photoBig, setPhotoBig] = useState(false)
  const [headerNote, setHeaderNote] = useState(false)
  const [heatNote, setHeatNote] = useState(false)
  const [waitNote, setWaitNote] = useState(false)
  const [endingHeart, setEndingHeart] = useState(false)
  const [selectedRow, setSelectedRow] = useState<string | null>(null)
  const [anchorId, setAnchorId] = useState('')
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => {
    initFeedback()
    const list = timers.current
    return () => list.forEach(clearTimeout)
  }, [])

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms))
  }

  const pushMsg = (msg: Omit<Msg, 'id'>) => {
    const id = nextId()
    setMessages((prev) => [...prev, { ...msg, id }])
  }

  // 新消息/打字/选项出现时滚到底部：交替 scrollTop 值强制触发，
  // 避免聊天记录把底部选项面板顶出屏幕（审核被拒根因）
  useEffect(() => {
    if (phase !== 'chat') return
    const t = setTimeout(
      () =>
        setAnchorId(
          `chat-bottom-${messages.length}-${typing ? 1 : 0}-${photoBig ? 1 : 0}-${showOptions ? 1 : 0}`,
        ),
      80,
    )
    return () => clearTimeout(t)
  }, [messages, typing, showOptions, phase, photoBig])

  const toggleLike = (id: number) => {
    setLikedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const options = useMemo(() => {
    const arr = [...ROUNDS[roundIndex].options]
    let s = seed * 31 + roundIndex * 7
    for (let i = arr.length - 1; i > 0; i--) {
      s = (s * 1103515245 + 12345) % 2147483648
      const j = s % (i + 1)
      ;[arr[i], arr[j]] = [arr[j], arr[i]]
    }
    return arr
  }, [roundIndex, seed])

  const crushOpening = (round: number, aff: number) => {
    const data = ROUNDS[round]
    setTyping(true)
    setShowOptions(false)
    later(() => {
      setTyping(false)
      feedbackMsgArrived()
      pushMsg({
        from: 'crush',
        text: data.opening[tierOf(aff)],
        time: data.time,
        photo: data.photo,
      })
      later(() => setShowOptions(true), 350)
    }, 1000)
  }

  const start = () => {
    if (pressed) return
    initFeedback()
    vibrateShort()
    // 先出按下态再进聊天，点击必有可见响应
    setPressed(true)
    later(() => {
      setPressed(false)
      setSeed((v) => v + 1)
      setPhase('chat')
      setMessages([])
      setRoundIndex(0)
      setStats({ ...START })
      setCounts({ oily: 0, end: 0 })
      setParticles([])
      setFx(null)
      setPickedText(null)
      setLikedIds([])
      setPhotoBig(false)
      setHeaderNote(false)
      setHeatNote(false)
      setWaitNote(false)
      setEndingHeart(false)
      setSelectedRow(null)
      later(() => crushOpening(0, START.aff), 400)
    }, 220)
  }

  /** 热度延迟反馈：对方回复完才流动，幅度随机抖动，带涨跌特效 */
  const applyHeat = (kind: ChatOption['kind']) => {
    const base = KIND_EFFECT[kind].heat
    const jitter = 0.55 + Math.random() * 0.9
    const delta = base * jitter
    setStats((prev) => ({ ...prev, heat: clamp(prev.heat + delta) }))
    const dir = delta > 1.2 ? 'up' : delta < -1.2 ? 'down' : 'flat'
    setFx(dir)
    // 热度音效与涨落特效同步，短延迟错开刚到的消息提示音，避免叠音吵
    if (dir === 'up') later(feedbackHeatUp, 650)
    else if (dir === 'down') later(feedbackHeatDown, 650)
    const n = dir === 'flat' ? 3 : Math.min(10, 4 + Math.round(Math.abs(delta)))
    const colors =
      dir === 'up'
        ? ['#FF6B9D', '#FFC24B', '#FF9EBB']
        : dir === 'down'
          ? ['#7C8DB0', '#A8C4E0', '#5A6B8C']
          : ['#FFD9E4']
    setParticles(
      Array.from({ length: n }, () => ({
        id: nextId(),
        dx: Math.round((Math.random() - 0.5) * 44),
        size: 5 + Math.round(Math.random() * 6),
        delay: Math.round(Math.random() * 350),
        color: colors[Math.floor(Math.random() * colors.length)],
        up: dir !== 'down',
      })),
    )
    later(() => {
      setParticles([])
      setFx(null)
    }, 2100)
  }

  const pick = (option: ChatOption) => {
    if (!showOptions || pickedText) return
    // 先高亮选中项再发出，点选必有即时可见反馈
    setPickedText(option.text)
    later(() => sendPick(option), 260)
  }

  const sendPick = (option: ChatOption) => {
    setShowOptions(false)
    setPickedText(null)
    feedbackSend()
    pushMsg({ from: 'me', text: option.text })
    const eff = KIND_EFFECT[option.kind]
    const next = {
      aff: clamp(stats.aff + eff.aff),
      comfort: clamp(stats.comfort + eff.comfort),
      tension: clamp(stats.tension + eff.tension),
      heat: stats.heat,
    }
    setStats(next)
    const nextCounts = {
      oily: counts.oily + (option.kind === 'oily' ? 1 : 0),
      end: counts.end + (option.kind === 'end' ? 1 : 0),
    }
    setCounts(nextCounts)
    later(() => {
      setTyping(true)
      later(() => {
        setTyping(false)
        feedbackMsgArrived()
        pushMsg({ from: 'crush', text: option.reaction })
        applyHeat(option.kind)
        if (roundIndex + 1 < ROUNDS.length) {
          setRoundIndex(roundIndex + 1)
          later(() => crushOpening(roundIndex + 1, next.aff), 900)
        } else {
          const finalEnding = resolveEnding({
            aff: next.aff,
            comfort: next.comfort,
            tension: next.tension,
            oilyCount: nextCounts.oily,
            endCount: nextCounts.end,
          })
          const goodTitles = [
            '他先开口了',
            '明天见',
            '语音晚安',
            '晚安吻表情包',
            '反客为主',
            '暧昧未完',
          ]
          later(() => {
            setPhase('ending')
            feedbackEnding(goodTitles.includes(finalEnding.title))
          }, 1900)
        }
      }, 1100)
    }, 500)
  }

  const ending = resolveEnding({
    aff: stats.aff,
    comfort: stats.comfort,
    tension: stats.tension,
    oilyCount: counts.oily,
    endCount: counts.end,
  })

  if (phase === 'intro') {
    return (
      <View className="relative flex flex-col overflow-hidden bg-[#0B0F1E]" style={{ height: '100vh' }}>
        <View className="absolute -left-16 top-10 h-52 w-52 rounded-full bg-[#FF6B9D] opacity-20" />
        <View className="absolute -right-20 top-64 h-64 w-64 rounded-full bg-[#3B4A8C] opacity-30" />
        <CustomNavSpace />
        <View className="relative flex min-h-0 flex-1 flex-col items-center justify-between gap-3 px-6 pb-6 pt-2">
          <View className="flex flex-col items-center">
            <View
              className={`rounded-full border px-3.5 py-1 ${
                badgeLit
                  ? 'border-[#FF6B9D] bg-[#FF6B9D]/20'
                  : 'border-white/15 bg-white/5'
              }`}
              onClick={() => setBadgeLit((v) => !v)}
            >
              <Text className="text-xs tracking-widest text-white/60">
                {badgeLit ? '凌晨 0:47 · 他还没睡' : '凌晨 0:47 · 手机亮了'}
              </Text>
            </View>
            <Text className="mt-4 text-center text-4xl font-bold leading-snug text-white">
              <Text className="text-[#FF6B9D]">crush</Text> 凌晨{'\n'}
              发来一条消息
            </Text>
          </View>

          <View className="w-full max-w-xs rounded-3xl bg-[#141A2E] px-5 py-6 shadow-[0_14px_36px_rgba(0,0,0,0.5)]">
            <View
              className="flex flex-row items-end gap-2.5 animate-[crush-bubble-breathe_2.6s_ease-in-out_infinite]"
              onClick={start}
            >
              <CrushAvatar />
              <View className="rounded-2xl rounded-bl-md bg-[#232C4A] px-4 py-3 shadow-[0_4px_14px_rgba(0,0,0,0.35)]">
                <Text className="text-lg text-white">睡了吗</Text>
              </View>
              <View className="mb-1.5 h-2.5 w-2.5 rounded-full bg-[#FF6B9D] animate-[crush-dot-pulse_1.4s_ease-in-out_infinite]" />
            </View>
            <Text className="mt-5 text-center text-sm leading-relaxed text-white/60">
              10 句回复，决定今晚的结局。{'\n'}有些话，越甜越危险。
            </Text>
          </View>

          <View className="flex w-full max-w-xs flex-col items-center">
            <View
              className={`flex h-16 w-full shrink-0 items-center justify-center rounded-full shadow-[0_8px_26px_rgba(255,107,157,0.55)] ${pressed ? 'bg-[#C74A76]' : 'bg-[#FF6B9D]'}`}
              onClick={start}
            >
              <Text className="text-lg font-bold text-white">
                {pressed ? '正在打开聊天…' : '回他消息 ›'}
              </Text>
            </View>
            <Text className="mt-4 text-xs text-white/40">
              结局打完才揭晓 · 你能聊出哪一个
            </Text>
          </View>
        </View>
      </View>
    )
  }

  if (phase === 'ending') {
    const rows = [
      {
        label: '真实好感',
        value: Math.round(stats.aff),
        color: '#FF6B9D',
        note: '真实好感：真诚和在意攒出来的，油腻话术刷不上去',
      },
      {
        label: '他有多放松',
        value: Math.round(stats.comfort),
        color: '#FFC24B',
        note: '他有多放松：逼问和试探会让他绷紧，给空间反而更近',
      },
      {
        label: '暧昧张力',
        value: Math.round(stats.tension),
        color: '#8B7CF0',
        note: '暧昧张力：推拉能拉满热度，但光有张力走不到好结局',
      },
    ]
    return (
      <View className="relative flex flex-col overflow-hidden bg-[#0B0F1E]" style={{ height: '100vh' }}>
        <View className="absolute -right-16 top-16 h-52 w-52 rounded-full bg-[#FF6B9D] opacity-20" />
        <CustomNavSpace />
        <View className="relative flex min-h-0 flex-1 flex-col items-center justify-between gap-3 px-6 pb-6 pt-2">
          <Text className="text-sm tracking-widest text-white/50">
            凌晨 2:14 · 本晚结局
          </Text>
          <View className="w-full max-w-xs rounded-3xl bg-[#141A2E] px-6 py-6 shadow-[0_14px_36px_rgba(0,0,0,0.5)]">
            <Text className="text-center text-3xl font-bold text-[#FF6B9D]">
              {ending.title}
            </Text>
            <View
              className="mt-4 flex flex-row items-end gap-2"
              onClick={() => setEndingHeart((v) => !v)}
            >
              <CrushAvatar />
              <View className="max-w-[80%] rounded-2xl rounded-bl-md bg-[#232C4A] px-4 py-2.5">
                <Text className="text-sm text-white">{ending.lastWords}</Text>
              </View>
              {endingHeart ? (
                <Text className="text-base text-[#FF6B9D]">♥</Text>
              ) : null}
            </View>
            <Text className="mt-4 text-center text-sm leading-relaxed text-white/75">
              {ending.verdict}
            </Text>
            <View className="mt-5 flex flex-col gap-2.5">
              {rows.map((row) => (
                <View
                  key={row.label}
                  className={`flex flex-row items-center gap-2 rounded-xl px-2 py-1 ${
                    selectedRow === row.label ? 'bg-white/10' : ''
                  }`}
                  onClick={() =>
                    setSelectedRow((prev) =>
                      prev === row.label ? null : row.label,
                    )
                  }
                >
                  <Text className="w-20 text-xs text-white/55">{row.label}</Text>
                  <View className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                    <View
                      className="h-full rounded-full"
                      style={{ width: `${row.value}%`, backgroundColor: row.color }}
                    />
                  </View>
                  <Text className="w-8 text-right text-xs font-bold text-white">
                    {row.value}
                  </Text>
                </View>
              ))}
            </View>
            <Text className="mt-3 text-center text-xs leading-relaxed text-white/40">
              {selectedRow
                ? rows.find((r) => r.label === selectedRow)?.note
                : '复盘：热度条只是表面，真正决定结局的是这三个数 · 点任意一行看说明'}
            </Text>
          </View>
          <View className="flex w-full max-w-xs flex-col items-center">
            <View
              className={`flex h-16 w-full shrink-0 items-center justify-center rounded-full shadow-[0_8px_26px_rgba(255,107,157,0.55)] ${pressed ? 'bg-[#C74A76]' : 'bg-[#FF6B9D]'}`}
              onClick={start}
            >
              <Text className="text-lg font-bold text-white">
                {pressed ? '正在打开聊天…' : '再聊一晚'}
              </Text>
            </View>
            <Text className="mt-4 text-center text-xs leading-relaxed text-white/45">
              点右上角星标收藏，下次深夜再来拉扯；{'\n'}
              点「···」分享给朋友，看看他能聊出哪个结局
            </Text>
          </View>
        </View>
      </View>
    )
  }

  return (
    <View
      className="flex flex-col overflow-hidden bg-[#0B0F1E]"
      style={{ height: '100vh' }}
    >
      <CustomNavSpace />
      <View className="shrink-0 border-b border-white/10 bg-[#10162A] px-4 pb-3 pt-1">
        <View className="flex flex-row items-center justify-between">
          <View
            className="flex flex-row items-center gap-2"
            onClick={() => setHeaderNote((v) => !v)}
          >
            <CrushAvatar />
            <View className="flex flex-col">
              <Text className="text-base font-bold text-white">crush</Text>
              <Text className="text-xs text-white/45">
                {typing
                  ? '对方正在输入…'
                  : headerNote
                    ? '在线 · 凌晨还没睡，在等你回'
                    : '在线'}
              </Text>
            </View>
          </View>
          <Text className="text-xs text-white/45">
            第 {Math.min(roundIndex + 1, ROUNDS.length)}/{ROUNDS.length} 轮
          </Text>
        </View>
        <View
          className="relative mt-3 flex flex-row items-center gap-2.5"
          onClick={() => setHeatNote((v) => !v)}
        >
          <Heart
            size={8}
            color={fx === 'down' ? '#7C8DB0' : '#FF6B9D'}
            beat={fx === 'up'}
          />
          <Text className="text-xs text-white/55">聊天热度</Text>
          <View
            className={`relative h-2.5 flex-1 rounded-full bg-white/10 ${
              fx === 'down' ? 'animate-[crush-bar-shake_0.45s_ease-in-out]' : ''
            }`}
          >
            <View
              className="h-full rounded-full"
              style={{
                width: `${stats.heat}%`,
                background:
                  'linear-gradient(90deg,#8B7CF0 0%,#FF6B9D 70%,#FFC24B 100%)',
                boxShadow:
                  fx === 'up'
                    ? '0 0 14px rgba(255,107,157,0.95)'
                    : fx === 'down'
                      ? '0 0 4px rgba(124,141,176,0.5)'
                      : '0 0 9px rgba(255,107,157,0.65)',
                transition: 'width 1.9s ease',
                opacity: fx === 'down' ? 0.65 : 1,
              }}
            />
            {particles.map((p) => (
              <View
                key={p.id}
                className={
                  p.up
                    ? 'animate-[crush-particle-rise_1.6s_ease-out_forwards]'
                    : 'animate-[crush-particle-fall_1.6s_ease-out_forwards]'
                }
                style={{
                  position: 'absolute',
                  left: `calc(${stats.heat}% + ${p.dx}px)`,
                  top: p.up ? 0 : -6,
                  width: p.size,
                  height: p.size,
                  backgroundColor: p.color,
                  borderRadius: 2,
                  transform: 'rotate(45deg)',
                  animationDelay: `${p.delay}ms`,
                  opacity: 0,
                }}
              />
            ))}
          </View>
          <Text className="text-xs text-[#FF9EBB]">
            {heatNote
              ? '热度只是表面'
              : statusWord(stats.heat, stats.comfort, roundIndex)}
          </Text>
        </View>
      </View>

      <ScrollView
        scrollY
        scrollWithAnimation
        scrollIntoView={anchorId}
        className="min-h-0 flex-1 px-4"
        style={{ flex: 1, minHeight: 0, height: 0 }}
      >
        <View className="flex flex-col gap-4 py-4">
          {messages.map((msg) =>
            msg.from === 'crush' ? (
              <View key={msg.id} id={`msg-${msg.id}`} className="flex flex-col">
                {msg.time ? (
                  <Text className="mb-2 text-center text-xs text-white/35">
                    {msg.time}
                  </Text>
                ) : null}
                <View className="flex flex-row items-end gap-2">
                  <CrushAvatar onClick={() => toggleLike(msg.id)} />
                  {msg.photo ? (
                    <View className="flex flex-col gap-1.5">
                      <PhotoBubble
                        big={photoBig}
                        onClick={() => setPhotoBig((v) => !v)}
                      />
                      <View
                        className="self-start rounded-2xl rounded-bl-md bg-[#232C4A] px-4 py-2.5"
                        onClick={() => toggleLike(msg.id)}
                      >
                        <Text className="text-base text-white">{msg.text}</Text>
                      </View>
                    </View>
                  ) : (
                    <View
                      className="max-w-[75%] rounded-2xl rounded-bl-md bg-[#232C4A] px-4 py-2.5 shadow-[0_3px_10px_rgba(0,0,0,0.3)]"
                      onClick={() => toggleLike(msg.id)}
                    >
                      <Text className="text-base leading-relaxed text-white">
                        {msg.text}
                      </Text>
                    </View>
                  )}
                  {likedIds.includes(msg.id) ? (
                    <Text className="text-base text-[#FF6B9D]">♥</Text>
                  ) : null}
                </View>
              </View>
            ) : (
              <View
                key={msg.id}
                id={`msg-${msg.id}`}
                className="flex flex-row items-end justify-end gap-2"
              >
                {likedIds.includes(msg.id) ? (
                  <Text className="text-base text-[#FF6B9D]">♥</Text>
                ) : null}
                <View
                  className="max-w-[75%] rounded-2xl rounded-br-md bg-[#FF6B9D] px-4 py-2.5 shadow-[0_3px_10px_rgba(255,107,157,0.35)]"
                  onClick={() => toggleLike(msg.id)}
                >
                  <Text className="text-base leading-relaxed text-white">
                    {msg.text}
                  </Text>
                </View>
                <MyAvatar onClick={() => toggleLike(msg.id)} />
              </View>
            ),
          )}
          {typing ? (
            <View
              className="flex flex-row items-end gap-2"
              onClick={() => setWaitNote((v) => !v)}
            >
              <CrushAvatar />
              <View className="flex flex-row items-center gap-1 rounded-2xl rounded-bl-md bg-[#232C4A] px-4 py-3.5">
                <View className="h-1.5 w-1.5 rounded-full bg-white/60" />
                <View className="h-1.5 w-1.5 rounded-full bg-white/40" />
                <View className="h-1.5 w-1.5 rounded-full bg-white/25" />
              </View>
            </View>
          ) : null}
          <View
            id={`chat-bottom-${messages.length}-${typing ? 1 : 0}-${photoBig ? 1 : 0}-${showOptions ? 1 : 0}`}
            className="h-1 w-full shrink-0"
          />
        </View>
      </ScrollView>

      <View className="shrink-0 border-t border-white/10 bg-[#10162A] px-4 pb-5 pt-2.5">
        {showOptions ? (
          <View className="flex flex-col gap-1.5">
            <Text className="text-xs text-white/40">选一句回复发过去：</Text>
            {options.map((option) => (
              <View
                key={option.text}
                className={`rounded-2xl border px-4 py-2 ${
                  pickedText === option.text
                    ? 'border-[#FF6B9D] bg-[#FF6B9D]'
                    : 'border-white/15 bg-[#1B2340]'
                }`}
                onClick={() => pick(option)}
              >
                <Text className="text-base text-white">
                  {pickedText === option.text
                    ? `${option.text} ✓`
                    : option.text}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <View
            className="flex flex-row items-center justify-center py-4"
            onClick={() => setWaitNote((v) => !v)}
          >
            <Text className="text-sm text-white/35">
              {waitNote
                ? '别急，他在想怎么回你…'
                : typing
                  ? '他正在打字…'
                  : '……'}
            </Text>
          </View>
        )}
      </View>
    </View>
  )
}
