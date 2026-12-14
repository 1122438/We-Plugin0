/**
 * B-12：短时间连续写本场提示不应生成大量快照。
 * 用临时 DSH_HOME，不碰真实状态。
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC = join(HERE, '..', 'src')
const home = mkdtempSync(join(tmpdir(), 'dsh-cosplay-snapshot-'))
process.env.DSH_HOME = home
mkdirSync(join(home, 'cosplay'), { recursive: true })
writeFileSync(join(home, 'cosplay', 'default.json'), JSON.stringify({
  schemaVersion: 1,
  enabled: true,
  thinkingStyle: 'neutral',
  slotSchema: [],
  roles: [],
  sessionStates: {},
  sessionNotes: {},
}))

const services = new Map()
const ctx = {
  effect: (fn) => { fn(); return () => {} },
  inject: (_deps, cb) => cb({
    effect: (fn) => { fn(); return () => {} },
    settings: { configure: () => () => {} },
  }),
  systemPrompt: { section: () => () => {}, context: () => () => {} },
  on: () => () => {},
  tools: { register: () => () => {} },
  typert: { register: () => () => {} },
  settings: { configure: () => () => {}, update: async () => {} },
  reflect: {
    props: {},
    provide(name, value) { services.set(name, value); return async () => services.delete(name) },
  },
  get: (key) => (key === 'profileContext' ? { name: 'default' } : services.get(key)),
  fiber: {},
}

try {
  const mod = await import(`file:///${SRC.replace(/\\/g, '/')}/index.js`)
  mod.apply(ctx, { enabled: true, thinkingStyle: 'neutral', roles: [], sessionStates: {} })
  const svc = services.get('cosplay')
  await svc.setSessionNote('s1', 'a')
  await svc.setSessionNote('s1', 'b')
  await svc.setSessionNote('s1', 'c')
  const history = readdirSync(join(home, 'cosplay', 'history', 'default')).filter((name) => name.endsWith('.json'))
  assert.equal(history.length, 1, `60 秒内应只留 1 份快照，实际 ${history.length}`)
  console.log('✓ B-12 快照节流通过')
} finally {
  rmSync(home, { recursive: true, force: true })
}
