import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let worker, kv, env, calls, reply
const kvOf = () => { const m = new Map(); return { m, get: async (k, t) => { const v = m.get(k) ?? null; return v && t === 'json' ? JSON.parse(v) : v }, put: async (k, v) => { m.set(k, v) }, delete: async k => { m.delete(k) } } }
const ask = (method, path, body, key = 'pass') => worker.fetch(new Request('https://h.test' + path, { method, headers: { 'x-kondate-key': key }, ...(body ? { body: JSON.stringify(body) } : {}) }), env)
const ok = (b, status = 200) => new Response(status === 204 ? null : JSON.stringify(b), { status })
beforeEach(async () => {
  vi.resetModules(); worker = (await import('./kroger-worker.js')).default; kv = kvOf(); env = { KROGER_CLIENT_ID: 'id', KROGER_CLIENT_SECRET: 'sec', APP_KEY: 'pass', STORE: kv }; calls = []
  reply = (u) => u.includes('/token') ? ok({ access_token: 'A', refresh_token: 'R2', expires_in: 1800 }) : ok({ data: [] })
  vi.stubGlobal('fetch', async (u, o = {}) => { calls.push({ u: String(u), o }); return reply(String(u), o) })
})
afterEach(() => vi.unstubAllGlobals())

describe('the helper', () => {
  it('turns away a wrong or missing passphrase before touching Kroger', async () => {
    for (const k of ['', 'nope']) expect((await ask('POST', '/cart', { items: [{ upc: '0001111041700', quantity: 1 }] }, k)).status).toBe(401)
    expect(calls).toEqual([])
  })
  it('names what is not set up', async () => { delete env.APP_KEY; const r = await ask('GET', '/status'); expect(r.status).toBe(500); expect((await r.json()).error).toContain('APP_KEY') })
  it('answers the browser check for the app only', async () => { const r = await ask('OPTIONS', '/cart'); expect(r.status).toBe(204); expect(r.headers.get('access-control-allow-origin')).toBe('https://jorddam.github.io') })
  it('signs in once per state and keeps the sign-in', async () => {
    const u = new URL((await (await ask('POST', '/login')).json()).url), state = u.searchParams.get('state')
    expect(u.searchParams.get('redirect_uri')).toBe('https://h.test/callback'); expect(u.searchParams.get('scope')).toBe('cart.basic:write')
    expect((await worker.fetch(new Request('https://h.test/callback?code=c&state=forged'), env)).status).toBe(400); expect(calls).toEqual([])
    const r = await worker.fetch(new Request('https://h.test/callback?code=c&state=' + state), env)
    expect(r.status).toBe(302); expect(r.headers.get('location')).toBe('https://jorddam.github.io/kondate/#cart')
    expect((await worker.fetch(new Request('https://h.test/callback?code=c&state=' + state), env)).status).toBe(400)
    expect((await (await ask('GET', '/status')).json()).connected).toBe(true)
  })
  it('adds to the cart for pickup, renewing an old sign-in first and keeping the new one', async () => {
    kv.m.set('user', JSON.stringify({ access: 'old', refresh: 'R1', until: 0 }))
    reply = u => u.includes('/token') ? ok({ access_token: 'A2', refresh_token: 'R2', expires_in: 1800 }) : ok(null, 204)
    expect(await (await ask('POST', '/cart', { items: [{ upc: '0001111041700', quantity: 2 }] })).json()).toEqual({ added: 1 })
    expect(calls[0].o.body).toContain('refresh_token=R1'); expect(calls[1].o.method).toBe('PUT'); expect(calls[1].o.headers.authorization).toBe('Bearer A2')
    expect(JSON.parse(calls[1].o.body)).toEqual({ items: [{ upc: '0001111041700', quantity: 2, modality: 'PICKUP' }] }); expect(JSON.parse(kv.m.get('user')).refresh).toBe('R2')
  })
  it('asks to connect again when the sign-in has ended, but not when Kroger is down', async () => {
    const one = { items: [{ upc: '0001111041700', quantity: 1 }] }
    expect((await ask('POST', '/cart', one)).status).toBe(409)
    kv.m.set('user', JSON.stringify({ access: 'old', refresh: 'R1', until: 0 }))
    reply = () => ok({}, 503); expect((await ask('POST', '/cart', one)).status).toBe(502); expect(kv.m.has('user')).toBe(true)
    reply = () => ok({ error: 'invalid_grant' }, 400); expect((await (await ask('POST', '/cart', one)).json()).code).toBe('connect'); expect(kv.m.has('user')).toBe(false)
  })
  it('refuses odd carts', async () => { for (const items of [[], [{ upc: 'x', quantity: 1 }], [{ upc: '0001111041700', quantity: 0 }], [{ upc: '0001111041700', quantity: 99 }]]) expect((await ask('POST', '/cart', { items })).status).toBe(400) })
  it('searches one store and leaves out what cannot be bought', async () => {
    const p = (upc, price, extra = {}) => ({ upc, description: upc, items: [{ size: '8 oz', price, ...extra }] })
    reply = u => u.includes('/token') ? ok({ access_token: 'A', expires_in: 1800 }) : ok({ data: [p('1', { regular: 3.49, promo: 2.99 }), p('2', { regular: 2, promo: 0 }), p('3', undefined), { productId: '9' }, p('4', { regular: 1 }, { inventory: { stockLevel: 'TEMPORARILY_OUT_OF_STOCK' } })] })
    const b = await (await ask('GET', '/search?q=' + encodeURIComponent('red (lentils)') + '&store=01400376')).json()
    expect(b.products.map(x => [x.upc, x.price])).toEqual([['1', 2.99], ['2', 2]]); expect(calls[1].u).toContain('filter.term=red+lentils')
    await ask('GET', '/search?q=milk&store=01400376'); expect(calls.filter(c => c.u.includes('/token')).length).toBe(1)
  })
})
