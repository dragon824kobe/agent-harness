/** Product identity: the command typed in the terminal is shorter than the displayed name. @module */

/** Executable name: what the user types to start a session. */
export const COMMAND = 'dragon'

/** Displayed agent name, used by the header and message notes. */
export const APP_NAME = 'daodaodragon'

/** Compact uppercase form, used for message markers. */
export const APP_MARK = APP_NAME.toUpperCase()

/** Letter-spaced title used by the frame when the terminal is wide enough. */
export const APP_TITLE = APP_MARK.split('').join(' ')

/**
 * Three-line dragon mascot drawn beside the header. The horns, eyes and snout
 * share one centre column; the renderer pads every line to {@link MASCOT_WIDTH}.
 */
export const MASCOT: readonly string[] = [
  '   /\\__/\\',
  '  ( o  o )',
  '   \\_^^_/',
]

/** Columns occupied by the mascot, kept explicit so the layout never guesses. */
export const MASCOT_WIDTH = 10
