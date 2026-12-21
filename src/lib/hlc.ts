// Stamps for change records. A stamp sorts as text: by time first, then a counter, then the device.
// Two devices can never produce the same stamp, and a device whose clock is behind still stamps after anything it has seen.
export class Clock {
  private last = 0
  private count = 0
  constructor(readonly device: string, private now: () => number = () => Date.now()) {}
  next(): string {
    const t = this.now()
    if (t > this.last) { this.last = t; this.count = 0 } else this.count++
    return `${this.last.toString(36).padStart(9, '0')}-${this.count.toString(36).padStart(4, '0')}-${this.device}`
  }
  /** Call with every stamp read from elsewhere, so later local stamps sort after it. */
  observe(stamp: string): void {
    const t = parseInt(stamp.slice(0, 9), 36), c = parseInt(stamp.slice(10, 14), 36)
    if (Number.isFinite(t) && (t > this.last || (t === this.last && c > this.count))) { this.last = t; this.count = Number.isFinite(c) ? c : 0 }
  }
}
export const stampTime = (stamp: string) => parseInt(stamp.slice(0, 9), 36)
