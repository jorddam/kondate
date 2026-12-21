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
const lines = (ids) => { for (const m of ids) { const r = ents.get(m); if (!r) continue; console.log(`\n# ${r.name} — serves ${r.servings ?? '?'}${r.servingsEstimated ? ' (estimate)' : ''}`); for (const l of r.ingredients || []) console.log('  ' + l) } }
if (cmd === 'plans') {
  if (!plans.length) console.log('No plans yet.')
  for (const p of plans) {
    console.log(`${new Date(p.createdAt).toISOString().slice(0, 10)}  ${p.done ? 'done   ' : 'CURRENT'}  ${p.name}`)
    for (const m of p.meals) console.log(`    ${p.cooked?.includes(m) ? '[x]' : '[ ]'} ${name(m)}  (${m})`)
  }
  if (cur) { console.log('\nIngredients for the current plan:'); lines(cur.meals) }
} else {
  // The app gathers lines under a key (plain words: "olive oil"); the keys below are those. Sizes and brands are for Claude to work out.
  const list = ents.get(cur ? 'l-' + cur.id : 'l-open')
  const pantry = [...ents.values()].filter(e => e.type === 'pantry' && !e.deleted).sort((a, b) => a.name.localeCompare(b.name))
  console.log(cur ? `Current plan: ${cur.name}` : 'No current plan.')
  if (cur) { console.log('\nDinners still to cook, with their ingredient lines:'); lines(cur.meals.filter(m => !cur.cooked?.includes(m))) }
  const show = (title, a) => console.log(`\n${title}: ${a?.length ? a.join(', ') : '(none)'}`)
  show('Pantry, in stock (leave off the cart unless listed under "buy anyway")', pantry.filter(p => !p.out).map(p => p.name))
  show('Pantry, run out (buy)', pantry.filter(p => p.out).map(p => p.name))
  show('Marked "have it" for this shop (leave off)', list?.deleted ? [] : list?.have)
  show('In the pantry but buy anyway', list?.deleted ? [] : list?.need)
  show('Added by hand (buy)', list?.deleted ? [] : list?.extra)
  show('Already got (leave off; "x:" marks an item added by hand)', list?.deleted ? [] : list?.got)
}
