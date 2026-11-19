import assert from 'node:assert/strict'
import test from 'node:test'
import { parsePreset, resolvePluginPath } from '../../src/core/preset/index.ts'

const YAML = `id: standard
name: standard
plugins:
  - id: web-search
    name: ../../src/plugins/websearch/index.ts
    config:
      provider: deepseek
      count: 10
      includeSnippet: false
`

void test('parsePreset 读取 id 与 name', () => {
  const preset = parsePreset(YAML)
  assert.equal(preset.id, 'standard')
  assert.equal(preset.name, 'standard')
})

void test('parsePreset 读取一个插件', () => {
  const preset = parsePreset(YAML)
  assert.equal(preset.plugins.length, 1)
  assert.equal(preset.plugins[0].id, 'web-search')
})

void test('parsePreset 解析字符串配置', () => {
  assert.equal(parsePreset(YAML).plugins[0].config?.provider, 'deepseek')
})

void test('parsePreset 解析数字配置', () => {
  assert.equal(parsePreset(YAML).plugins[0].config?.count, 10)
})

void test('parsePreset 解析布尔配置', () => {
  assert.equal(parsePreset(YAML).plugins[0].config?.includeSnippet, false)
})

void test('parsePreset 忽略注释与空行', () => {
  const preset = parsePreset('# comment\n\n' + YAML)
  assert.equal(preset.plugins.length, 1)
})

void test('resolvePluginPath 处理相对上级路径', () => {
  assert.equal(
    resolvePluginPath('presets/standard', '../../src/plugins/websearch/index.ts'),
    'src/plugins/websearch/index.ts',
  )
})

void test('resolvePluginPath 保留普通路径', () => {
  assert.equal(resolvePluginPath('presets/standard', 'a/b.ts'), 'presets/standard/a/b.ts')
})
