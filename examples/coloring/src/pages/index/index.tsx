/**
 * 涂色乐园：儿童点选填色。纯本地玩法（状态只存在本页 state，
 * 不请求服务端、不落库、零输入框、零 UGC）。
 * 封面/选图/涂色/完成各一屏零滚动。线稿为 Canvas 区域形状，
 * 选颜色后点区域填色；撤销/重做/重涂/换一张；涂满撒花庆祝。
 * 图库见 @/lib/pictures，按分类筛选，选图页只渲染当前分类缩略图。
 * 音效不用（平台播放延迟固有），只保留宿主 BGM + 震动。
 */
import { Canvas, Text, View } from '@tarojs/components'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { toCanvasPoint, useCanvas2D } from '@/lib/canvas-game'
import { vibrateCelebrate, vibrateFill } from '@/lib/haptics'
import { CATEGORIES, PICTURES, type Picture, type Shape } from '@/lib/pictures'
import { getPointerPoint } from '@/lib/pointer'

const SIZE = 340
const OUTLINE = '#3a2e39'
const PAPER = '#fffdf5'
const PALETTE = ['#ff5252', '#ff9800', '#ffd93d', '#4caf50', '#00bcd4', '#42a5f5', '#ab47bc', '#ff6b9d', '#8d6e63', '#ffffff']
const PREVIEW = ['#ffcdd2', '#ffe0b2', '#fff9c4', '#c8e6c9', '#b2ebf2', '#bbdefb', '#e1bee7', '#f8bbd0']

const SAMPLE_FILLS: Record<string, string> = {
  tail: '#4caf50', leg1: '#4caf50', leg2: '#4caf50', body: '#66bb6a',
  spike1: '#ffd93d', spike2: '#ff9800', spike3: '#ffd93d', head: '#66bb6a',
  snout: '#a5d6a7', belly: '#fff9c4', arm: '#4caf50', cheek: '#ff6b9d',
}

function traceShape(ctx: CanvasRenderingContext2D, s: Shape) {
  ctx.beginPath()
  if (s.kind === 'ellipse') {
    ctx.ellipse(s.cx, s.cy, s.rx, s.ry, 0, 0, Math.PI * 2)
  } else if (s.kind === 'rrect') {
    const { x, y, w, h, r } = s
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + w - r, y)
    ctx.arcTo(x + w, y, x + w, y + r, r)
    ctx.lineTo(x + w, y + h - r)
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
    ctx.lineTo(x + r, y + h)
    ctx.arcTo(x, y + h, x, y + h - r, r)
    ctx.lineTo(x, y + r)
    ctx.arcTo(x, y, x + r, y, r)
    ctx.closePath()
  } else if (s.kind === 'poly') {
    s.pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
    ctx.closePath()
  } else {
    ctx.arc(s.cx, s.cy, s.r2, Math.PI, Math.PI * 2)
    ctx.arc(s.cx, s.cy, s.r1, Math.PI * 2, Math.PI, true)
    ctx.closePath()
  }
}

function hitShape(s: Shape, x: number, y: number): boolean {
  if (s.kind === 'ellipse') {
    const dx = (x - s.cx) / s.rx
    const dy = (y - s.cy) / s.ry
    return dx * dx + dy * dy <= 1
  }
  if (s.kind === 'rrect') return x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h
  if (s.kind === 'band') {
    if (y > s.cy) return false
    const d = Math.hypot(x - s.cx, y - s.cy)
    return d >= s.r1 && d <= s.r2
  }
  let inside = false
  const pts = s.pts
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function drawDeco(ctx: CanvasRenderingContext2D, pic: Picture) {
  ctx.fillStyle = OUTLINE
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  const dot = (x: number, y: number, r: number) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill() }
  const arc = (x: number, y: number, r: number, a1: number, a2: number) => { ctx.beginPath(); ctx.arc(x, y, r, a1, a2); ctx.stroke() }
  const line = (x1: number, y1: number, x2: number, y2: number) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke() }
  if (pic.id === 'dino') {
    dot(250, 120, 6); dot(302, 146, 3.5)
    arc(292, 156, 16, 0.15 * Math.PI, 0.75 * Math.PI)
    arc(178, 238, 34, 0.15 * Math.PI, 0.85 * Math.PI)
    arc(178, 252, 26, 0.15 * Math.PI, 0.85 * Math.PI)
  } else if (pic.id === 'cat') {
    arc(128, 164, 15, Math.PI * 1.08, Math.PI * 1.92)
    arc(212, 164, 15, Math.PI * 1.08, Math.PI * 1.92)
    ctx.fillStyle = '#ff6b9d'
    ctx.beginPath(); ctx.moveTo(158, 198); ctx.lineTo(182, 198); ctx.lineTo(170, 212); ctx.closePath(); ctx.fill()
    ctx.strokeStyle = OUTLINE
    arc(156, 212, 13, 0.1 * Math.PI, 0.9 * Math.PI)
    arc(184, 212, 13, 0.1 * Math.PI, 0.9 * Math.PI)
    line(66, 196, 104, 204); line(68, 220, 104, 216)
    line(274, 196, 236, 204); line(272, 220, 236, 216)
    dot(170, 296, 4)
  } else if (pic.id === 'rocket') {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6
    arc(162, 144, 15, Math.PI * 1.05, Math.PI * 1.55)
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 4
    dot(140, 234, 3.5); dot(170, 234, 3.5); dot(200, 234, 3.5)
  } else if (pic.id === 'house') {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      line(288 + 38 * Math.cos(a), 58 + 38 * Math.sin(a), 288 + 48 * Math.cos(a), 58 + 48 * Math.sin(a))
    }
    dot(280, 54, 3.5); dot(296, 54, 3.5)
    arc(288, 60, 10, 0.15 * Math.PI, 0.85 * Math.PI)
    line(101, 230, 139, 230); line(120, 211, 120, 249)
    line(203, 230, 241, 230); line(222, 211, 222, 249)
    dot(184, 274, 4.5)
  } else if (pic.id === 'fish') {
    dot(246, 162, 7)
    ctx.fillStyle = '#ffffff'; dot(248, 159, 2.5)
    ctx.strokeStyle = OUTLINE
    arc(268, 188, 13, Math.PI * 0.6, Math.PI * 1.35)
    arc(222, 178, 34, Math.PI * 0.62, Math.PI * 1.38)
  } else {
    pic.eyes?.forEach(([x, y]) => {
      dot(x, y, 7)
      ctx.fillStyle = '#ffffff'; dot(x + 2.5, y - 2.5, 2.5)
      ctx.fillStyle = OUTLINE
    })
    if (pic.smile) arc(pic.smile[0], pic.smile[1], pic.smile[2], 0.15 * Math.PI, 0.85 * Math.PI)
  }
}

function drawPicture(ctx: CanvasRenderingContext2D, pic: Picture, fills: Record<string, string> | null) {
  ctx.clearRect(0, 0, SIZE, SIZE)
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, SIZE, SIZE)
  pic.regions.forEach((region, i) => {
    traceShape(ctx, region.shape)
    ctx.fillStyle = fills ? (fills[region.id] ?? '#ffffff') : PREVIEW[i % PREVIEW.length]
    ctx.fill()
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = fills ? 5 : 7
    ctx.lineJoin = 'round'
    ctx.stroke()
  })
  drawDeco(ctx, pic)
}

const THUMB_SIZE = 170

/**
 * 选图缩略图：低分辨率小画布（170，绘制时缩放 0.5），错峰挂载，
 * 只手动初始化一次。避免多画布同时初始化导致审核设备白屏。
 */
function Thumb({ pic, fills, delay, onPick }: { pic: Picture; fills?: Record<string, string>; delay: number; onPick: () => void }) {
  const [mounted, setMounted] = useState(delay === 0)
  useEffect(() => {
    if (delay === 0) return
    const t = setTimeout(() => setMounted(true), delay)
    return () => clearTimeout(t)
  }, [delay])
  const { ctxRef, canvasReady, initCanvas } = useCanvas2D({
    canvasId: `thumb-${pic.id}`, logicalWidth: THUMB_SIZE, logicalHeight: THUMB_SIZE, autoInit: false,
  })
  useEffect(() => { if (mounted) initCanvas() }, [mounted, initCanvas])
  const hasFills = fills && Object.keys(fills).length > 0
  useEffect(() => {
    const ctx = ctxRef.current
    if (!canvasReady || !ctx) return
    ctx.save()
    ctx.scale(THUMB_SIZE / SIZE, THUMB_SIZE / SIZE)
    drawPicture(ctx, pic, hasFills ? fills : null)
    ctx.restore()
  }, [canvasReady, ctxRef, pic, fills, hasFills])
  return (
    <View className="flex flex-col items-center" onClick={onPick}>
      <View
        className="overflow-hidden rounded-[18px] border-[3px] border-[#ffcc80] bg-[#fffdf5] shadow-[0_6px_16px_rgba(230,81,0,0.16)]"
        style={{ width: 'min(27vw, 13vh, 108px)', height: 'min(27vw, 13vh, 108px)' }}
      >
        {mounted ? <Canvas id={`thumb-${pic.id}`} type="2d" className="h-full w-full" /> : null}
      </View>
      <Text className="mt-1 block text-base font-extrabold text-[#6d4c41]">{pic.name}</Text>
    </View>
  )
}

type Phase = 'cover' | 'gallery' | 'play'
interface HistoryEntry { regionId: string; prev: string | undefined; next: string }

export default function Index() {
  const [phase, setPhase] = useState<Phase>('cover')
  const [cat, setCat] = useState(CATEGORIES[0])
  const [picIdx, setPicIdx] = useState(0)
  const [color, setColor] = useState(PALETTE[7])
  const [fills, setFills] = useState<Record<string, Record<string, string>>>({})
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([])
  const [done, setDone] = useState(false)
  const [pressed, setPressed] = useState('')
  const lastTouchAtRef = useRef(0)

  const pic = PICTURES[picIdx]
  const picFills = useMemo(() => fills[pic.id] ?? {}, [fills, pic.id])
  const filledCount = pic.regions.filter((r) => picFills[r.id]).length
  const catPics = useMemo(() => PICTURES.filter((p) => p.cat === cat), [cat])

  const { ctxRef, canvasRectRef, canvasReady, initCanvas } = useCanvas2D({
    canvasId: 'coloring-canvas', logicalWidth: SIZE, logicalHeight: SIZE, autoInit: false,
  })

  // 主画布在选图页不挂载，回到封面/涂色时重新初始化
  useEffect(() => { if (phase !== 'gallery') initCanvas() }, [phase, initCanvas])

  const draw = useCallback(() => {
    const ctx = ctxRef.current
    if (!ctx || phase === 'gallery') return
    const shownPic = phase === 'cover' ? PICTURES[0] : pic
    const shownFills = phase === 'cover' ? SAMPLE_FILLS : picFills
    drawPicture(ctx, shownPic, shownFills)
    const dots: [number, number, string][] = [
      [30, 36, '#ffd93d'], [312, 30, '#ff6b9d'], [36, 306, '#42a5f5'],
      [310, 312, '#4caf50'], [170, 24, '#ab47bc'],
    ]
    dots.forEach(([x, y, col]) => {
      ctx.fillStyle = col
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill()
    })
  }, [ctxRef, phase, pic, picFills])

  useEffect(() => { if (canvasReady) draw() }, [canvasReady, draw])

  const flash = (key: string) => { setPressed(key); setTimeout(() => setPressed(''), 160) }

  const applyFill = (x: number, y: number) => {
    if (phase !== 'play' || done) return
    for (let i = pic.regions.length - 1; i >= 0; i--) {
      const region = pic.regions[i]
      if (!hitShape(region.shape, x, y)) continue
      const prev = picFills[region.id]
      if (prev === color) return
      const nextFills = { ...picFills, [region.id]: color }
      setFills((all) => ({ ...all, [pic.id]: nextFills }))
      setHistory((h) => [...h.slice(-60), { regionId: region.id, prev, next: color }])
      setRedoStack([])
      vibrateFill()
      if (pic.regions.every((r) => nextFills[r.id])) {
        setTimeout(() => { setDone(true); vibrateCelebrate() }, 260)
      }
      return
    }
  }

  const onCanvasTouch = (e: unknown) => {
    lastTouchAtRef.current = Date.now()
    const point = getPointerPoint(e)
    if (!point) return
    const pt = toCanvasPoint(point, canvasRectRef.current, SIZE, SIZE)
    applyFill(pt.x, pt.y)
  }

  const onCanvasClick = (e: any) => {
    if (Date.now() - lastTouchAtRef.current < 450) return
    const point = getPointerPoint(e) ?? (e?.detail ? { clientX: e.detail.x, clientY: e.detail.y } : null)
    if (!point) return
    const pt = toCanvasPoint(point, canvasRectRef.current, SIZE, SIZE)
    applyFill(pt.x, pt.y)
  }

  const setRegion = (regionId: string, value: string | undefined) => {
    setFills((all) => {
      const cur = { ...(all[pic.id] ?? {}) }
      if (value) cur[regionId] = value
      else delete cur[regionId]
      return { ...all, [pic.id]: cur }
    })
  }

  const undo = () => {
    flash('undo')
    const last = history[history.length - 1]
    if (!last) return
    setHistory((h) => h.slice(0, -1))
    setRedoStack((r) => [...r, last])
    setRegion(last.regionId, last.prev)
    setDone(false)
  }

  const redo = () => {
    flash('redo')
    const last = redoStack[redoStack.length - 1]
    if (!last) return
    setRedoStack((r) => r.slice(0, -1))
    setHistory((h) => [...h, last])
    setRegion(last.regionId, last.next)
    vibrateFill()
  }

  const clear = () => {
    flash('clear')
    setFills((all) => ({ ...all, [pic.id]: {} }))
    setHistory([]); setRedoStack([]); setDone(false); vibrateFill()
  }

  const pickPic = (target: Picture) => {
    setPicIdx(PICTURES.indexOf(target))
    setHistory([]); setRedoStack([]); setDone(false)
    setPhase('play')
    vibrateFill()
  }

  const nextPic = () => {
    flash('next')
    setPicIdx((i) => (i + 1) % PICTURES.length)
    setHistory([]); setRedoStack([]); setDone(false); vibrateFill()
  }

  const confetti = useMemo(
    () => Array.from({ length: 36 }).map((_, i) => ({
      left: `${(i * 37) % 96}%`, top: `${(i * 23) % 70}%`,
      color: PALETTE[i % 8], delay: `${(i % 9) * 0.12}s`, size: 8 + (i % 4) * 3,
    })), [],
  )

  return (
    <View className="flex h-screen flex-col overflow-hidden bg-[#fff3e0]">
      <CustomNavSpace />
      <View className="flex min-h-0 flex-1 flex-col px-5 pb-4">
        <View className="flex shrink-0 flex-row items-center justify-between">
          <Text className="block text-3xl font-extrabold text-[#e65100]">涂色乐园</Text>
          {phase === 'play' ? (
            <View className="flex flex-row gap-2">
              <View
                className="rounded-full bg-[#42a5f5] px-4 py-2 shadow-[0_6px_16px_rgba(66,165,245,0.45)]"
                style={{ opacity: pressed === 'gallery' ? 0.65 : 1 }}
                onClick={() => { flash('gallery'); setDone(false); setPhase('gallery'); vibrateFill() }}
              >
                <Text className="block text-base font-extrabold text-white">选图</Text>
              </View>
              <View
                className="rounded-full bg-[#ff6b9d] px-4 py-2 shadow-[0_6px_16px_rgba(255,107,157,0.45)]"
                style={{ opacity: pressed === 'next' ? 0.65 : 1 }}
                onClick={nextPic}
              >
                <Text className="block text-base font-extrabold text-white">换一张</Text>
              </View>
            </View>
          ) : phase === 'gallery' ? (
            <View className="rounded-full bg-[#ffd93d] px-4 py-2">
              <Text className="block text-base font-extrabold text-[#5d4037]">点一张开始涂</Text>
            </View>
          ) : (
            <View className="rounded-full bg-[#ffd93d] px-4 py-2">
              <Text className="block text-base font-extrabold text-[#5d4037]">点一点就涂好</Text>
            </View>
          )}
        </View>

        {phase === 'gallery' ? (
          <View className="flex min-h-0 flex-1 flex-col">
            <View className="mt-3 flex shrink-0 flex-row flex-wrap justify-center gap-2">
              {CATEGORIES.map((name) => (
                <View
                  key={name}
                  className="flex h-11 items-center justify-center rounded-full px-5"
                  style={{
                    backgroundColor: cat === name ? '#ff6b9d' : '#ffffff',
                    boxShadow: cat === name ? '0 8px 20px rgba(255,107,157,0.45)' : '0 4px 12px rgba(0,0,0,0.1)',
                  }}
                  onClick={() => { setCat(name); vibrateFill() }}
                >
                  <Text
                    className="block text-lg font-extrabold"
                    style={{ color: cat === name ? '#ffffff' : '#6d4c41' }}
                  >
                    {name}
                  </Text>
                </View>
              ))}
            </View>
            <View className="mt-3 flex min-h-0 flex-1 flex-row flex-wrap content-start justify-center gap-x-3 gap-y-3">
              {catPics.map((target, i) => (
                <Thumb key={target.id} pic={target} fills={fills[target.id]} delay={i * 70} onPick={() => pickPic(target)} />
              ))}
            </View>
          </View>
        ) : (
          <>
            <Text className="mt-1 block shrink-0 text-center text-lg font-bold text-[#6d4c41]">
              {phase === 'cover' ? '选个颜色，点一点，给小伙伴穿新衣！' : done ? '涂好啦，真好看！' : `给${pic.name}涂颜色吧`}
            </Text>

            <View className="relative mt-2 flex min-h-0 flex-1 items-center justify-center">
              <View
                className="overflow-hidden rounded-[28px] border-4 border-[#ffcc80] bg-[#fffdf5] shadow-[0_14px_34px_rgba(230,81,0,0.22)]"
                style={{ width: 'min(88vw, 47vh, 340px)', height: 'min(88vw, 47vh, 340px)' }}
                onTouchStart={onCanvasTouch}
                onClick={onCanvasClick}
              >
                <Canvas id="coloring-canvas" type="2d" className="h-full w-full" />
              </View>

              {done ? (
                <View className="absolute inset-0 flex flex-col items-center justify-center">
                  {confetti.map((dot, i) => (
                    <View
                      key={i}
                      className="absolute animate-bounce rounded-full"
                      style={{ left: dot.left, top: dot.top, width: dot.size, height: dot.size, backgroundColor: dot.color, animationDelay: dot.delay }}
                    />
                  ))}
                  <View className="rounded-[28px] bg-white/95 px-8 py-5 shadow-[0_16px_40px_rgba(0,0,0,0.2)]">
                    <Text className="block text-center text-4xl font-extrabold text-[#e65100]">太棒啦！</Text>
                    <Text className="mt-1 block text-center text-base font-bold text-[#6d4c41]">{pic.name}涂好啦</Text>
                    <View className="mt-4 flex flex-row gap-3">
                      <View className="rounded-full bg-[#42a5f5] px-5 py-3" onClick={() => { flash('keep'); setDone(false) }}>
                        <Text className="block text-lg font-extrabold text-white">继续涂</Text>
                      </View>
                      <View className="rounded-full bg-[#ff6b9d] px-5 py-3" onClick={nextPic}>
                        <Text className="block text-lg font-extrabold text-white">下一张</Text>
                      </View>
                    </View>
                  </View>
                </View>
              ) : null}
            </View>

            {phase === 'cover' ? (
              <View className="shrink-0 pb-2 pt-3">
                <View
                  className="flex h-16 w-full items-center justify-center rounded-full bg-[#ff6b9d] shadow-[0_12px_28px_rgba(255,107,157,0.5)]"
                  style={{ opacity: pressed === 'start' ? 0.7 : 1 }}
                  onClick={() => { flash('start'); setPhase('gallery'); vibrateFill() }}
                >
                  <Text className="block text-2xl font-extrabold text-white">开始涂色</Text>
                </View>
                <Text className="mt-2 block text-center text-sm font-bold text-[#8d6e63]">
                  恐龙、小猫、火箭……好多小伙伴等你来涂
                </Text>
              </View>
            ) : (
              <View className="shrink-0 pt-2">
                <View className="flex flex-row flex-wrap justify-center gap-2">
                  {PALETTE.map((col) => (
                    <View
                      key={col}
                      className="flex items-center justify-center rounded-full"
                      style={{
                        width: 52, height: 52, backgroundColor: col,
                        borderWidth: color === col ? 5 : 2, borderStyle: 'solid',
                        borderColor: color === col ? '#3a2e39' : 'rgba(58,46,57,0.25)',
                        transform: color === col ? 'scale(1.12)' : 'scale(1)',
                      }}
                      onClick={() => { setColor(col); vibrateFill() }}
                    >
                      {color === col ? (
                        <Text className="block text-xl font-extrabold" style={{ color: col === '#ffffff' || col === '#ffd93d' ? '#3a2e39' : '#ffffff' }}>✓</Text>
                      ) : null}
                    </View>
                  ))}
                </View>
                <View className="mt-3 flex flex-row items-center gap-2">
                  <View
                    className="flex h-12 flex-1 items-center justify-center rounded-full bg-white shadow-[0_6px_16px_rgba(0,0,0,0.12)]"
                    style={{ opacity: pressed === 'undo' || history.length === 0 ? 0.55 : 1 }}
                    onClick={undo}
                  >
                    <Text className="block text-lg font-extrabold text-[#6d4c41]">撤销</Text>
                  </View>
                  <View
                    className="flex h-12 flex-1 items-center justify-center rounded-full bg-white shadow-[0_6px_16px_rgba(0,0,0,0.12)]"
                    style={{ opacity: pressed === 'redo' || redoStack.length === 0 ? 0.55 : 1 }}
                    onClick={redo}
                  >
                    <Text className="block text-lg font-extrabold text-[#6d4c41]">重做</Text>
                  </View>
                  <Text className="block text-sm font-bold text-[#8d6e63]">{filledCount > 0 ? '涂得真认真' : '先选颜色哦'}</Text>
                  <View
                    className="flex h-12 flex-1 items-center justify-center rounded-full bg-white shadow-[0_6px_16px_rgba(0,0,0,0.12)]"
                    style={{ opacity: pressed === 'clear' ? 0.6 : 1 }}
                    onClick={clear}
                  >
                    <Text className="block text-lg font-extrabold text-[#6d4c41]">重涂</Text>
                  </View>
                </View>
              </View>
            )}
          </>
        )}
      </View>
    </View>
  )
}
