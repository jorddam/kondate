import { describe, expect, it } from 'vitest'
import { applyOps, blank, mergeEntity } from './merge'
import { Clock } from './hlc'
import { dupGroups, dupKey, isHeading, minutes, select, servingText, type Filter } from './queries'
import type { Entity, Op, Recipe } from './types'

const make = (id: string, f: Partial<Recipe>): Recipe => ({ ...(blank('recipe', id) as Recipe), ...f })
const all: Filter = { q: '', tags: [], fav: false, mode: 'all', sort: 'name' }

describe('merge', () => {
  it('gives the same records whatever order changes arrive in', () => {
    const a = new Clock('a', () => 1000), b = new Clock('b', () => 2000)
    const ops: Op[] = [
      { id: a.next(), e: 'recipe', k: 'r-1', f: { name: 'Dal', servings: 2 } },
      { id: b.next(), e: 'recipe', k: 'r-1', f: { servings: 4 } },
      { id: a.next(), e: 'recipe', k: 'r-1', f: { tags: ['Indian'] } },
    ]
    const one = new Map<string, Entity>(), two = new Map<string, Entity>()
    applyOps(one, ops); applyOps(two, [...ops].reverse()); applyOps(two, ops)
    expect(one.get('r-1')).toEqual(two.get('r-1'))
    expect(one.get('r-1')).toMatchObject({ name: 'Dal', servings: 4, tags: ['Indian'] })
  })
  it('keeps a newer local field when an older snapshot is read', () => {
    const local = make('r-1', { name: 'New name', _t: { name: '000000002-0000-a' } })
    const snap = make('r-1', { name: 'Old name', servings: 6, _t: { name: '000000001-0000-import', servings: '000000001-0000-import' } })
    expect(mergeEntity(local, snap)).toMatchObject({ name: 'New name', servings: 6 })
  })
  it('a delete is a change like any other, and can be undone by a later change', () => {
    const c = new Clock('a', () => 5), map = new Map<string, Entity>()
    applyOps(map, [{ id: c.next(), e: 'recipe', k: 'r-9', f: { name: 'Soup' } }, { id: c.next(), e: 'recipe', k: 'r-9', f: { deleted: true } }])
    expect(map.get('r-9')!.deleted).toBe(true)
    applyOps(map, [{ id: c.next(), e: 'recipe', k: 'r-9', f: { deleted: false } }])
    expect(map.get('r-9')).toMatchObject({ deleted: false, name: 'Soup' })
  })
})

describe('library lists', () => {
  const list = [
    make('a', { name: 'Mapo Tofu', tags: ['Asian'], ingredients: ['1 block silken tofu', '2 tbsp doubanjiang'], rating: 4, createdAt: 1 }),
    make('b', { name: 'MAPO TOFU', tags: [], ingredients: ['TVP'], favorite: true, createdAt: 3 }),
    make('c', { name: 'Pâtes aux fanes', tags: ['French', 'Pasta'], ingredients: ['8 ounces dried short pasta'], rating: 5, createdAt: 2 }),
    make('d', { name: 'KAHL-GUKSOO (Knife-Cut Noodles)', tags: ['Asian', 'Korean'], ingredients: ['flour'] }),
    make('e', { name: 'Kahl-Guksoo ( Knife-Cut Noodles)', tags: ['Korean'], ingredients: ['flour'] }),
  ]
  it('searches names, ingredients and tags, ignoring accents and case', () => {
    expect(select(list, [], { ...all, q: 'pates' }).map(r => r.id)).toEqual(['c'])
    expect(select(list, [], { ...all, q: 'silken TOFU' }).map(r => r.id)).toEqual(['a'])
    expect(select(list, [], { ...all, q: 'korean flour' }).map(r => r.id).sort()).toEqual(['d', 'e'])
  })
  it('filters by every chosen tag and by favorites', () => {
    expect(select(list, [], { ...all, tags: ['Asian', 'Korean'] }).map(r => r.id)).toEqual(['d'])
    expect(select(list, [], { ...all, fav: true }).map(r => r.id)).toEqual(['b'])
  })
  it('sorts', () => {
    expect(select(list, [], { ...all, sort: 'rating' })[0].id).toBe('c')
    expect(select(list, [], { ...all, sort: 'new' })[0].id).toBe('b')
  })
  it('finds names that differ only in punctuation or capitals', () => {
    expect(dupKey('KAHL-GUKSOO (Knife-Cut Noodles)')).toBe(dupKey('Kahl-Guksoo ( Knife-Cut Noodles)'))
    expect(dupGroups(list).size).toBe(2)
    expect(select(list, [], { ...all, mode: 'dupes' }).map(r => r.id).sort()).toEqual(['a', 'b', 'd', 'e'])
  })
  it('shows deleted recipes only in Recently deleted', () => {
    expect(select(list, [make('z', { name: 'Gone', deleted: true })], { ...all, mode: 'trash' }).map(r => r.id)).toEqual(['z'])
  })
})

describe('wording', () => {
  it('headings inside an ingredient list', () => {
    expect(isHeading('For the sauce:')).toBe(true)
    expect(isHeading('TO SERVE')).toBe(true)
    expect(isHeading('2 tbsp soy sauce')).toBe(false)
    expect(isHeading('1 can WHOLE tomatoes')).toBe(false)
  })
  it('servings and times', () => {
    expect(servingText(make('a', { servings: 2, servingsEstimated: true }))).toBe('about 2 servings')
    expect(servingText(make('a', { servings: 8, yieldNote: 'tacos' }))).toBe('8 tacos')
    expect(servingText(make('a', { servings: null }))).toBe('')
    expect(minutes(45)).toBe('45 min'); expect(minutes(75)).toBe('1 h 15 min'); expect(minutes(120)).toBe('2 h')
  })
})
