// Kitchen timers: several at once, each with an optional name. Kept on this device only (localStorage), never synced,
// so a reload or a look at another page does not lose a timer that is running.
// A timer counts to a clock time (`end`), not by ticks, so it stays right while the tab is in the background.
// The ring is scheduled on the audio clock when a timer starts, because a hidden tab's own timers can fire up to a minute late.

import { clock } from './timing'

export interface Timer {
  id: string
  name: string       // '' when it was not named
  secs: number       // what it was set to
  end: number        // clock time it finishes, in ms; 0 while paused
  left: number       // seconds left while paused
}

const KEY = 'kondate.timers'
const load = (): Timer[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter(t => t && typeof t.id === 'string' && typeof t.secs === 'number').map(t => ({ id: t.id, name: String(t.name ?? ''), secs: t.secs, end: Number(t.end) || 0, left: Number(t.left) || 0 })) : []
  } catch { return [] }
}

export const timers = $state({ list: load(), now: Date.now() })
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(timers.list)) } catch { /* kept for this visit only */ } }

export const remaining = (t: Timer): number => (t.end ? Math.max(0, (t.end - timers.now) / 1000) : t.left)
export const isDone = (t: Timer): boolean => t.end > 0 && timers.now >= t.end
export const label = (t: Timer, i: number): string => t.name || `Timer ${i + 1}`

// ---- sound -------------------------------------------------------------------------------------------------------
// One audio context, made on the first press (browsers allow sound only after one). Each running timer has its ring
// booked ahead on it: three short notes, repeated for about half a minute or until the timer is dismissed.
let ctx: AudioContext | null = null
const booked = new Map<string, { stop: () => void }>()
const RINGS = 12, GAP = 2.4

function audio(): AudioContext | null {
  try {
    ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch { return null }
}
function unbook(id: string) { booked.get(id)?.stop(); booked.delete(id) }
function book(t: Timer) {
  unbook(t.id)
  const a = ctx
  if (!a || !t.end) return
  const wait = (t.end - Date.now()) / 1000
  if (wait < -RINGS * GAP) return
  const out = a.createGain(); out.gain.value = 0.5; out.connect(a.destination)
  const nodes: OscillatorNode[] = []
  for (let r = 0; r < RINGS; r++) {
    for (let n = 0; n < 3; n++) {
      const at = a.currentTime + Math.max(0, wait) + r * GAP + n * 0.22
      if (wait + r * GAP + n * 0.22 < 0) continue
      const o = a.createOscillator(), g = a.createGain()
      o.type = 'sine'; o.frequency.value = n === 2 ? 1175 : 880
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.9, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.18)
      o.connect(g); g.connect(out); o.start(at); o.stop(at + 0.2); nodes.push(o)
    }
  }
  booked.set(t.id, { stop: () => { for (const o of nodes) { try { o.stop() } catch { /* already ended */ } } out.disconnect() } })
}
/** After a reload the timers are back but silent until the first press: book their rings then. */
function rearm() { if (!audio()) return; for (const t of timers.list) if (t.end && !booked.has(t.id)) book(t) }
if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'keydown'] as const) addEventListener(ev, rearm, { capture: true, passive: true })
}

// ---- the clock ----------------------------------------------------------------------------------------------------
let tick: ReturnType<typeof setInterval> | undefined
const baseTitle = typeof document !== 'undefined' ? document.title : ''
function run() {
  timers.now = Date.now()
  const active = timers.list.some(t => t.end)
  if (active && !tick) tick = setInterval(run, 250)
  if (!active && tick) { clearInterval(tick); tick = undefined }
  if (typeof document !== 'undefined') {
    const done = timers.list.filter(isDone)
    const next = timers.list.filter(t => t.end && !isDone(t)).sort((a, b) => a.end - b.end)[0]
    document.title = done.length ? `Timer done: ${label(done[0], timers.list.indexOf(done[0]))}` : next ? `${clock(remaining(next))} ${baseTitle}` : baseTitle
  }
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', run)
run()

// ---- actions ------------------------------------------------------------------------------------------------------
export function startTimer(secs: number, name = ''): void {
  if (!(secs > 0)) return
  audio()
  const t: Timer = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name.trim().slice(0, 40), secs, end: Date.now() + secs * 1000, left: 0 }
  timers.list.push(t); book(t); save(); run()
}
export function pauseTimer(id: string): void {
  const t = timers.list.find(x => x.id === id)
  if (!t || !t.end || isDone(t)) return
  t.left = Math.max(1, Math.ceil((t.end - Date.now()) / 1000)); t.end = 0; unbook(id); save(); run()
}
export function resumeTimer(id: string): void {
  const t = timers.list.find(x => x.id === id)
  if (!t || t.end) return
  audio(); t.end = Date.now() + t.left * 1000; t.left = 0; book(t); save(); run()
}
/** A minute more: on a finished timer it starts again from one minute. */
export function addMinute(id: string): void {
  const t = timers.list.find(x => x.id === id)
  if (!t) return
  audio()
  if (!t.end) t.left += 60
  else { t.end = Math.max(t.end, Date.now()) + 60_000; book(t) }
  save(); run()
}
export function removeTimer(id: string): void {
  unbook(id); timers.list = timers.list.filter(x => x.id !== id); save(); run()
}
export function renameTimer(id: string, name: string): void {
  const t = timers.list.find(x => x.id === id)
  if (t) { t.name = name.trim().slice(0, 40); save() }
}
