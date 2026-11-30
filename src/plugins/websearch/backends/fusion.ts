/** Fallback chain that fuses multiple search backends behind one contract. @module */
import type { SearchBackend, SearchRequest, SearchResponse } from '../types.ts'

export interface FusionOptions {
  /** Ordered backends; the first healthy one answers. */
  readonly backends: readonly SearchBackend[]
  /** Backends that failed recently are skipped for this many calls. */
  readonly coolDownCalls?: number
}

interface BackendState {
  readonly backend: SearchBackend
  calls: number
  lastFailure: number
}

/**
 * Try backends in priority order. A failed backend is skipped for a while so
 * one broken vendor cannot slow every query. Results keep the winner's source.
 */
export class FallbackSearchBackend implements SearchBackend {
  readonly name = 'fusion'
  private readonly states: BackendState[]
  private readonly coolDown: number
  private tick = 0

  constructor(options: FusionOptions) {
    this.states = options.backends.map((backend) => ({ backend, calls: 0, lastFailure: -Infinity }))
    this.coolDown = options.coolDownCalls ?? 3
  }

  /** Currently configured priority order, exposed for diagnostics and TUI. */
  get priority(): readonly string[] {
    return this.states.map((state) => state.backend.name)
  }

  async search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResponse> {
    signal?.throwIfAborted()
    this.tick += 1
    const errors: string[] = []
    for (const state of this.states) {
      if (this.tick - state.lastFailure <= this.coolDown) continue
      state.calls += 1
      try {
        const response = await state.backend.search(request, signal)
        return { results: response.results }
      } catch (error: unknown) {
        state.lastFailure = this.tick
        errors.push(`${state.backend.name}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    throw new Error(`all search backends failed: ${errors.join(' | ')}`)
  }
}
