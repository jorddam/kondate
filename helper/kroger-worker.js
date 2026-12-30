// Kondate's Kroger helper: a small Cloudflare Worker between the app and Kroger's public API.
// The app is a public web page and cannot hold Kroger's client secret, so this does. It can search products, find stores
// and add to the cart of the one Kroger account that was connected. It cannot see the cart, remove from it, or order.
//
// Set in Cloudflare, never written here:
//   KROGER_CLIENT_ID, KROGER_CLIENT_SECRET   from developer.kroger.com
//   APP_KEY                                  the passphrase Kondate makes in Settings; every request must carry it
//   STORE                                    a KV namespace binding: the Kroger sign-in and the chosen store
const API = 'https://api.kroger.com/v1'
const APP = 'https://jorddam.github.io'
const HOME = APP + '/kondate/#cart'

class Fail extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code } }
const CORS = { 'access-control-allow-origin': APP, 'access-control-allow-headers': 'content-type, x-kondate-key', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400', vary: 'origin' }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } })
const page = (text, status) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })

async function same(a, b) {
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [x, y] = [await h(a), await h(b)]
  let d = 0
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i]
  return d === 0
}

async function token(env, form) {
  const r = await fetch(API + '/connect/oauth2/token', {
    method: 'POST', body: new URLSearchParams(form).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + btoa(env.KROGER_CLIENT_ID + ':' + env.KROGER_CLIENT_SECRET) },
  })
  const b = await r.json().catch(() => ({}))
  return r.ok && b.access_token ? { ok: true, access: b.access_token, refresh: b.refresh_token, until: Date.now() + (b.expires_in ?? 1800) * 1000 - 60000 } : { ok: false, status: r.status, why: b.error_description || b.error || '' }
}

let shop = null   // the token for product and store searches: tied to the developer account, not to a shopper
async function shopToken(env) {
  if (shop && shop.until > Date.now()) return shop.access
  const t = await token(env, { grant_type: 'client_credentials', scope: 'product.compact' })
  if (!t.ok) throw new Fail(502, 'keys', 'Kroger refused the client ID or secret set in Cloudflare' + (t.why ? ` (${t.why})` : ''))
  shop = t
  return t.access
}
async function userToken(env) {
  const saved = await env.STORE.get('user', 'json')
  if (!saved) throw new Fail(409, 'connect', 'No Kroger account is connected')
  if (saved.until > Date.now()) return saved.access
  const t = await token(env, { grant_type: 'refresh_token', refresh_token: saved.refresh })
  if (!t.ok) {
    if (t.status >= 500) throw new Fail(502, 'kroger', 'Kroger is having trouble. Try again in a moment')
    await env.STORE.delete('user')
    throw new Fail(409, 'connect', 'The Kroger sign-in has expired. Connect the account again')
  }
  await env.STORE.put('user', JSON.stringify({ access: t.access, refresh: t.refresh ?? saved.refresh, until: t.until }))
  return t.access
}
async function kroger(path, access, init = {}) {
  const r = await fetch(API + path, { ...init, headers: { accept: 'application/json', authorization: 'Bearer ' + access, ...(init.body ? { 'content-type': 'application/json' } : {}) } })
  if (r.ok) return r.status === 204 ? {} : r.json().catch(() => ({}))
  const b = await r.json().catch(() => ({}))
  const why = b.errors?.reason || b.reason || b.error_description || ''
  throw new Fail(r.status === 429 ? 429 : 502, r.status === 429 ? 'slow' : 'kroger', r.status === 429 ? "Kroger's daily limit is used up, or requests came too fast" : `Kroger answered with an error ${r.status}${why ? ` (${why})` : ''}`)
}

function product(p) {
  const i = p.items?.[0] ?? {}, promo = Number(i.price?.promo) || 0, regular = Number(i.price?.regular) || 0
  return { upc: p.upc || p.productId, name: p.description ?? '', brand: p.brand ?? '', size: i.size ?? '', price: promo || regular || null, regular: regular || null,
    byWeight: i.soldBy === 'WEIGHT', stock: i.inventory?.stockLevel ?? '', pickup: i.fulfillment?.curbside !== false }
}

const routes = {
  'GET /status': async (env) => ({ connected: !!(await env.STORE.get('user')), store: await env.STORE.get('store', 'json') }),
  'POST /login': async (env, url) => {
    const state = crypto.randomUUID()
    await env.STORE.put('state:' + state, '1', { expirationTtl: 600 })
    return { url: API + '/connect/oauth2/authorize?' + new URLSearchParams({ scope: 'cart.basic:write', response_type: 'code', client_id: env.KROGER_CLIENT_ID, redirect_uri: url.origin + '/callback', state }) }
  },
  'POST /logout': async (env) => { await env.STORE.delete('user'); return {} },
  'GET /stores': async (env, url) => {
    const zip = url.searchParams.get('zip') ?? ''
    if (!/^\d{5}$/.test(zip)) throw new Fail(400, 'bad', 'Give a five-digit zip code')
    const b = await kroger('/locations?' + new URLSearchParams({ 'filter.zipCode.near': zip, 'filter.limit': '10', 'filter.radiusInMiles': '15' }), await shopToken(env))
    return { stores: (b.data ?? []).map(s => ({ id: s.locationId, name: s.name, address: [s.address?.addressLine1, s.address?.city].filter(Boolean).join(', ') })) }
  },
  'POST /store': async (env, url, body) => {
    if (!/^[A-Za-z0-9]{8}$/.test(body.id ?? '')) throw new Fail(400, 'bad', 'That is not a store')
    const store = { id: body.id, name: String(body.name ?? '').slice(0, 120), address: String(body.address ?? '').slice(0, 160) }
    await env.STORE.put('store', JSON.stringify(store))
    return { store }
  },
  'GET /search': async (env, url) => {
    const q = (url.searchParams.get('q') ?? '').replace(/[^\p{L}\p{N}\s'&-]/gu, ' ').trim().split(/\s+/).slice(0, 7).join(' '), at = url.searchParams.get('store') ?? ''
    if (q.length < 3) return { products: [] }
    if (!/^[A-Za-z0-9]{8}$/.test(at)) throw new Fail(400, 'bad', 'No store is chosen')
    const b = await kroger('/products?' + new URLSearchParams({ 'filter.term': q, 'filter.locationId': at, 'filter.limit': '20' }), await shopToken(env))
    return { products: (b.data ?? []).map(product).filter(p => p.upc && p.price && p.pickup && p.stock !== 'TEMPORARILY_OUT_OF_STOCK') }
  },
  'POST /cart': async (env, url, body) => {
    const items = Array.isArray(body.items) ? body.items : []
    if (!items.length || items.length > 100 || !items.every(i => /^\d{8,14}$/.test(i?.upc ?? '') && Number.isInteger(i.quantity) && i.quantity > 0 && i.quantity <= 24)) throw new Fail(400, 'bad', 'The items could not be read')
    await kroger('/cart/add', await userToken(env), { method: 'PUT', body: JSON.stringify({ items: items.map(i => ({ upc: i.upc, quantity: i.quantity, modality: 'PICKUP' })) }) })
    return { added: items.length }
  },
}

async function callback(env, url) {
  // Kroger sends the browser here. The state was made by a request that carried the passphrase, and works once.
  const state = url.searchParams.get('state') ?? '', code = url.searchParams.get('code')
  if (!state || !(await env.STORE.get('state:' + state))) return page('This sign-in link is not valid any more. Go back to Kondate and press Connect again.', 400)
  await env.STORE.delete('state:' + state)
  if (!code) return page('Kroger did not give permission. Go back to Kondate and press Connect to try again.', 400)
  const t = await token(env, { grant_type: 'authorization_code', code, redirect_uri: url.origin + '/callback' })
  if (!t.ok || !t.refresh) return page('Kroger did not accept the sign-in' + (t.why ? ` (${t.why})` : '') + '. Go back to Kondate and press Connect to try again.', 502)
  await env.STORE.put('user', JSON.stringify({ access: t.access, refresh: t.refresh, until: t.until }))
  return Response.redirect(HOME, 302)
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    try {
      const missing = ['KROGER_CLIENT_ID', 'KROGER_CLIENT_SECRET', 'APP_KEY', 'STORE'].filter(k => !env[k])
      if (missing.length) throw new Fail(500, 'setup', 'Not set in Cloudflare yet: ' + missing.join(', '))
      if (request.method === 'GET' && url.pathname === '/callback') return await callback(env, url)
      if (request.method === 'GET' && url.pathname === '/') return page('Kondate Kroger helper is running.', 200)
      if (!(await same(request.headers.get('x-kondate-key') ?? '', env.APP_KEY))) throw new Fail(401, 'key', 'The passphrase does not match the one in Cloudflare')
      const run = routes[request.method + ' ' + url.pathname]
      if (!run) throw new Fail(404, 'bad', 'No such request')
      return json(await run(env, url, request.method === 'POST' ? (await request.json().catch(() => null)) ?? {} : {}))
    } catch (e) {
      if (e instanceof Fail) return json({ error: e.message, code: e.code }, e.status)
      return json({ error: 'The helper failed', code: 'helper' }, 500)
    }
  },
}
