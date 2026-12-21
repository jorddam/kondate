// Claude's reader for the data repository. Usage: node tools/claude.mjs plans <path to a clone of kondate-data>
// Applies snapshot.json and then every change file, newest stamp winning per field, exactly as the app does.
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const [cmd, dir] = process.argv.slice(2)
if (cmd !== 'plans' || !dir) { console.error('usage: node tools/claude.mjs plans <kondate-data folder>'); process.exit(1) }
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
if (!plans.length) console.log('No plans yet.')
for (const p of plans) {
  console.log(`${new Date(p.createdAt).toISOString().slice(0, 10)}  ${p.done ? 'done   ' : 'CURRENT'}  ${p.name}`)
  for (const m of p.meals) console.log(`    ${p.cooked?.includes(m) ? '[x]' : '[ ]'} ${name(m)}  (${m})`)
}
const cur = plans.find(p => !p.done)
if (cur) {
  console.log('\nIngredients for the current plan:')
  for (const m of cur.meals) { const r = ents.get(m); if (!r) continue; console.log(`\n# ${r.name} — serves ${r.servings ?? '?'}${r.servingsEstimated ? ' (estimate)' : ''}`); for (const l of r.ingredients || []) console.log('  ' + l) }
}
