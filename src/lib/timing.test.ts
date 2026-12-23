import { describe, expect, it } from 'vitest'
import { clock, durationsIn, parseDuration, spoken } from './timing'

describe('parseDuration', () => {
  it('reads a bare number as minutes', () => { expect(parseDuration('10')).toBe(600); expect(parseDuration(' 1.5 ')).toBe(90) })
  it('reads clock forms', () => { expect(parseDuration('1:30')).toBe(90); expect(parseDuration('1:15:00')).toBe(4500); expect(parseDuration('0:45')).toBe(45) })
  it('reads units', () => {
    expect(parseDuration('90s')).toBe(90); expect(parseDuration('2h')).toBe(7200); expect(parseDuration('1h 20m')).toBe(4800)
    expect(parseDuration('45 sec')).toBe(45); expect(parseDuration('1 hour and 5 minutes')).toBe(3900); expect(parseDuration('12 min')).toBe(720)
  })
  it('gives 0 for what it cannot read', () => { for (const t of ['', 'soon', '10 potatoes', '1:2:3:4', '-5']) expect(parseDuration(t)).toBe(0) })
})

describe('clock and spoken', () => {
  it('shows minutes and seconds, then hours', () => { expect(clock(545)).toBe('9:05'); expect(clock(3750)).toBe('1:02:30'); expect(clock(0)).toBe('0:00'); expect(clock(-3)).toBe('0:00') })
  it('rounds a part second up, so a timer never shows 0:00 while it runs', () => { expect(clock(0.2)).toBe('0:01'); expect(clock(59.1)).toBe('1:00') })
  it('words a length', () => { expect(spoken(600)).toBe('10 min'); expect(spoken(5400)).toBe('1 hr 30 min'); expect(spoken(45)).toBe('45 sec') })
})

describe('durationsIn', () => {
  it('finds the times a step names', () => {
    expect(durationsIn('Simmer for 20 minutes, then rest 5 min.')).toEqual([1200, 300])
    expect(durationsIn('Bake for 1 hour.')).toEqual([3600])
    expect(durationsIn('Fry for 30 seconds on each side.')).toEqual([30])
  })
  it('gives both ends of a range', () => { expect(durationsIn('Cook 8 to 10 minutes until soft.')).toEqual([480, 600]); expect(durationsIn('Roast for 25-30 minutes')).toEqual([1500, 1800]) })
  it('reads halves', () => { expect(durationsIn('Leave to rise for 1½ hours')).toEqual([5400]) })
  it('ignores amounts that are not times', () => { expect(durationsIn('Add 2 cups of water and 400g tomatoes, heat the oven to 200°C.')).toEqual([]) })
  it('lists a time once and stops at four', () => { expect(durationsIn('5 minutes, 5 minutes, 6 minutes, 7 minutes, 8 minutes, 9 minutes')).toEqual([300, 360, 420, 480]) })
})
