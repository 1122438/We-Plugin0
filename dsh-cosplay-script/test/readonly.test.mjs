/**
 * B-19 文件级验证：schemaVersion 高于当前版本时，插件必须只读，不能写盘。
 *
 * 这个测试用临时 DSH_HOME，不碰真实状态。
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC = join(HERE, '..', 'src')

const home = mkdtempSync(join(tmpdir(), 'dsh-cosplay-readonly-'))
process.env.DSH_HOME = home
mkdirSync(join(home, 'cosplay'), { recursive: true })
writeFileSync(join(home, 'cosplay', 'default.json'), JSON.stringify({
  schemaVersion: 99,
  enabled: true,
  thinkingStyle: 'neutral',
  slotSchema: [],
  roles: [],
  sessionStates: {},
  sessionNotes: {},
  pinned: { text: '保留这个字段' },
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
  assert.ok(svc, 'cosplay Remote 服务应已注册')
  const state = svc.getState()
  assert.equal(state.readOnly, true, '高版本状态应标记 readOnly')
  await assert.rejects(() => svc.setEnabled(false), /只读|更新版本/)
  assert.ok(existsSync(join(home, 'cosplay', 'default.json')))
  console.log('✓ B-19 只读闸通过')
} finally {
  rmSync(home, { recursive: true, force: true })
}
