import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import {
  clampDays,
  defineWeather,
  parseWeatherRequest,
  weatherSpec,
} from '../../../src/plugins/weather/index.ts'
import { parseWeather } from '../../../src/plugins/weather/backends/wttr.ts'

const PAYLOAD = {
  nearest_area: [{ areaName: [{ value: 'Zhanjiang' }] }],
  current_condition: [{
    temp_C: '23',
    FeelsLikeC: '25',
    humidity: '65',
    windspeedKmph: '12',
    weatherDesc: [{ value: 'Partly cloudy' }],
  }],
  weather: [1, 2, 3, 4].map((day) => ({
    date: `2026-11-1${day}`,
    maxtempC: '27',
    mintempC: '19',
    hourly: [{ weatherDesc: [{ value: 'Sunny' }] }],
  })),
}

void test('工具 schema 只暴露 location 与 days', () => {
  assert.deepEqual(Object.keys(weatherSpec().parameters.properties), ['location', 'days'])
})

void test('clampDays 默认三天并限制在一到三天', () => {
  assert.equal(clampDays(undefined), 3)
  assert.equal(clampDays(0), 1)
  assert.equal(clampDays(9), 3)
})

void test('parseWeatherRequest 拒绝空地点', () => {
  assert.throws(() => parseWeatherRequest({ location: '  ' }), TypeError)
})

void test('parseWeather 归一当前天气', () => {
  const place = parseWeather(PAYLOAD, '湛江')
  assert.equal(place.location, 'Zhanjiang')
  assert.equal(place.current.temperature, 23)
  assert.equal(place.current.description, 'Partly cloudy')
})

void test('parseWeather 保留全部预报天数', () => {
  assert.equal(parseWeather(PAYLOAD, '湛江').forecast.length, 4)
})

void test('本地端口返回结构化天气并按 days 截断', async () => {
  const server = createServer((req, res) => {
    assert.match(req.url ?? '', /^\/Zhanjiang\?format=j1$/)
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(PAYLOAD))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`
  try {
    const tool = defineWeather({ baseUrl })
    const out = await tool.run({ location: 'Zhanjiang', days: 2 }) as { forecast: readonly unknown[] }
    assert.equal(out.forecast.length, 2)
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

void test('非 200 响应抛错', async () => {
  const server = createServer((_req, res) => {
    res.writeHead(500)
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`
  try {
    await assert.rejects(defineWeather({ baseUrl }).run({ location: 'x' }), /500/)
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
