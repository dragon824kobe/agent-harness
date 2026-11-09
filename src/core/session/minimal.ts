/**
 * Runnable minimal session core: append-only log, sequence continuity, snapshots,
 * tool-history rollback, and branch extraction. Depends only on `cordis` and
 * Node built-ins, so it type-checks and runs without the upstream `@deepseek-ai/*`
 * packages referenced by the neighbouring snapshot files.
 *
 * @module agent-harness/core/session/minimal
 */

import { Context, Service } from 'cordis'

/** One committed event in a session log. */
export interface SessionEvent {
  readonly seq: number
  readonly type: string
  readonly time: number
  readonly data: Readonly<Record<string, unknown>>
}

/** Immutable copy of a session log at one sequence position. */
export interface SessionSnapshot {
  readonly sessionId: string
  /** Sequence of the last captured event; `-1` for an empty log. */
  readonly seq: number
  readonly events: readonly SessionEvent[]
}

/** Outcome of a sequence-continuity check. */
export type ContinuityCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly gapAt: number }

/** Event types whose removal keeps a rolled-back turn internally consistent. */
export const TOOL_EVENT_TYPES = ['tool/call', 'tool/result'] as const

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const item of Object.values(value)) deepFreeze(item)
  }
  return value
}

function cloneEvent(event: SessionEvent): SessionEvent {
  return deepFreeze({ seq: event.seq, type: event.type, time: event.time, data: structuredClone(event.data) })
}

function isToolEvent(event: SessionEvent): boolean {
  return (TOOL_EVENT_TYPES as readonly string[]).includes(event.type)
}

/**
 * Check that a log starts at zero and has no gap, duplicate, or reordering.
 * @param events - events in log order.
 * @returns `ok`, or the index of the first position whose seq does not match.
 */
export function verifyContinuity(events: readonly SessionEvent[]): ContinuityCheck {
  for (let index = 0; index < events.length; index += 1) {
    if (events[index].seq !== index) return { ok: false, gapAt: index }
  }
  return { ok: true }
}

/** Append-only session log with snapshot, rollback, and branch operations. */
export class MinimalSession {
  readonly id: string
  #events: SessionEvent[] = []

  constructor(id = 'session') {
    this.id = id
  }

  /** Events in log order; mutating the returned array does not affect the log. */
  get events(): readonly SessionEvent[] {
    return Object.freeze([...this.#events])
  }

  get length(): number {
    return this.#events.length
  }

  /** Sequence of the last event, or `-1` while the log is empty. */
  get lastSeq(): number {
    return this.#events.length - 1
  }

  /**
   * Append one event; `data` is copied, and both are frozen.
   * @param type - event type, e.g. `user/message` or `tool/call`.
   * @param data - JSON-shaped payload.
   * @param time - event timestamp, defaulting to now.
   */
  append(type: string, data: Record<string, unknown> = {}, time = Date.now()): SessionEvent {
    const event = deepFreeze({
      seq: this.#events.length,
      type,
      time,
      data: structuredClone(data),
    }) satisfies SessionEvent
    this.#events.push(event)
    return event
  }

  /**
   * Capture an immutable copy of the log through `at`.
   * @param at - inclusive last sequence to include.
   */
  snapshot(at = this.lastSeq): SessionSnapshot {
    this.#assertSeq(at, 'snapshot')
    return deepFreeze({
      sessionId: this.id,
      seq: at,
      events: this.#events.slice(0, at + 1).map(cloneEvent),
    })
  }

  /**
   * Rebuild a session from a snapshot; rejects logs that are not contiguous.
   * @param snapshot - value produced by {@link MinimalSession.snapshot}.
   */
  static restore(snapshot: SessionSnapshot): MinimalSession {
    const check = verifyContinuity(snapshot.events)
    if (!check.ok) throw new Error(`snapshot has a sequence gap at ${check.gapAt}`)
    if (snapshot.seq !== snapshot.events.length - 1) {
      throw new Error(`snapshot seq ${snapshot.seq} does not match ${snapshot.events.length} events`)
    }
    const session = new MinimalSession(snapshot.sessionId)
    for (const event of snapshot.events) session.#events.push(cloneEvent(event))
    return session
  }

  /**
   * Drop tool events after `boundary` and renumber the log, as an aborted turn
   * leaves calls without results.
   * @param boundary - inclusive last sequence to keep unconditionally.
   * @returns number of removed events.
   */
  rollbackToolHistory(boundary = this.lastSeq): number {
    this.#assertSeq(boundary, 'rollback')
    const kept = this.#events.filter((event) => event.seq <= boundary || !isToolEvent(event))
    const removed = this.#events.length - kept.length
    this.#renumber(kept)
    return removed
  }

  /**
   * Extract an independent child session from the inclusive prefix through `boundary`.
   * @param boundary - inclusive last source sequence the child inherits.
   * @param id - child session id, defaulting to `<parent>-fork`.
   */
  fork(boundary = this.lastSeq, id = `${this.id}-fork`): MinimalSession {
    this.#assertSeq(boundary, 'fork')
    const child = new MinimalSession(id)
    for (const event of this.#events.slice(0, boundary + 1)) child.#events.push(cloneEvent(event))
    return child
  }

  #renumber(events: readonly SessionEvent[]): void {
    this.#events = events.map((event, index) => (event.seq === index ? event : deepFreeze({ ...event, seq: index })))
  }

  #assertSeq(value: number, operation: string): void {
    if (!Number.isSafeInteger(value) || value < -1 || value > this.lastSeq) {
      throw new RangeError(`${operation}: sequence ${String(value)} is outside [0, ${this.lastSeq}]`)
    }
  }
}

/** Session factory registered as `ctx.session`. */
export class SessionService extends Service {
  constructor(ctx: Context) {
    super(ctx, 'session')
  }

  create(id?: string): MinimalSession {
    return new MinimalSession(id)
  }
}

/** Install {@link SessionService} on a context. */
export const sessionPlugin = (ctx: Context) => {
  new SessionService(ctx)
}
