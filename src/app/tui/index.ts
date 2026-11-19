/** Compact TUI trace renderer: one line per tool, folded results. @module */
export interface ToolTrace {
  readonly name: string
  readonly args: Record<string, unknown>
  readonly elapsedMs: number
  readonly results?: readonly unknown[]
}

const MAX_RESULTS = 4

/** Fold long URLs, multi-line text and blank lines into one compact line. */
export function foldText(value: string, limit = 60): string {
  const single = value.replace(/\s+/g, ' ').trim()
  return single.length > limit ? `${single.slice(0, limit)}…` : single
}

/** Render a tool trace as one dense line with at most four result previews. */
export function renderTrace(trace: ToolTrace): string {
  const args = Object.entries(trace.args)
    .map(([key, value]) => `${key}=${foldText(String(value), 24)}`)
    .join(' ')
  const lines = [`● ${trace.name} {${args}} · ${trace.elapsedMs} ms`]
  for (const item of (trace.results ?? []).slice(0, MAX_RESULTS)) {
    lines.push(`  ${foldText(typeof item === 'string' ? item : JSON.stringify(item))}`)
  }
  const hidden = (trace.results?.length ?? 0) - MAX_RESULTS
  if (hidden > 0) lines.push(`  … 另有 ${hidden} 条结果`)
  return lines.join('\n')
}
