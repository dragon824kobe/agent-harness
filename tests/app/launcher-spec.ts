import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const LAUNCHER = join(ROOT, 'dragon')

/** Run the launcher with a stripped environment so a real tmux never intervenes. */
function launch(args: string[], env: Record<string, string>) {
  return run('sh', [LAUNCHER, ...args], {
    cwd: ROOT,
    env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...env },
    timeout: 20_000,
  })
}

void test('一次性命令在当前终端直接运行，不进 tmux', async () => {
  const { stdout } = await launch(['--help'], {})
  assert.match(stdout, /Usage: dragon/)
})

void test('prompt 模式在直连分支里报错，不会进入会话', async () => {
  await assert.rejects(
    () => launch(['prompt'], {}),
    (error: { stderr?: string }) => {
      // 缺少任务文本时由 CLI 抛错；若误入 tmux，这里拿到的会是 tmux 的报错
      assert.match(error.stderr ?? '', /prompt 需要任务文本/)
      return true
    },
  )
})

void test('已在 tmux 内时不再套一层', async () => {
  // TMUX 非空即视为已在会话中；--help 证明走的是直连分支
  const { stdout } = await launch(['--help'], { TMUX: '/tmp/tmux-0/default,123,0' })
  assert.match(stdout, /Usage: dragon/)
})
