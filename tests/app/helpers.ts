/** Shared test helpers for terminal output. */

/** Drop colour and cursor sequences so assertions compare visible text. */
export function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
}
