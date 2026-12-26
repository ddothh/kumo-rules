import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RULE_ID = /^[a-z0-9][a-z0-9-]{1,62}$/
const CATEGORIES = new Set(['movie', 'tv', 'anime', 'mixed'])
const ENGINES = new Set(['maccms', 'html', 'json'])
const errors = []

function need(value, message) {
  if (typeof value !== 'string' || !value.trim()) errors.push(message)
}
function object(value, message) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) errors.push(message)
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}
function http(value, message) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) errors.push(message)
}
function request(value, where) {
  const r = object(value, `${where}: 缺少 request`)
  http(r.url, `${where}.url 必须是 http(s) 地址`)
  if (r.method !== undefined && r.method !== 'GET' && r.method !== 'POST') errors.push(`${where}.method 只能是 GET 或 POST`)
  if (r.query !== undefined) {
    object(r.query, `${where}.query 必须是对象`)
    for (const [key, raw] of Object.entries(r.query ?? {})) {
      if (typeof raw !== 'string') errors.push(`${where}.query.${key} 必须是字符串`)
    }
  }
  if (r.headers !== undefined) object(r.headers, `${where}.headers 必须是对象`)
}

try {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'kumo-rules.json'), 'utf8'))
  if (manifest.format !== 'kumo-rule-index@1') errors.push('kumo-rules.json: format 需要 kumo-rule-index@1')
  for (const key of ['name', 'version', 'updatedAt']) need(manifest[key], `kumo-rules.json: 缺少 ${key}`)
  if (!Array.isArray(manifest.rules)) errors.push('kumo-rules.json: rules 必须是数组')
  const seen = new Set()
  for (const [index, entry] of (manifest.rules ?? []).entries()) {
    const where = `kumo-rules.json rules[${index}]`
    object(entry, `${where} 无效`)
    if (!RULE_ID.test(entry.id ?? '') || seen.has(entry.id)) errors.push(`${where}: id 无效或重复`)
    seen.add(entry.id)
    for (const key of ['name', 'version', 'description', 'homepage', 'file']) need(entry[key], `${where}: 缺少 ${key}`)
    if (!CATEGORIES.has(entry.category)) errors.push(`${where}: category 无效`)
    if (!/^rules\/[a-z0-9][a-z0-9._-]*\.json$/i.test(entry.file ?? '') || entry.file.includes('..')) errors.push(`${where}: file 路径无效`)
    http(entry.homepage, `${where}: homepage 无效`)
  }
  let total = 0
  const engines = {}
  const browser = []
  for (const entry of manifest.rules ?? []) {
    const file = path.resolve(root, entry.file ?? '')
    if (!file.startsWith(path.resolve(root, 'rules') + path.sep) || !fs.existsSync(file)) {
      errors.push(`${entry.id}: 规则文件不存在 ${entry.file}`)
      continue
    }
    total += 1
    let rule
    try { rule = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) {
      errors.push(`${entry.id}: JSON 解析失败 ${error.message}`)
      continue
    }
    const at = `rules/${entry.id}.json`
    if (rule.format !== 'kumo-rule@1') errors.push(`${at}: format 需要 kumo-rule@1`)
    if (rule.id !== entry.id) errors.push(`${at}: id 与清单不一致`)
    for (const key of ['id', 'name', 'version', 'category', 'description', 'homepage', 'engine']) need(rule[key], `${at}: 缺少 ${key}`)
    if (!RULE_ID.test(rule.id ?? '')) errors.push(`${at}: id 无效`)
    if (!CATEGORIES.has(rule.category)) errors.push(`${at}: category 无效`)
    if (!ENGINES.has(rule.engine)) errors.push(`${at}: engine 无效`)
    if (entry.category !== rule.category) errors.push(`${at}: category 与清单不一致`)
    if (entry.access === 'browser' && rule.access !== 'browser') errors.push(`${at}: access 与清单不一致`)
    if (rule.access === 'browser') browser.push(rule.id)
    engines[rule.engine] = (engines[rule.engine] ?? 0) + 1
    http(rule.homepage, `${at}: homepage 无效`)
    if (rule.playback?.mode !== undefined && !['extract', 'direct', 'browser'].includes(rule.playback.mode)) errors.push(`${at}: playback.mode 无效`)
    if (rule.engine === 'maccms') {
      http(rule.api, `${at}: api 无效`)
      continue
    }
    const search = object(rule.search, `${at}: 缺少 search`)
    const detail = object(rule.detail, `${at}: 缺少 detail`)
    request(search.request, `${at}.search.request`)
    if (rule.engine === 'html') {
      if (detail.request !== undefined) request(detail.request, `${at}.detail.request`)
      for (const key of ['list']) need(search[key], `${at}: search.${key} 缺失`)
      const item = object(search.item, `${at}: 缺少 search.item`)
      for (const key of ['title', 'url']) need(item[key], `${at}: search.item.${key} 缺失`)
      const groups = object(detail.groups, `${at}: 缺少 detail.groups`)
      need(groups.list, `${at}: detail.groups.list 缺失`)
      if (groups.jsonEpisodes !== undefined) {
        const embedded = object(groups.jsonEpisodes, `${at}: detail.groups.jsonEpisodes 无效`)
        for (const key of ['attribute', 'title', 'url']) need(embedded[key], `${at}: detail.groups.jsonEpisodes.${key} 缺失`)
      } else {
        for (const key of ['episodes', 'title', 'url']) need(groups[key], `${at}: detail.groups.${key} 缺失`)
      }
    } else {
      request(detail.request, `${at}.detail.request`)
      need(search.list, `${at}: search.list 缺失`)
      const item = object(search.item, `${at}: 缺少 search.item`)
      for (const key of ['title', 'id']) need(item[key], `${at}: search.item.${key} 缺失`)
      const groups = detail.groups
      if (groups !== undefined) {
        object(groups, `${at}: detail.groups 无效`)
        if (detail.format === 'html') {
          need(groups.list, `${at}: detail.groups.list 缺失`)
          if (groups.jsonEpisodes !== undefined) {
            const embedded = object(groups.jsonEpisodes, `${at}: detail.groups.jsonEpisodes 无效`)
            for (const key of ['attribute', 'title', 'url']) need(embedded[key], `${at}: detail.groups.jsonEpisodes.${key} 缺失`)
          } else {
            for (const key of ['episodes', 'title', 'url']) need(groups[key], `${at}: detail.groups.${key} 缺失`)
          }
        } else if (groups.mode === 'delimited') {
          for (const key of ['names', 'entries']) need(groups[key], `${at}: detail.groups.${key} 缺失`)
        } else if (groups.mode === 'collection') {
          for (const key of ['list', 'title', 'url']) need(groups[key], `${at}: detail.groups.${key} 缺失`)
        } else errors.push(`${at}: detail.groups.mode 只能是 delimited 或 collection`)
      }
    }
  }
  console.log(`Kumo Rules ${manifest.version}: ${total} 条规则（${Object.entries(engines).map(([k, v]) => `${k}: ${v}`).join('，')}）`)
  console.log(`需要浏览器验证/渲染的站点：${browser.length ? browser.join('、') : '无'}`)
  if (errors.length) {
    console.error(`\n校验失败（${errors.length} 项）：`)
    for (const error of errors) console.error(` - ${error}`)
    process.exitCode = 1
  } else {
    console.log('全部规则通过结构校验。')
  }
} catch (error) {
  console.error(`无法校验规则仓库：${error.message}`)
  process.exitCode = 1
}
