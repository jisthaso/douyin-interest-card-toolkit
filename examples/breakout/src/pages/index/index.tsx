/**
 * 样式强约束（兴趣卡落地页主应用）：
 * 布局、间距、字号、圆角、阴影、颜色等静态视觉优先 TailwindCSS className；
 * 内联 style 仅用于运行时动态值。落地页 Tailwind bg-gradient-to-* 不生效，用纯色 + box-shadow。
 *
 * 打砖块大作战：Canvas 打砖块，纯本地玩法（状态只存在本页 ref/state，
 * 不请求服务端、不落库、零输入框、零 UGC）。封面/游戏/结算一屏零滚动。
 * 挡板触摸相对拖动（手指任意位置滑动，挡板按相对位移跟随，不被手指遮挡）。
 */
import { Canvas, Text, View } from '@tarojs/components'
import { useDidHide, useDidShow } from '@tarojs/taro'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { useCanvas2D, useFrameScheduler } from '@/lib/canvas-game'
import { getPointerPoint } from '@/lib/pointer'
import { vibrateBossDefeat, vibrateBossHit, vibrateBrick, vibrateDropBall, vibrateExplosion, vibrateLevelClear, vibratePaddleBounce, vibratePowerup } from '@/lib/haptics'

const W = 360
const H = 540
const COLS = 8
const BRICK_W = 40
const BRICK_H = 18
const BRICK_GAP = 4
const BRICK_TOP = 64
const BRICK_LEFT = (W - (COLS * BRICK_W + (COLS - 1) * BRICK_GAP)) / 2
const PADDLE_Y = H - 56
const BALL_R = 6
const ROW_COLORS = ['#ff4d6d', '#ff8c42', '#ffd60a', '#3ddc84', '#22d3ee', '#818cf8', '#e879f9', '#fb7185']

type Phase = 'cover' | 'playing' | 'paused' | 'result'
type BrickType = 'normal' | 'hard' | 'bomb' | 'steel' | 'gift'
type DropKind =
  | 'wide' | 'multi' | 'slow' | 'life' | 'fire' | 'laser' | 'magnet' | 'shield'
  | 'shrink' | 'speed'

interface Brick {
  x: number; y: number; hp: number; type: BrickType; color: string; alive: boolean; phase: number
}
interface Ball { x: number; y: number; vx: number; vy: number; stuck: boolean; trail: { x: number; y: number }[] }
interface Drop { x: number; y: number; kind: DropKind }
interface Laser { x: number; y: number }
interface Bullet { x: number; y: number }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string }
interface Boss {
  x: number; y: number; w: number; h: number; hp: number; maxHp: number
  name: string; dir: number; shootT: number; summonT: number; flash: number
}
interface GameState {
  level: number; score: number; lives: number; combo: number; maxCombo: number
  cleared: number; paddleX: number; paddleW: number
  balls: Ball[]; bricks: Brick[]; drops: Drop[]; lasers: Laser[]; bullets: Bullet[]
  particles: Particle[]; boss: Boss | null; shield: boolean; moving: boolean
  wideUntil: number; shrinkUntil: number; slowUntil: number; speedUntil: number
  fireUntil: number; laserUntil: number; magnetUntil: number; laserT: number
  banner: string; bannerUntil: number; shakeUntil: number; toast: string; toastUntil: number
  won: boolean
}

const DROP_META: Record<DropKind, { label: string; color: string; text: string; bad?: boolean }> = {
  wide: { label: '长', color: '#22d3ee', text: '挡板变长！' },
  multi: { label: '分', color: '#e879f9', text: '弹球分裂！' },
  slow: { label: '缓', color: '#3ddc84', text: '球速变缓' },
  life: { label: '球', color: '#ffd60a', text: '补一颗弹球！' },
  fire: { label: '火', color: '#ff6b35', text: '火球穿透！' },
  laser: { label: '激', color: '#ff4d6d', text: '激光挡板！' },
  magnet: { label: '磁', color: '#818cf8', text: '磁铁吸球，点按发射' },
  shield: { label: '盾', color: '#38bdf8', text: '底部护盾就绪' },
  shrink: { label: '短', color: '#1f2937', text: '挡板变短了…', bad: true },
  speed: { label: '疯', color: '#111827', text: '球速暴走！', bad: true },
}
const DROP_POOL: DropKind[] = [
  'wide', 'multi', 'slow', 'life', 'fire', 'laser', 'magnet', 'shield',
  'wide', 'multi', 'fire', 'laser', 'shrink', 'speed',
]
const BOSS_NAMES = ['砖墙守卫', '钢砖督军', '爆破魔像', '霓虹巨兽', '终极砖皇']
const SPECIAL_NAMES: Record<number, string> = {
  5: '爆炸盛宴', 15: '礼物雨', 25: '钢砖迷宫', 35: '移动砖阵', 45: '决战前夜',
}

function patternMask(level: number): boolean[][] {
  const p = (level - 1) % 16
  const rows = 5 + Math.min(3, Math.floor(level / 12))
  const mask: boolean[][] = []
  for (let r = 0; r < rows; r++) {
    const row: boolean[] = []
    for (let c = 0; c < COLS; c++) {
      let on = true
      if (p === 1) on = c >= r && c < COLS - r
      else if (p === 2) on = (r + c) % 2 === 0
      else if (p === 3) on = c !== 3 && c !== 4 || r === 0
      else if (p === 4) on = Math.abs(c - 3.5) + r <= 5.5
      else if (p === 5) on = r === 0 || c === 0 || c === COLS - 1 || r === rows - 1
      else if (p === 6) on = (c + r * 2) % 3 !== 0
      else if (p === 7) on = c % 2 === 0 || r % 2 === 0
      else if (p === 8) on = !(r > 0 && r < rows - 1 && c > 1 && c < COLS - 2)
      else if (p === 9) on = (r * COLS + c) % 4 !== 3
      else if (p === 10) on = Math.abs(c - 3.5) >= r - 1
      else if (p === 11) on = r < 2 || c < 2 || c > COLS - 3
      else if (p === 12) on = (r + c) % 3 !== 1
      else if (p === 13) on = c !== r && c !== COLS - 1 - r
      else if (p === 14) on = r % 2 === 0 || (c > 0 && c < COLS - 1)
      else if (p === 15) on = (r * 3 + c) % 5 !== 4
      row.push(on)
    }
    mask.push(row)
  }
  return mask
}

function serveBall(g: GameState): Ball {
  return { x: g.paddleX, y: PADDLE_Y - BALL_R - 2, vx: 0, vy: 0, stuck: true, trail: [] }
}

function buildLevel(g: GameState, level: number) {
  g.level = level
  g.bricks = []
  g.drops = []
  g.lasers = []
  g.bullets = []
  g.boss = null
  g.moving = level === 35
  g.combo = 0
  const isBoss = level % 10 === 0
  const special = SPECIAL_NAMES[level]
  if (isBoss) {
    const idx = level / 10 - 1
    const hp = 26 + idx * 18 + (level === 50 ? 2 : 0)
    g.boss = {
      x: W / 2 - 70, y: 78, w: 140, h: 44, hp, maxHp: hp,
      name: BOSS_NAMES[idx] ?? '终极砖皇', dir: 1, shootT: 2.2, summonT: 6, flash: 0,
    }
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < COLS; c++) {
        if ((r + c) % 2 === 1) continue
        g.bricks.push({
          x: BRICK_LEFT + c * (BRICK_W + BRICK_GAP), y: 150 + r * (BRICK_H + BRICK_GAP),
          hp: 1, type: c % 4 === 0 ? 'gift' : 'normal',
          color: ROW_COLORS[r % ROW_COLORS.length], alive: true, phase: Math.random() * 6.28,
        })
      }
    }
    g.banner = `BOSS 战 · ${g.boss.name}`
  } else {
    const mask = patternMask(level)
    const hardChance = Math.min(0.34, 0.06 + level * 0.006)
    mask.forEach((row, r) => {
      row.forEach((on, c) => {
        if (!on) return
        let type: BrickType = 'normal'
        const roll = Math.random()
        if (level === 5) type = roll < 0.55 ? 'bomb' : 'normal'
        else if (level === 15) type = roll < 0.5 ? 'gift' : 'normal'
        else if (level === 25) type = roll < 0.3 ? 'steel' : roll < 0.55 ? 'hard' : 'normal'
        else if (level === 45) type = roll < 0.22 ? 'bomb' : roll < 0.45 ? 'hard' : roll < 0.55 ? 'gift' : 'normal'
        else if (roll < 0.07) type = 'bomb'
        else if (roll < 0.12) type = 'gift'
        else if (level >= 8 && roll < 0.12 + hardChance) type = 'hard'
        else if (level >= 18 && roll < 0.16 + hardChance) type = 'steel'
        g.bricks.push({
          x: BRICK_LEFT + c * (BRICK_W + BRICK_GAP), y: BRICK_TOP + r * (BRICK_H + BRICK_GAP),
          hp: type === 'hard' ? 2 : 1, type,
          color: ROW_COLORS[(r + level) % ROW_COLORS.length], alive: true,
          phase: Math.random() * 6.28,
        })
      })
    })
    g.banner = special ? `特殊关 · ${special}` : `第 ${level} 关`
  }
  g.bannerUntil = performance.now() + 1600
  g.balls = [serveBall(g)]
}

function baseSpeed(level: number) {
  return Math.min(430, 265 + level * 4)
}

function freshGame(): GameState {
  const g: GameState = {
    level: 1, score: 0, lives: 3, combo: 0, maxCombo: 0, cleared: 0,
    paddleX: W / 2, paddleW: 76, balls: [], bricks: [], drops: [], lasers: [],
    bullets: [], particles: [], boss: null, shield: false, moving: false,
    wideUntil: 0, shrinkUntil: 0, slowUntil: 0, speedUntil: 0, fireUntil: 0,
    laserUntil: 0, magnetUntil: 0, laserT: 0, banner: '', bannerUntil: 0,
    shakeUntil: 0, toast: '', toastUntil: 0, won: false,
  }
  buildLevel(g, 1)
  return g
}

function titleFor(g: GameState): { title: string; comment: string } {
  if (g.won) return { title: '砖皇终结者', comment: '终极砖皇都倒在你的挡板下，这手速没谁了。' }
  if (g.cleared >= 39) return { title: '霓虹拆迁队长', comment: '砖墙见你都绕道走，离通关只差临门一脚。' }
  if (g.cleared >= 24) return { title: '爆破艺术家', comment: '连锁爆炸玩得炉火纯青，砖块碎得很有节奏感。' }
  if (g.cleared >= 14) return { title: '挡板舞者', comment: '接球姿势已经很优雅了，再稳一点就能冲 Boss。' }
  if (g.cleared >= 9) return { title: '砖墙新秀', comment: '第一个 Boss 都见过了，手感正在热起来。' }
  if (g.cleared >= 4) return { title: '热身选手', comment: '特殊关都闯过去了，道具记得接、黑胶囊记得躲。' }
  return { title: '挡板学徒', comment: '手指在任意位置滑动就能控板，先练接球不漏。' }
}

function burst(g: GameState, x: number, y: number, color: string, n = 8) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2
    const s = 40 + Math.random() * 130
    g.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, life: 0.45, color })
  }
}

function comboMult(g: GameState) {
  return Math.min(5, 1 + Math.floor(g.combo / 4))
}

function maybeDrop(g: GameState, b: Brick) {
  if (b.type === 'gift' || Math.random() < 0.12) {
    g.drops.push({
      x: b.x + BRICK_W / 2, y: b.y + BRICK_H / 2,
      kind: DROP_POOL[Math.floor(Math.random() * DROP_POOL.length)],
    })
  }
}

function destroyBrick(g: GameState, b: Brick, chain: boolean) {
  if (!b.alive || b.type === 'steel') return
  b.alive = false
  g.combo += 1
  g.maxCombo = Math.max(g.maxCombo, g.combo)
  g.score += 10 * comboMult(g)
  burst(g, b.x + BRICK_W / 2, b.y + BRICK_H / 2, b.type === 'bomb' ? '#ff8c42' : b.color, b.type === 'bomb' ? 18 : 8)
  maybeDrop(g, b)
  if (b.type === 'bomb') {
    // 爆炸双记急震，与连锁爆炸/屏震同帧（节流，连锁只震一轮）
    vibrateExplosion()
  } else {
    // 普通碎砖单记短震，连碎节流合并
    vibrateBrick()
  }
  if (b.type === 'bomb') {
    g.shakeUntil = performance.now() + 220
    const cx = b.x + BRICK_W / 2
    const cy = b.y + BRICK_H / 2
    g.bricks.forEach((o) => {
      if (o.alive && o !== b && o.type !== 'steel'
        && Math.abs(o.x + BRICK_W / 2 - cx) <= BRICK_W + BRICK_GAP + 2
        && Math.abs(o.y + BRICK_H / 2 - cy) <= BRICK_H + BRICK_GAP + 2) {
        if (o.type === 'hard' && o.hp > 1 && !chain) { o.hp -= 1 } else destroyBrick(g, o, true)
      }
    })
  }
}

function hitBrick(g: GameState, b: Brick, fire: boolean) {
  if (b.type === 'steel') {
    if (fire) {
      b.alive = false; g.score += 30
      burst(g, b.x + BRICK_W / 2, b.y + BRICK_H / 2, '#9ca3af', 12)
      vibrateBrick()
    }
    return
  }
  b.hp -= fire ? 2 : 1
  if (b.hp <= 0) destroyBrick(g, b, false)
  else {
    burst(g, b.x + BRICK_W / 2, b.y + BRICK_H / 2, '#ffffff', 4)
    // 硬砖裂纹不震（与碎砖区分手感）
  }
}

function applyDrop(g: GameState, kind: DropKind, now: number) {
  const meta = DROP_META[kind]
  g.toast = meta.text
  g.toastUntil = now + 1300
  // 道具激发：正面双记轻快 / 负面双记拖沓（与 toast 同帧）
  vibratePowerup(!!meta.bad)
  if (kind === 'wide') g.wideUntil = now + 12000
  else if (kind === 'shrink') g.shrinkUntil = now + 6000
  else if (kind === 'slow') g.slowUntil = now + 8000
  else if (kind === 'speed') g.speedUntil = now + 6000
  else if (kind === 'fire') g.fireUntil = now + 8000
  else if (kind === 'laser') g.laserUntil = now + 10000
  else if (kind === 'magnet') g.magnetUntil = now + 12000
  else if (kind === 'shield') g.shield = true
  else if (kind === 'life') g.lives = Math.min(9, g.lives + 1)
  else if (kind === 'multi') {
    const src = g.balls.filter((b) => !b.stuck)
    src.forEach((b) => {
      if (g.balls.length >= 6) return
      const sp = Math.hypot(b.vx, b.vy) || baseSpeed(g.level)
      const ang = Math.atan2(b.vy, b.vx) + 0.55
      g.balls.push({ x: b.x, y: b.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, stuck: false, trail: [] })
    })
    if (src.length === 0) g.toast = '先把弹球打出去再分裂'
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

interface Hud { score: number; level: number; combo: number; mult: number; lives: number; bossHp: number; bossMax: number; bossName: string }

export default function IndexPage() {
  const [phase, setPhase] = useState<Phase>('cover')
  const phaseRef = useRef<Phase>('cover')
  const gameRef = useRef<GameState>(freshGame())
  const [hud, setHud] = useState<Hud>({ score: 0, level: 1, combo: 0, mult: 1, lives: 3, bossHp: 0, bossMax: 0, bossName: '' })
  const hudKeyRef = useRef('')
  const touchRef = useRef<{ lastX: number; startX: number; startY: number; startT: number; moved: number } | null>(null)
  const { ctxRef, canvasRectRef, canvasReady } = useCanvas2D({
    canvasId: 'breakout-canvas', logicalWidth: W, logicalHeight: H,
  })
  const { scheduleNextFrame, cancelScheduledFrame } = useFrameScheduler()
  const lastTRef = useRef(0)

  const setPhaseBoth = useCallback((p: Phase) => {
    phaseRef.current = p
    setPhase(p)
  }, [])

  const syncHud = useCallback((g: GameState) => {
    const next: Hud = {
      score: g.score, level: g.level, combo: g.combo, mult: comboMult(g), lives: g.lives,
      bossHp: g.boss ? Math.max(0, g.boss.hp) : 0, bossMax: g.boss ? g.boss.maxHp : 0,
      bossName: g.boss ? g.boss.name : '',
    }
    const key = JSON.stringify(next)
    if (key !== hudKeyRef.current) {
      hudKeyRef.current = key
      setHud(next)
    }
  }, [])

  const launchStuck = useCallback(() => {
    const g = gameRef.current
    const sp = baseSpeed(g.level)
    g.balls.forEach((b) => {
      if (!b.stuck) return
      b.stuck = false
      const ang = -Math.PI / 2 + (Math.random() * 0.5 - 0.25)
      b.vx = Math.cos(ang) * sp
      b.vy = Math.sin(ang) * sp
    })
  }, [])

  const startGame = useCallback(() => {
    gameRef.current = freshGame()
    hudKeyRef.current = ''
    syncHud(gameRef.current)
    setPhaseBoth('playing')
  }, [setPhaseBoth, syncHud])

  const step = useCallback((dt: number, now: number) => {
    const g = gameRef.current
    // 挡板宽度（道具时效）
    g.paddleW = now < g.shrinkUntil ? 48 : now < g.wideUntil ? 112 : 76
    g.paddleX = Math.max(g.paddleW / 2 + 4, Math.min(W - g.paddleW / 2 - 4, g.paddleX))
    const speedScale = (now < g.slowUntil ? 0.68 : 1) * (now < g.speedUntil ? 1.45 : 1)
    const fire = now < g.fireUntil

    // Boss 巡逻与攻击
    if (g.boss) {
      const boss = g.boss
      boss.x += boss.dir * 46 * dt
      if (boss.x < 12) { boss.x = 12; boss.dir = 1 }
      if (boss.x + boss.w > W - 12) { boss.x = W - 12 - boss.w; boss.dir = -1 }
      boss.flash = Math.max(0, boss.flash - dt * 6)
      boss.shootT -= dt
      if (boss.shootT <= 0) {
        boss.shootT = 2.4
        g.bullets.push({ x: boss.x + boss.w / 2, y: boss.y + boss.h + 4 })
      }
      boss.summonT -= dt
      if (boss.summonT <= 0) {
        boss.summonT = 7
        const alive = g.bricks.filter((b) => b.alive).length
        if (alive < 14) {
          for (let c = 0; c < COLS; c += 2) {
            g.bricks.push({
              x: BRICK_LEFT + c * (BRICK_W + BRICK_GAP), y: 196,
              hp: 1, type: 'normal', color: ROW_COLORS[c % ROW_COLORS.length],
              alive: true, phase: Math.random() * 6.28,
            })
          }
          g.toast = `${boss.name} 召唤了小砖！`
          g.toastUntil = now + 1200
        }
      }
    }

    // 激光
    if (now < g.laserUntil) {
      g.laserT -= dt
      if (g.laserT <= 0) {
        g.laserT = 0.36
        g.lasers.push({ x: g.paddleX - g.paddleW / 2 + 6, y: PADDLE_Y - 4 })
        g.lasers.push({ x: g.paddleX + g.paddleW / 2 - 6, y: PADDLE_Y - 4 })
      }
    }
    g.lasers = g.lasers.filter((l) => {
      l.y -= 520 * dt
      if (l.y < 30) return false
      if (g.boss && l.x > g.boss.x && l.x < g.boss.x + g.boss.w && l.y < g.boss.y + g.boss.h && l.y > g.boss.y) {
        g.boss.hp -= 1
        g.boss.flash = 1
        g.score += 5
        vibrateBossHit() // 激光高频，节流 300ms
        return false
      }
      const hit = g.bricks.find((b) => b.alive && l.x > b.x && l.x < b.x + BRICK_W && l.y > b.y && l.y < b.y + BRICK_H)
      if (hit) { hitBrick(g, hit, false); return false }
      return true
    })

    // 干扰弹
    g.bullets = g.bullets.filter((bl) => {
      bl.y += 185 * dt
      if (bl.y > H - 18) return false
      if (Math.abs(bl.y - PADDLE_Y) < 10 && Math.abs(bl.x - g.paddleX) < g.paddleW / 2) {
        g.shrinkUntil = now + 4000
        g.toast = '被干扰弹击中，挡板变短！'
        g.toastUntil = now + 1300
        g.shakeUntil = now + 180
        vibratePowerup(true)
        return false
      }
      return true
    })

    // 掉落道具
    g.drops = g.drops.filter((d) => {
      d.y += 128 * dt
      if (d.y > H - 14) return false
      if (Math.abs(d.y - PADDLE_Y) < 13 && Math.abs(d.x - g.paddleX) < g.paddleW / 2 + 8) {
        applyDrop(g, d.kind, now)
        return false
      }
      return true
    })

    // 弹球物理（子步防穿砖）
    const sub = 3
    const sdt = dt / sub
    for (let s = 0; s < sub; s++) {
      g.balls.forEach((ball) => {
        if (ball.stuck) {
          ball.x = g.paddleX
          ball.y = PADDLE_Y - BALL_R - 2
          return
        }
        ball.x += ball.vx * speedScale * sdt
        ball.y += ball.vy * speedScale * sdt
        if (ball.x < BALL_R + 3) { ball.x = BALL_R + 3; ball.vx = Math.abs(ball.vx) }
        if (ball.x > W - BALL_R - 3) { ball.x = W - BALL_R - 3; ball.vx = -Math.abs(ball.vx) }
        if (ball.y < BALL_R + 34) { ball.y = BALL_R + 34; ball.vy = Math.abs(ball.vy) }
        // 护盾
        if (g.shield && ball.vy > 0 && ball.y > H - 24) {
          ball.y = H - 24
          ball.vy = -Math.abs(ball.vy)
          g.shield = false
          g.toast = '护盾挡下了一次！'
          g.toastUntil = now + 1200
        }
        // 挡板
        if (ball.vy > 0 && ball.y + BALL_R >= PADDLE_Y && ball.y < PADDLE_Y + 14
          && Math.abs(ball.x - g.paddleX) <= g.paddleW / 2 + BALL_R) {
          if (now < g.magnetUntil) {
            ball.stuck = true
            ball.vx = 0; ball.vy = 0
            g.toast = '吸住了，滑到好位置点按发射'
            g.toastUntil = now + 1100
          } else {
            const off = Math.max(-1, Math.min(1, (ball.x - g.paddleX) / (g.paddleW / 2)))
            const sp = Math.min(470, Math.hypot(ball.vx, ball.vy) * 1.012 + 1)
            const ang = -Math.PI / 2 + off * 1.05
            ball.vx = Math.cos(ang) * sp
            ball.vy = Math.sin(ang) * sp
            ball.y = PADDLE_Y - BALL_R - 1
          }
          g.combo = 0
          vibratePaddleBounce()
        }
        // 干扰弹可被弹球击碎
        g.bullets = g.bullets.filter((bl) => {
          if (Math.hypot(bl.x - ball.x, bl.y - ball.y) < 13) {
            g.score += 20
            burst(g, bl.x, bl.y, '#f87171', 8)
            return false
          }
          return true
        })
        // Boss 碰撞
        if (g.boss) {
          const boss = g.boss
          if (ball.x + BALL_R > boss.x && ball.x - BALL_R < boss.x + boss.w
            && ball.y + BALL_R > boss.y && ball.y - BALL_R < boss.y + boss.h) {
            boss.hp -= fire ? 2 : 1
            boss.flash = 1
            g.score += 15
            burst(g, ball.x, ball.y, '#ffd60a', 7)
            vibrateBossHit() // 与闪白/粒子同帧，节流
            if (!fire) {
              const overlapTop = ball.y + BALL_R - boss.y
              const overlapBottom = boss.y + boss.h - (ball.y - BALL_R)
              if (overlapTop < overlapBottom) { ball.y = boss.y - BALL_R; ball.vy = -Math.abs(ball.vy) }
              else { ball.y = boss.y + boss.h + BALL_R; ball.vy = Math.abs(ball.vy) }
            }
          }
        }
        // 砖块碰撞
        for (const b of g.bricks) {
          if (!b.alive) continue
          const bx = b.x + (g.moving ? Math.sin(now / 620 + b.phase) * 9 : 0)
          if (ball.x + BALL_R > bx && ball.x - BALL_R < bx + BRICK_W
            && ball.y + BALL_R > b.y && ball.y - BALL_R < b.y + BRICK_H) {
            hitBrick(g, b, fire)
            if (!fire) {
              const overlapX = Math.min(ball.x + BALL_R - bx, bx + BRICK_W - (ball.x - BALL_R))
              const overlapY = Math.min(ball.y + BALL_R - b.y, b.y + BRICK_H - (ball.y - BALL_R))
              if (overlapX < overlapY) ball.vx = ball.x < bx + BRICK_W / 2 ? -Math.abs(ball.vx) : Math.abs(ball.vx)
              else ball.vy = ball.y < b.y + BRICK_H / 2 ? -Math.abs(ball.vy) : Math.abs(ball.vy)
            }
            break
          }
        }
      })
    }
    g.balls.forEach((ball) => {
      ball.trail.unshift({ x: ball.x, y: ball.y })
      if (ball.trail.length > 7) ball.trail.pop()
    })
    g.particles = g.particles.filter((p) => {
      p.life -= dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 260 * dt
      return p.life > 0
    })

    // 掉球结算
    const before = g.balls.length
    g.balls = g.balls.filter((b) => b.stuck || b.y < H + 16)
    if (g.balls.length === 0 && before > 0) {
      g.lives -= 1
      g.combo = 0
      vibrateDropBall()
      if (g.lives <= 0) {
        setPhaseBoth('result')
      } else {
        g.toast = `还剩 ${g.lives} 颗弹球，点按发射`
        g.toastUntil = now + 1500
        g.balls = [serveBall(g)]
      }
      syncHud(g)
      return
    }

    // 过关判定
    const bossDead = g.boss !== null && g.boss.hp <= 0
    const bricksLeft = g.bricks.some((b) => b.alive && b.type !== 'steel')
    if ((g.boss && bossDead) || (!g.boss && !bricksLeft)) {
      g.cleared = Math.max(g.cleared, g.level)
      g.score += 200 + g.level * 20
      if (bossDead) {
        // Boss 击败：长震连震，与粒子爆发同帧（不叠过关节奏）
        vibrateBossDefeat()
      } else {
        vibrateLevelClear()
      }
      if (g.level >= 50) {
        g.won = true
        setPhaseBoth('result')
      } else {
        if (bossDead) {
          g.lives = Math.min(9, g.lives + 1)
          burst(g, W / 2, 110, '#ffd60a', 42)
        }
        buildLevel(g, g.level + 1)
      }
    }
    syncHud(g)
  }, [setPhaseBoth, syncHud])

  const draw = useCallback((now: number) => {
    const ctx = ctxRef.current
    if (!ctx) return
    const g = gameRef.current
    ctx.save()
    if (now < g.shakeUntil) {
      ctx.translate((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7)
    }
    // 背景
    ctx.fillStyle = '#0b0f1e'
    ctx.fillRect(-10, -10, W + 20, H + 20)
    ctx.fillStyle = 'rgba(56,189,248,0.07)'
    ctx.beginPath(); ctx.arc(52, 96, 90, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = 'rgba(232,121,249,0.06)'
    ctx.beginPath(); ctx.arc(W - 44, 300, 110, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'
    ctx.lineWidth = 2
    ctx.strokeRect(3, 34, W - 6, H - 40)

    // 砖块
    g.bricks.forEach((b) => {
      if (!b.alive) return
      const bx = b.x + (g.moving ? Math.sin(now / 620 + b.phase) * 9 : 0)
      ctx.fillStyle = b.type === 'steel' ? '#6b7280' : b.type === 'bomb' ? '#ff6b35'
        : b.type === 'gift' ? '#ffd60a' : b.type === 'hard' && b.hp === 1 ? '#94a3b8' : b.color
      roundRect(ctx, bx, b.y, BRICK_W, BRICK_H, 5)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.32)'
      roundRect(ctx, bx + 3, b.y + 2, BRICK_W - 6, 5, 3)
      ctx.fill()
      ctx.fillStyle = 'rgba(0,0,0,0.8)'
      ctx.font = 'bold 12px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      if (b.type === 'bomb') ctx.fillText('爆', bx + BRICK_W / 2, b.y + BRICK_H / 2 + 1)
      else if (b.type === 'gift') ctx.fillText('礼', bx + BRICK_W / 2, b.y + BRICK_H / 2 + 1)
      else if (b.type === 'steel') ctx.fillText('钢', bx + BRICK_W / 2, b.y + BRICK_H / 2 + 1)
      else if (b.type === 'hard') ctx.fillText(b.hp > 1 ? '硬' : '裂', bx + BRICK_W / 2, b.y + BRICK_H / 2 + 1)
    })

    // Boss
    if (g.boss) {
      const boss = g.boss
      ctx.fillStyle = boss.flash > 0.4 ? '#ffffff' : '#7c3aed'
      roundRect(ctx, boss.x, boss.y, boss.w, boss.h, 10)
      ctx.fill()
      ctx.fillStyle = '#4c1d95'
      roundRect(ctx, boss.x + 6, boss.y + 6, boss.w - 12, boss.h - 12, 8)
      ctx.fill()
      // 眼睛
      const eyeY = boss.y + 18
      ;[boss.x + boss.w * 0.34, boss.x + boss.w * 0.66].forEach((ex) => {
        ctx.fillStyle = '#ffd60a'
        ctx.beginPath(); ctx.arc(ex, eyeY, 7, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = '#111827'
        ctx.beginPath(); ctx.arc(ex + boss.dir * 2, eyeY, 3, 0, Math.PI * 2); ctx.fill()
      })
      // 裂纹随血量加重
      const dmg = 1 - boss.hp / boss.maxHp
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'
      ctx.lineWidth = 1.5
      const cracks = Math.floor(dmg * 6)
      for (let i = 0; i < cracks; i++) {
        const sx = boss.x + 14 + i * (boss.w - 28) / 6
        ctx.beginPath()
        ctx.moveTo(sx, boss.y + 4)
        ctx.lineTo(sx + 7, boss.y + boss.h * 0.45)
        ctx.lineTo(sx - 4, boss.y + boss.h - 5)
        ctx.stroke()
      }
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 13px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(boss.name, boss.x + boss.w / 2, boss.y + boss.h - 9)
    }

    // 掉落道具
    g.drops.forEach((d) => {
      const meta = DROP_META[d.kind]
      ctx.fillStyle = meta.color
      roundRect(ctx, d.x - 13, d.y - 10, 26, 20, 10)
      ctx.fill()
      if (meta.bad) {
        ctx.strokeStyle = '#ef4444'
        ctx.lineWidth = 2
        roundRect(ctx, d.x - 13, d.y - 10, 26, 20, 10)
        ctx.stroke()
      }
      ctx.fillStyle = meta.bad || d.kind === 'laser' || d.kind === 'fire' ? '#ffffff' : '#111827'
      ctx.font = 'bold 13px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(meta.label, d.x, d.y + 1)
    })

    // 激光与干扰弹
    ctx.fillStyle = '#ff4d6d'
    g.lasers.forEach((l) => ctx.fillRect(l.x - 2, l.y - 9, 4, 12))
    g.bullets.forEach((bl) => {
      ctx.fillStyle = '#ef4444'
      ctx.beginPath(); ctx.arc(bl.x, bl.y, 6, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.beginPath(); ctx.arc(bl.x, bl.y, 2.4, 0, Math.PI * 2); ctx.fill()
    })

    // 粒子
    g.particles.forEach((p) => {
      ctx.globalAlpha = Math.max(0, p.life * 2)
      ctx.fillStyle = p.color
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4)
    })
    ctx.globalAlpha = 1

    // 护盾
    if (g.shield) {
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 3
      ctx.beginPath(); ctx.moveTo(8, H - 24); ctx.lineTo(W - 8, H - 24); ctx.stroke()
    }

    // 挡板
    const laserOn = now < g.laserUntil
    ctx.fillStyle = now < g.shrinkUntil ? '#f87171' : '#22d3ee'
    roundRect(ctx, g.paddleX - g.paddleW / 2, PADDLE_Y, g.paddleW, 12, 6)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.55)'
    roundRect(ctx, g.paddleX - g.paddleW / 2 + 4, PADDLE_Y + 2, g.paddleW - 8, 4, 2)
    ctx.fill()
    if (laserOn) {
      ctx.fillStyle = '#ff4d6d'
      ctx.fillRect(g.paddleX - g.paddleW / 2 + 3, PADDLE_Y - 7, 6, 8)
      ctx.fillRect(g.paddleX + g.paddleW / 2 - 9, PADDLE_Y - 7, 6, 8)
    }

    // 弹球与拖尾
    const fire = now < g.fireUntil
    g.balls.forEach((ball) => {
      ball.trail.forEach((t, i) => {
        ctx.globalAlpha = 0.28 - i * 0.035
        ctx.fillStyle = fire ? '#ff6b35' : '#7dd3fc'
        ctx.beginPath(); ctx.arc(t.x, t.y, BALL_R - i * 0.6, 0, Math.PI * 2); ctx.fill()
      })
      ctx.globalAlpha = 1
      ctx.fillStyle = fire ? '#ff8c42' : '#ffffff'
      ctx.beginPath(); ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = fire ? '#ffd60a' : '#38bdf8'
      ctx.beginPath(); ctx.arc(ball.x - 1.5, ball.y - 1.5, 2.4, 0, Math.PI * 2); ctx.fill()
    })

    // 待发射提示
    if (phaseRef.current === 'playing' && g.balls.some((b) => b.stuck)) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.font = 'bold 15px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('点按发射 · 滑动控板', W / 2, PADDLE_Y - 34)
    }
    // 关卡横幅
    if (now < g.bannerUntil && phaseRef.current === 'playing') {
      ctx.fillStyle = 'rgba(0,0,0,0.45)'
      roundRect(ctx, W / 2 - 118, 246, 236, 52, 14)
      ctx.fill()
      ctx.fillStyle = '#ffd60a'
      ctx.font = 'bold 24px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(g.banner, W / 2, 273)
    }
    // 道具提示
    if (now < g.toastUntil) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      roundRect(ctx, W / 2 - 104, H - 118, 208, 34, 17)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 14px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(g.toast, W / 2, H - 100)
    }
    ctx.restore()
  }, [ctxRef])

  useEffect(() => {
    if (!canvasReady) return
    let alive = true
    lastTRef.current = performance.now()
    const frame = (t: number) => {
      if (!alive) return
      const dt = Math.min(0.033, Math.max(0.001, (t - lastTRef.current) / 1000))
      lastTRef.current = t
      if (phaseRef.current === 'playing') step(dt, t)
      draw(t)
      scheduleNextFrame(frame)
    }
    scheduleNextFrame(frame)
    return () => {
      alive = false
      cancelScheduledFrame()
    }
  }, [canvasReady, step, draw, scheduleNextFrame, cancelScheduledFrame])


  useDidHide(() => {
    if (phaseRef.current === 'playing') setPhaseBoth('paused')
  })
  useDidShow(() => {
    lastTRef.current = performance.now()
  })

  const scaleX = () => {
    const rect = canvasRectRef.current
    return rect && rect.width > 0 ? W / rect.width : 1
  }
  const onTouchStart = (e: unknown) => {
    const p = getPointerPoint(e)
    if (!p) return
    touchRef.current = { lastX: p.clientX, startX: p.clientX, startY: p.clientY, startT: Date.now(), moved: 0 }
  }
  const onTouchMove = (e: unknown) => {
    const p = getPointerPoint(e)
    const touch = touchRef.current
    if (!p || !touch || phaseRef.current !== 'playing') return
    const dx = (p.clientX - touch.lastX) * scaleX() * 1.25
    touch.moved += Math.abs(p.clientX - touch.lastX)
    touch.lastX = p.clientX
    gameRef.current.paddleX += dx
  }
  const onTouchEnd = () => {
    const touch = touchRef.current
    touchRef.current = null
    if (!touch || phaseRef.current !== 'playing') return
    if (touch.moved < 8 && Date.now() - touch.startT < 350) launchStuck()
  }
  const g = gameRef.current
  const result = titleFor(g)
  const bossPct = hud.bossMax > 0 ? Math.max(0, (hud.bossHp / hud.bossMax) * 100) : 0

  return (
    <View className="flex h-screen flex-col overflow-hidden bg-[#0b0f1e]">
      <CustomNavSpace />
      <View className="flex min-h-0 flex-1 flex-col px-4 pb-4">
        {/* HUD */}
        <View className="flex flex-row items-center justify-between py-1">
          <Text className="block text-sm font-bold text-white">分数 {hud.score}</Text>
          <Text className="block text-sm font-bold text-[#ffd60a]">第{hud.level}关</Text>
          <Text className="block text-sm font-bold text-[#e879f9]">
            {hud.combo > 1 ? `连击 ${hud.combo} · ×${hud.mult}` : '连击 ×1'}
          </Text>
          <Text className="block text-sm font-bold text-[#7dd3fc]">弹球 ×{hud.lives}</Text>
          {phase === 'playing' ? (
            <View
              className="rounded-full border border-white/40 px-4 py-1.5"
              onClick={(e: any) => { e.stopPropagation?.(); setPhaseBoth('paused') }}
            >
              <Text className="block text-sm font-bold text-white">暂停</Text>
            </View>
          ) : null}
        </View>
        {hud.bossMax > 0 && phase !== 'cover' ? (
          <View className="mb-1 flex flex-row items-center gap-2">
            <Text className="block text-sm font-bold text-[#fecaca]">{hud.bossName}</Text>
            <View className="h-3 flex-1 overflow-hidden rounded-full bg-white/10">
              <View className="h-3 rounded-full bg-[#ef4444]" style={{ width: `${bossPct}%` }} />
            </View>
            <Text className="block text-sm font-bold text-white">{hud.bossHp}/{hud.bossMax}</Text>
          </View>
        ) : null}

        {/* 游戏舞台 */}
        <View
          className="relative min-h-0 flex-1 overflow-hidden rounded-2xl"
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onClick={() => { if (phaseRef.current === 'playing') launchStuck() }}
        >
          <Canvas
            id="breakout-canvas"
            type="2d"
            width={String(W)}
            height={String(H)}
            style={{ width: '100%', height: '100%', display: 'block' }}
          />

          {phase === 'cover' ? (
            <View className="absolute inset-0 flex flex-col items-center justify-between bg-[#0b0f1e]/92 px-5 py-5">
              <View className="rounded-full border border-[#22d3ee]/50 bg-[#22d3ee]/10 px-4 py-1.5">
                <Text className="block text-base font-bold text-[#a5e3ff]">特殊关 · BOSS战</Text>
              </View>
              <View className="flex flex-col items-center">
                <Text className="block text-center text-4xl font-extrabold leading-tight text-white">一颗球，一块板</Text>
                <Text className="block text-center text-4xl font-extrabold leading-tight text-[#ffd60a]">你能清几关？</Text>
                <Text className="mt-3 block text-center text-lg font-semibold leading-relaxed text-white/90">
                  爆炸砖连锁引爆，火球激光磁铁齐上阵，还有Boss守关
                </Text>
              </View>
              <View className="w-full rounded-2xl border border-white/10 bg-white/5 p-3">
                <View className="flex flex-row flex-wrap justify-center gap-2">
                  {['爆 爆炸砖', '钢 打不碎', '礼 必掉道具', '火 穿透', '激 激光', '磁 吸球', '盾 护盾', '黑胶囊躲开'].map((t) => (
                    <View key={t} className="rounded-full bg-white/15 px-3 py-1.5">
                      <Text className="block text-sm font-bold text-white">{t}</Text>
                    </View>
                  ))}
                </View>
                <Text className="mt-2.5 block text-center text-sm font-semibold text-white/85">
                  手指在任意位置滑动控板，点按发射弹球
                </Text>
              </View>
              <View
                className="w-full rounded-full bg-[#ffd60a] px-6 py-4 shadow-[0_8px_24px_rgba(255,214,10,0.4)]"
                onClick={(e: any) => { e.stopPropagation?.(); startGame() }}
              >
                <Text className="block text-center text-xl font-extrabold text-[#111827]">开始打砖块</Text>
              </View>
            </View>
          ) : null}

          {phase === 'paused' ? (
            <View className="absolute inset-0 flex flex-col items-center justify-center bg-[#0b0f1e]/88 px-8">
              <Text className="block text-2xl font-extrabold text-white">已暂停</Text>
              <Text className="mt-2 block text-center text-base font-semibold text-white/85">
                第{hud.level}关 · 分数 {hud.score} · 弹球 ×{hud.lives}
              </Text>
              <View
                className="mt-6 w-full rounded-full bg-[#ffd60a] px-6 py-3.5"
                onClick={(e: any) => { e.stopPropagation?.(); setPhaseBoth('playing') }}
              >
                <Text className="block text-center text-lg font-extrabold text-[#111827]">继续打</Text>
              </View>
              <View
                className="mt-3 w-full rounded-full border border-white/30 px-6 py-3.5"
                onClick={(e: any) => { e.stopPropagation?.(); startGame() }}
              >
                <Text className="block text-center text-lg font-bold text-white">重新开始</Text>
              </View>
            </View>
          ) : null}

          {phase === 'result' ? (
            <View className="absolute inset-0 flex flex-col items-center justify-between bg-[#0b0f1e]/94 px-6 py-6">
              <Text className="block text-sm font-bold text-[#7dd3fc]">
                {g.won ? '全部通关' : `打到了第 ${g.level} 关`}
              </Text>
              <View className="flex flex-col items-center">
                <Text className="block text-center text-4xl font-extrabold text-[#ffd60a]">{result.title}</Text>
                <Text className="mt-3 block text-center text-base leading-relaxed text-white/90">{result.comment}</Text>
              </View>
              <View className="flex w-full flex-row justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
                <View className="flex flex-col items-center">
                  <Text className="block text-xl font-extrabold text-white">{g.score}</Text>
                  <Text className="mt-0.5 block text-sm font-semibold text-white/80">总分</Text>
                </View>
                <View className="flex flex-col items-center">
                  <Text className="block text-xl font-extrabold text-white">{g.cleared}</Text>
                  <Text className="mt-0.5 block text-sm font-semibold text-white/80">清关数</Text>
                </View>
                <View className="flex flex-col items-center">
                  <Text className="block text-xl font-extrabold text-white">{g.maxCombo}</Text>
                  <Text className="mt-0.5 block text-sm font-semibold text-white/80">最高连击</Text>
                </View>
              </View>
              <View className="flex w-full flex-col items-center">
                <View
                  className="w-full rounded-full bg-[#ffd60a] px-6 py-4 shadow-[0_8px_24px_rgba(255,214,10,0.4)]"
                  onClick={(e: any) => { e.stopPropagation?.(); startGame() }}
                >
                  <Text className="block text-center text-xl font-extrabold text-[#111827]">再来一局</Text>
                </View>
                <Text className="mt-3 block text-center text-sm font-semibold text-white/80">
                  点右上角星标收藏，或点「···」分享给朋友比清关数
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  )
}
