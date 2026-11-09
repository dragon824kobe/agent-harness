import assert from 'node:assert/strict'
import test from 'node:test'
import { Context } from 'cordis'
import {
  MinimalSession,
  SessionService,
  sessionPlugin,
  verifyContinuity,
  type SessionEvent,
  type SessionSnapshot,
} from '../src/core/session/minimal.ts'

function appendThree() {
  const session = new MinimalSession('s1')
  session.append('user/message', { text: '爬取某事件报道' }, 1)
  session.append('tool/call', { callId: 'c1', name: 'websearch' }, 2)
  session.append('tool/result', { callId: 'c1', ok: true }, 3)
  return session
}

void test('空会话的 length 为 0，lastSeq 为 -1', () => {
  const session = new MinimalSession()
  assert.equal(session.length, 0)
  assert.equal(session.lastSeq, -1)
  assert.deepEqual(session.events, [])
})

void test('append 从 0 开始分配连续 seq', () => {
  const session = appendThree()
  assert.deepEqual(session.events.map((event) => event.seq), [0, 1, 2])
  assert.equal(session.lastSeq, 2)
})

void test('append 返回冻结事件，payload 被深冻结', () => {
  const session = new MinimalSession()
  const event = session.append('tool/call', { callId: 'c1', args: { query: '事件' } }, 1)
  assert.ok(Object.isFrozen(event))
  assert.ok(Object.isFrozen(event.data))
  assert.ok(Object.isFrozen(event.data.args))
  assert.throws(() => {
    ;(event.data as Record<string, unknown>).callId = 'c2'
  }, TypeError)
})

void test('append 复制传入的 data，外部后续修改不影响日志', () => {
  const session = new MinimalSession()
  const data = { query: '事件' }
  session.append('user/message', data, 1)
  data.query = '改写'
  assert.equal(session.events[0].data.query, '事件')
})

void test('events 返回副本，修改数组不影响日志', () => {
  const session = appendThree()
  const copy = session.events as SessionEvent[]
  assert.throws(() => copy.push(session.events[0]), TypeError)
  assert.equal(session.length, 3)
})

void test('连续日志通过连续性校验', () => {
  assert.deepEqual(verifyContinuity(appendThree().events), { ok: true })
})

void test('缺少中间 seq 时报告首个缺口位置', () => {
  const events = appendThree().events.filter((event) => event.seq !== 1)
  assert.deepEqual(verifyContinuity(events), { ok: false, gapAt: 1 })
})

void test('seq 从 1 开始视为不连续', () => {
  const events = appendThree().events.map((event) => ({ ...event, seq: event.seq + 1 }))
  assert.deepEqual(verifyContinuity(events), { ok: false, gapAt: 0 })
})

void test('重复 seq 视为不连续', () => {
  const session = appendThree()
  const events = [session.events[0], session.events[0], session.events[2]]
  assert.deepEqual(verifyContinuity(events), { ok: false, gapAt: 1 })
})

void test('snapshot 记录会话 id、末位 seq 与全部事件', () => {
  const snapshot = appendThree().snapshot()
  assert.equal(snapshot.sessionId, 's1')
  assert.equal(snapshot.seq, 2)
  assert.deepEqual(snapshot.events.map((event) => event.type), ['user/message', 'tool/call', 'tool/result'])
  assert.ok(Object.isFrozen(snapshot))
})

void test('snapshot 与后续追加解耦', () => {
  const session = appendThree()
  const snapshot = session.snapshot()
  session.append('assistant/message', { text: '完成' }, 4)
  assert.equal(snapshot.events.length, 3)
  assert.equal(snapshot.seq, 2)
  assert.equal(session.length, 4)
})

void test('restore 还原等价日志与会话 id', () => {
  const restored = MinimalSession.restore(appendThree().snapshot())
  assert.equal(restored.id, 's1')
  assert.equal(restored.length, 3)
  assert.deepEqual(restored.events, appendThree().events)
  assert.deepEqual(verifyContinuity(restored.events), { ok: true })
})

void test('snapshot(at) 截断，restore 得到前缀', () => {
  const snapshot = appendThree().snapshot(1)
  const restored = MinimalSession.restore(snapshot)
  assert.equal(snapshot.seq, 1)
  assert.deepEqual(restored.events.map((event) => event.type), ['user/message', 'tool/call'])
  assert.equal(restored.lastSeq, 1)
})

void test('restore 拒绝存在缺口的快照', () => {
  const snapshot = appendThree().snapshot()
  const broken: SessionSnapshot = {
    ...snapshot,
    events: snapshot.events.filter((event) => event.seq !== 1),
  }
  assert.throws(() => MinimalSession.restore(broken), /sequence gap at 1/)
})

void test('restore 拒绝 seq 与事件数不一致的快照', () => {
  const snapshot = appendThree().snapshot()
  assert.throws(() => MinimalSession.restore({ ...snapshot, seq: 5 }), /does not match/)
})

void test('restore 后的会话再次追加仍保持连续', () => {
  const restored = MinimalSession.restore(appendThree().snapshot())
  const event = restored.append('assistant/message', { text: '完成' }, 4)
  assert.equal(event.seq, 3)
  assert.deepEqual(verifyContinuity(restored.events), { ok: true })
})

void test('回滚删除边界之后的工具事件并返回数量', () => {
  const session = appendThree()
  assert.equal(session.rollbackToolHistory(1), 1)
  assert.deepEqual(session.events.map((event) => event.type), ['user/message', 'tool/call'])
})

void test('回滚保留边界内的工具事件', () => {
  const session = appendThree()
  session.rollbackToolHistory(2)
  assert.deepEqual(session.events.map((event) => event.seq), [0, 1, 2])
  assert.equal(session.length, 3)
})

void test('回滚保留非工具事件并重排 seq', () => {
  const session = appendThree()
  session.append('assistant/message', { text: '完成' }, 4)
  session.append('tool/call', { callId: 'c2', name: 'crawler' }, 5)

  assert.equal(session.rollbackToolHistory(2), 1)
  assert.deepEqual(session.events.map((event) => event.type), ['user/message', 'tool/call', 'tool/result', 'assistant/message'])
  assert.deepEqual(session.events.map((event) => event.seq), [0, 1, 2, 3])
  assert.deepEqual(verifyContinuity(session.events), { ok: true })
})

void test('没有工具事件时回滚返回 0 且日志不变', () => {
  const session = new MinimalSession()
  session.append('user/message', { text: '事件' }, 1)
  assert.equal(session.rollbackToolHistory(0), 0)
  assert.equal(session.length, 1)
})

void test('回滚边界越界抛 RangeError', () => {
  const session = appendThree()
  assert.throws(() => session.rollbackToolHistory(9), RangeError)
  assert.throws(() => session.rollbackToolHistory(-2), RangeError)
  assert.equal(session.length, 3)
})

void test('snapshot 边界越界抛 RangeError', () => {
  const session = appendThree()
  assert.throws(() => session.snapshot(3), RangeError)
  assert.throws(() => session.snapshot(-2), RangeError)
})

void test('fork 前缀包含边界事件，seq 从 0 重排', () => {
  const parent = appendThree()
  const child = parent.fork(1, 's1-branch')
  assert.equal(child.length, 2)
  assert.equal(child.lastSeq, 1)
  assert.deepEqual(child.events.map((event) => event.type), ['user/message', 'tool/call'])
  assert.deepEqual(verifyContinuity(child.events), { ok: true })
})

void test('fork 生成独立 id，默认以父 id 为前缀', () => {
  assert.equal(appendThree().fork(1).id, 's1-fork')
  assert.equal(appendThree().fork(1, 'custom').id, 'custom')
})

void test('子分支追加事件不影响父会话', () => {
  const parent = appendThree()
  const child = parent.fork(1)
  child.append('tool/result', { callId: 'c1', ok: true }, 9)
  assert.equal(child.length, 3)
  assert.equal(parent.length, 3)
  assert.equal(parent.events[2].time, 3)
})

void test('fork 边界越界抛 RangeError', () => {
  const session = appendThree()
  assert.throws(() => session.fork(3), RangeError)
  assert.equal(session.length, 3)
})

void test('sessionPlugin 注册 ctx.session，create 返回独立会话', async () => {
  const ctx = new Context()
  await ctx.plugin(sessionPlugin)

  const service = ctx.get('session') as SessionService
  assert.ok(service instanceof SessionService)

  const first = service.create('a')
  const second = service.create('b')
  first.append('user/message', { text: '事件' }, 1)

  assert.equal(first.id, 'a')
  assert.equal(second.length, 0)
  assert.equal(second.lastSeq, -1)
  assert.ok(ctx.get('session'))
})
