// Talking to Claude from the app, with Jordan's own API key. The key is kept on this device only (localStorage), never
// synced and never written into the data repository; it is sent to api.anthropic.com and nowhere else.
// Every request asks for its answer as one tool call, so the app gets fields it can check, not prose to pick apart.
// The tool is not forced and no temperature or thinking setting is sent: the newest models refuse those.

const KEY = 'kondate.ai.key', MODEL = 'kondate.ai.model'
export const DEFAULT_MODEL = 'claude-sonnet-5-5'
export const MODELS = [
  { id: 'claude-sonnet-5-5', note: 'Balanced: the usual choice' },
  { id: 'claude-haiku-5-5', note: 'Fastest and cheapest' },
  { id: 'claude-opus-5-5', note: 'Most careful, costs the most' },
]
const get = (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
const put = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k) } catch { /* not remembered */ } }
export const aiKey = () => get(KEY)
export const setAiKey = (k: string) => put(KEY, k.trim())
export const aiModel = () => get(MODEL) || DEFAULT_MODEL
export const setAiModel = (m: string) => put(MODEL, m.trim() === DEFAULT_MODEL ? '' : m.trim())

export interface Pic { data: string; type: 'image/jpeg'; url: string; name: string }
/** A photo made small enough to send: at most 1568 px on its long side, as a JPEG. */
export async function shrink(file: File): Promise<Pic> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close()
  const url = c.toDataURL('image/jpeg', 0.85)
  return { data: url.slice(url.indexOf(',') + 1), type: 'image/jpeg', url, name: file.name }
}

export interface Tool { name: string; description: string; input_schema: Record<string, unknown> }
export interface Answer<T> { value: T; tokens: number }
export class AiError extends Error {}

interface Block { type: string; name?: string; input?: unknown; text?: string }
/** The tool call out of a reply; or, when the model wrote the fields as text instead, the JSON in that text. */
export function readReply<T>(body: { content?: Block[]; stop_reason?: string }, tool: string): T {
  const blocks = body.content ?? []
  const call = blocks.find(b => b.type === 'tool_use' && b.name === tool)
  if (call && call.input && typeof call.input === 'object') return call.input as T
  const text = blocks.filter(b => b.type === 'text').map(b => b.text ?? '').join('\n')
  const a = text.indexOf('{'), z = text.lastIndexOf('}')
  if (a >= 0 && z > a) { try { return JSON.parse(text.slice(a, z + 1)) as T } catch { /* not JSON after all */ } }
  if (body.stop_reason === 'max_tokens') throw new AiError('The answer was cut off before it finished. Try fewer photos, or a shorter request.')
  throw new AiError(text.trim() ? `Claude answered in words instead of filling in the form: "${text.trim().slice(0, 240)}"` : 'Claude sent back an empty answer. Try again.')
}

export async function ask<T>(o: { system: string; text: string; pics?: Pic[]; tool: Tool; signal?: AbortSignal }): Promise<Answer<T>> {
  const key = aiKey()
  if (!key) throw new AiError('No API key is set. Add one in Settings, under Assistant.')
  const content = [...(o.pics ?? []).map(p => ({ type: 'image', source: { type: 'base64', media_type: p.type, data: p.data } })), { type: 'text', text: o.text }]
  let res: Response
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: o.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: aiModel(), max_tokens: 16000, system: o.system, tools: [o.tool], messages: [{ role: 'user', content }] }),
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new AiError('Stopped.')
    throw new AiError('Could not reach Claude. Check the connection and try again.')
  }
  const body = await res.json().catch(() => ({})) as { content?: Block[]; stop_reason?: string; usage?: { input_tokens?: number; output_tokens?: number }; error?: { message?: string } }
  if (!res.ok) {
    const said = body.error?.message ? ` (${body.error.message})` : ''
    if (res.status === 401) throw new AiError('The API key was refused. Check it in Settings, under Assistant.')
    if (res.status === 404) throw new AiError(`The model "${aiModel()}" was not found${said}. Pick another in Settings.`)
    if (res.status === 429) throw new AiError(`Claude is limiting requests on this key right now${said}. Wait a minute and try again.`)
    if (res.status === 413) throw new AiError('That was too much to send at once. Try fewer photos.')
    if (res.status >= 500) throw new AiError('Claude is busy or having trouble. Try again in a moment.')
    throw new AiError(`Claude refused the request${said || ` (error ${res.status})`}.`)
  }
  return { value: readReply<T>(body, o.tool.name), tokens: (body.usage?.input_tokens ?? 0) + (body.usage?.output_tokens ?? 0) }
}
