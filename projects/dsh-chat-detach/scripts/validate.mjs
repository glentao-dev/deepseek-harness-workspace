import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

assert(manifest.name === 'dsh-chat-detach', 'unexpected package name')
assert(typeof manifest.version === 'string' && manifest.version.length > 0, 'missing version')
assert(manifest.dsh?.bundle?.patch === './cordis.patch.yml', 'missing dsh.bundle.patch')
assert(manifest.dsh?.client?.platform === 'web', 'missing dsh.client.platform')
assert(fs.existsSync(path.join(root, manifest.dsh.bundle.patch)), 'bundle patch file is missing')

const patch = fs.readFileSync(path.join(root, manifest.dsh.bundle.patch), 'utf8')
assert(patch.includes(`name: '${manifest.name}'`) || patch.includes(`name: "${manifest.name}"`), 'bundle patch does not reference the package name')

const required = [
  'index.js', 'client.js', 'cordis.patch.yml',
  'locale/en.json', 'locale/zh.json', 'locale/zh-CN.json', 'locale/ru.json',
  'icon.svg', 'README.md', 'CHANGELOG.md', 'LICENSE',
]
for (const file of required) assert(fs.existsSync(path.join(root, file)), `missing required file: ${file}`)

for (const locale of ['en', 'zh', 'zh-CN', 'ru']) {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'locale', `${locale}.json`), 'utf8'))
  assert(data.meta?.title && data.meta?.description, `locale ${locale} lacks display metadata`)
}

const clientSource = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
const dictionaryBlock = clientSource.slice(clientSource.indexOf('const EN ='), clientSource.indexOf('const CSS ='))
const { EN, ZH, RU } = new Function(`${dictionaryBlock}; return { EN, ZH, RU }`)()
const englishKeys = Object.keys(EN)
const placeholders = value => [...String(value).matchAll(/\{([a-z]+)\}/g)].map(match => match[1]).sort().join(',')
for (const [locale, dictionary] of [['zh', ZH], ['ru', RU]]) {
  assert(Object.keys(dictionary).length === englishKeys.length, `locale ${locale} key count differs from English`)
  for (const key of englishKeys) {
    assert(key in dictionary, `locale ${locale} is missing UI key: ${key}`)
    assert(placeholders(EN[key]) === placeholders(dictionary[key]), `locale ${locale} placeholder mismatch for UI key: ${key}`)
    assert(String(dictionary[key]).trim().length > 0, `locale ${locale} has an empty UI string: ${key}`)
  }
}
const usedKeys = [...new Set([...clientSource.matchAll(/(?<![A-Za-z0-9_$])t\('([A-Za-z0-9_]+)'/g)].map(match => match[1]))]
for (const key of usedKeys) assert(key in EN, `t('${key}') is missing from the English dictionary`)

for (const file of ['index.js', 'client.js']) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

console.log(`validation ok: ${manifest.name}@${manifest.version} (${required.length} required files, ${englishKeys.length} UI keys in en/zh/ru, 4 locale metadata files, 2 syntax checks)`)
