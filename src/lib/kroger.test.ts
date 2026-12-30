import { describe, expect, it } from 'vitest'
import { chooseText, cleanUrl, inTurns, readChoices, readTerms, rowsFor, toSend, total, type Product } from './kroger'
import type { ShopItem } from './shopping'

const row = (key: string, line = '', more: Partial<ShopItem> = {}): ShopItem => ({ key, name: key, lines: line ? [{ recipe: 'r', from: 'R', line }] : [], state: 'need', why: '', pantry: null, got: false, low: false, ...more })
const prod = (upc: string, price: number): Product => ({ upc, name: 'P' + upc, brand: '', size: '8 oz', price, regular: price, byWeight: false, stock: '' })

describe('the Kroger cart', () => {
  it('takes only https addresses, and only the site part', () => {
    expect(cleanUrl(' kondate.me.workers.dev/ ')).toBe('https://kondate.me.workers.dev'); expect(cleanUrl('https://a.workers.dev/x?y')).toBe('https://a.workers.dev')
    for (const t of ['', 'http://a.dev', 'nonsense', 'javascript:alert(1)']) expect(cleanUrl(t)).toBe('')
  })
  it('shops for the right rows', () => {
    const items = [row('a'), row('b'), row('c'), row('d'), row('e', '', { got: true }), row('f', '', { state: 'have' })], where = { b: 'kroger', c: 'saraga', d: 'skip' } as const
    expect(rowsFor(items, where, 'kroger').map(i => i.key)).toEqual(['b']); expect(rowsFor(items, where, 'all').map(i => i.key)).toEqual(['a', 'b'])
  })
  it('falls back to the row name for a search', () => {
    const rows = [row('scallion'), row('eggs')]
    expect(readTerms({ items: [{ n: 1, q: 'green onions' }, { n: 7, q: 'made up' }, { n: 2, q: '' }] }, rows)).toEqual(['green onions', 'eggs']); expect(readTerms(null, rows)).toEqual(['scallion', 'eggs'])
  })
  it('accepts only products that were found', () => {
    const rows = [row('a', '1 a'), row('b'), row('c'), row('d')], found = [[prod('1', 2), prod('2', 1.5)], [prod('3', 1)], [], [prod('1', 2)]]
    const l = readChoices({ items: [{ n: 1, c: 2, qty: 3, note: '' }, { n: 2, c: 9, qty: 1, note: '' }, { n: 3, c: 1, qty: 1, note: '' }, { n: 4, c: 1, qty: 900, note: 'big' }] }, rows, found)
    expect(l.map(x => [x.at, x.qty, x.on])).toEqual([[1, 3, true], [-1, 1, false], [-1, 1, false], [0, 24, true]]); expect(total(l)).toBeCloseTo(4.5 + 48)
    expect(readChoices('nope', rows, found).every(x => !x.on)).toBe(true); expect(chooseText(rows, found)).toContain('2) P2 | 8 oz | $1.50')
  })
  it('joins two rows that chose one product, and leaves out unticked ones', () => {
    const l = readChoices({ items: [{ n: 1, c: 1, qty: 1 }, { n: 2, c: 1, qty: 2 }, { n: 3, c: 1, qty: 1 }] }, [row('a'), row('b'), row('c')], [[prod('1', 2)], [prod('1', 2)], [prod('5', 2)]])
    l[2].on = false; expect(toSend(l)).toEqual([{ upc: '1', quantity: 3 }])
  })
  it('keeps order when working a few at a time', async () => { expect(await inTurns([3, 1, 2], 2, async n => { await new Promise(r => setTimeout(r, n * 3)); return n * 2 })).toEqual([6, 2, 4]) })
})
