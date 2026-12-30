// Claude's reader for the data repository. Usage: node tools/claude.mjs plans|shop <path to a clone of kondate-data>
//   plans  every plan, and the current plan's ingredient lines
//   shop   what to buy for the current plan: the lines of the dinners not yet cooked, the pantry, and Jordan's decisions on the list
// Applies snapshot.json and then every change file, newest stamp winning per field, exactly as the app does.
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const [cmd, dir] = process.argv.slice(2)
if (!['plans', 'shop'].includes(cmd) || !dir) { console.error('usage: node tools/claude.mjs plans|shop <kondate-data folder>'); process.exit(1) }
const ents = new Map()
const put = (id, type, field, value, stamp) => {
  const e = ents.get(id) ?? { id, type, _t: {} }
  if (!e._t[field] || e._t[field] < stamp) { e[field] = value; e._t[field] = stamp }
  ents.set(id, e)
}
for (const e of JSON.parse(readFileSync(join(dir, 'snapshot.json'), 'utf8')).entities)
  for (const [f, stamp] of Object.entries(e._t)) put(e.id, e.type, f, e[f], stamp)
const opsDir = join(dir, 'ops')
if (existsSync(opsDir)) for (const dev of readdirSync(opsDir)) for (const file of readdirSync(join(opsDir, dev)).sort())
  for (const op of JSON.parse(readFileSync(join(opsDir, dev, file), 'utf8')).ops) for (const [f, v] of Object.entries(op.f)) put(op.k, op.e, f, v, op.id)

const name = id => ents.get(id)?.name ?? `(missing ${id})`
const plans = [...ents.values()].filter(e => e.type === 'plan' && !e.deleted).sort((a, b) => b.createdAt - a.createdAt)
const cur = plans.find(p => !p.done)
const pantryAll = [...ents.values()].filter(e => e.type === 'pantry' && !e.deleted).sort((a, b) => a.name.localeCompare(b.name))

// Recipes the dinners call for (`uses` on a recipe): made as well, unless Jordan said otherwise in the plan (`subs`), said so in
// an earlier plan, or the line only offers the recipe as an alternative. Same rules as src/lib/subs.ts, except the pantry check,
// which here is a plain name match (the app reads names more loosely).
const live = id => { const r = ents.get(id); return r && r.type === 'recipe' && !r.deleted ? r : undefined }
function expand(mealIds, plan) {
  const subs = new Map(), cook = [], skip = new Map(), seen = new Set()
  const older = plans.filter(p => p.id !== plan?.id)
  const before = key => { for (const p of older) if (p.subs && key in p.subs) return p.subs[key] }
  const stocked = n => pantryAll.some(p => !p.out && p.name.toLowerCase() === n.toLowerCase())
  const visit = (r, depth) => {
    if (seen.has(r.id)) return
    seen.add(r.id); cook.push(r)
    for (const u of r.uses ?? []) {
      if (!r.ingredients.includes(u.line)) continue
      const options = u.ids.map(live).filter(x => x && x.id !== r.id); if (!options.length) continue
      const key = options[0].id; let s = subs.get(key)
      if (!s) {
        const said = plan?.subs?.[key], was = before(key); let on = true, pick = key, why = ''
        if (said !== undefined) { on = said !== ''; pick = said || key; why = 'his choice this week' }
        else if (was !== undefined) { on = was !== ''; pick = was || key; why = 'his choice in an earlier week' }
        else if (stocked(options[0].name)) { on = false; why = 'in the pantry' }
        else if (u.opt) { on = false; why = 'the line offers something to buy first' }
        s = { key, recipe: live(pick) ?? options[0], on, why, calls: [], batches: 0 }; subs.set(key, s)
      }
      s.calls.push(`${r.name}: ${u.line}`); if (u.n) s.batches += u.n
      if (s.on) { if (!skip.has(r.id)) skip.set(r.id, new Map()); skip.get(r.id).set(u.line, s.recipe.name); if (depth < 4) visit(s.recipe, depth + 1) }
    }
  }
  for (const id of mealIds) { const r = live(id); if (r) visit(r, 0) }
  return { subs: [...subs.values()], cook, skip }
}
const lines = (ids, plan) => {
  const ex = expand(ids, plan), meals = new Set(ids)
  const show = r => { console.log(`\n# ${r.name} — ${meals.has(r.id) ? `serves ${r.servings ?? '?'}${r.servingsEstimated ? ' (estimate)' : ''}` : 'made for the dinners above'}`)
    for (const l of r.ingredients ?? []) console.log(ex.skip.get(r.id)?.has(l) ? `  ~ ${l}   [not bought: making ${ex.skip.get(r.id).get(l)}]` : `  - ${l}`) }
  for (const r of ex.cook.filter(r => meals.has(r.id))) show(r)
  const made = ex.subs.filter(s => s.on), not = ex.subs.filter(s => !s.on)
  if (made.length) { console.log('\nAlso making (recipes the dinners call for; not among the three dinners):')
    for (const s of made) console.log(`  * ${s.recipe.name}${s.batches && s.recipe.id === s.key ? ` — about ${s.batches} batch(es)` : ''}${s.why ? ` (${s.why})` : ''}\n      for ${s.calls.join(' | ')}`)
    for (const r of ex.cook.filter(r => !meals.has(r.id))) show(r) }
  if (not.length) { console.log('\nCalled for but NOT being made (buy what the line asks for):'); for (const s of not) console.log(`  * ${s.recipe.name} (${s.why})\n      for ${s.calls.join(' | ')}`) }
}
if (cmd === 'plans') {
  if (!plans.length) console.log('No plans yet.')
  for (const p of plans) {
    console.log(`${new Date(p.createdAt).toISOString().slice(0, 10)}  ${p.done ? 'done   ' : 'CURRENT'}  ${p.name}`)
    for (const m of p.meals) console.log(`    ${p.cooked?.includes(m) ? '[x]' : '[ ]'} ${name(m)}  (${m})`)
  }
  if (cur) { console.log('\nIngredients for the current plan:'); lines(cur.meals, cur) }
} else {
  // The app gathers lines under a key (plain words: "olive oil"); the keys below are those. Sizes and brands are for Claude to work out.
  const list = ents.get(cur ? 'l-' + cur.id : 'l-open')
  const pantry = pantryAll
  console.log(cur ? `Current plan: ${cur.name}` : 'No current plan.')
  if (cur) { console.log('\nDinners still to cook, with their ingredient lines:'); lines(cur.meals.filter(m => !cur.cooked?.includes(m)), cur) }
  // Where each thing is bought (keys as on the list). Anything not named here is bought at Walmart.
  const where = ents.get('shop-stores')?.where ?? {}
  const by = s => Object.entries(where).filter(([, v]) => v === s).map(([k]) => k)
  console.log('\nStores: Walmart unless listed. Kroger: ' + (by('kroger').join(', ') || '(none)') + '. Saraga (in person, never in a cart): ' + (by('saraga').join(', ') || '(none)') + '. Not buying: ' + (by('skip').join(', ') || '(none)') + '.')
  console.log(`
Jordan's cart rules (21 Dec 2026):
  1. Walmart is always the first cart. Kroger only for things he has marked Kroger, or when he asks.
  2. Cheapest product that fits the line. Brand does not matter, store brand or not.
  3. Size: the one that fits what the week's recipes need. Take a bigger size only when it is much better value:
     at least 1.75 times the quantity per dollar of the fitting size.
  4. Not found: offer a popular substitute that does the same job in the dish (30 Dec 2026), and say so beside the item
     ("substitute: red wine vinegar for sherry vinegar"). Never a silent swap. No good substitute: leave it out and list it.
  5. Show the proposed cart (item, size, quantity, price) in chat before adding anything. Leave what is already in the cart alone.
  6. Stop at the cart. He picks pickup or delivery and checks out.
  7. Go slowly. One page load per item, at least 60 seconds apart at Kroger (30 was refused again after 16 loads) and 15 at Walmart, and no
     separate pricing pass before the adding pass: price and add from the same search page.
     Check the cart after every 8 items. If a page says it cannot show items, stop at once, say
     what is in the cart and what is not, and wait at least an hour before trying again.
     (21 Dec 2026: about 70 Kroger searches in a few minutes got the tab refused half way through.)`)
  const show = (title, a) => console.log(`\n${title}: ${a?.length ? a.join(', ') : '(none)'}`)
  show('Pantry, in stock (leave off the cart unless listed under "buy anyway")', pantry.filter(p => !p.out).map(p => p.name))
  show('Pantry, running low (still in stock: buy only if also under "buy anyway")', pantry.filter(p => p.low && !p.out).map(p => p.name))
  show('Pantry, run out (buy)', pantry.filter(p => p.out).map(p => p.name))
  show('Marked "have it" for this shop (leave off)', list?.deleted ? [] : list?.have)
  show('In the pantry but buy anyway', list?.deleted ? [] : list?.need)
  show('Added by hand (buy)', list?.deleted ? [] : list?.extra)
  show('Already got (leave off; "x:" marks an item added by hand)', list?.deleted ? [] : list?.got)
}
