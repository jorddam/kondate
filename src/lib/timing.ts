// Reading and showing lengths of time, for the kitchen timers and the cooking view. No state here.

/** Seconds from what was typed: "10" is ten minutes, "1:30" a minute and a half, "1:15:00" hours, "90s", "2h", "1h 20m". 0 when it cannot be read. */
export function parseDuration(text: string): number {
  const t = text.trim().toLowerCase()
  if (!t) return 0
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(parseFloat(t) * 60)
  if (/^\d+(:\d{1,2}){1,2}$/.test(t)) {
    const p = t.split(':').map(Number)
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]
  }
  let total = 0, rest = t
  const part = /^\s*(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\b\.?,?(?:\s*and\b)?/
  for (;;) {
    const m = part.exec(rest)
    if (!m) break
    const n = parseFloat(m[1])
    total += m[2][0] === 'h' ? n * 3600 : m[2][0] === 'm' ? n * 60 : n
    rest = rest.slice(m[0].length)
  }
  return rest.trim() ? 0 : Math.round(total)
}

/** 9:05, or 1:02:30 once there is an hour. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`
}

/** "10 min", "1 hr 30 min", "45 sec": the short wording on a button. */
export function spoken(seconds: number): string {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60
  return [h ? `${h} hr` : '', m ? `${m} min` : '', s ? `${s} sec` : ''].filter(Boolean).join(' ')
}

/** The lengths of time a recipe step names, in seconds, in the order written: "8 to 10 minutes" gives both ends. At most four. */
export function durationsIn(step: string): number[] {
  const unit = '(hours?|hrs?|minutes?|mins?|seconds?|secs?)'
  const num = '(\\d+(?:\\.\\d+)?|\\d+\\s*½|½)'
  const re = new RegExp(`${num}(?:\\s*(?:to|or|-|–|—)\\s*${num})?\\s*${unit}\\b`, 'gi')
  const val = (n: string) => (n.includes('½') ? (parseFloat(n) || 0) + 0.5 : parseFloat(n))
  const out: number[] = []
  for (const m of step.matchAll(re)) {
    const k = m[3][0].toLowerCase() === 'h' ? 3600 : m[3][0].toLowerCase() === 'm' ? 60 : 1
    for (const n of [m[1], m[2]]) {
      if (!n) continue
      const s = Math.round(val(n) * k)
      if (s > 0 && s <= 24 * 3600 && !out.includes(s)) out.push(s)
    }
  }
  return out.slice(0, 4)
}
