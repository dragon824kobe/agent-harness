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
 * Full dragon head: horns, eyes and a toothed jaw, shaded with half blocks so the
 * curves read at small sizes. Drawn as a front-on face; the renderer pads every
 * line to {@link MASCOT_WIDTH} and puts the name beside the eyes.
 */
export const MASCOT: readonly string[] = [
  '   ▄▄                 ▄▄',
  '  ███▄               ▄████',
  '  ▀████▄▄▄▄▄▄▄▄▄▄▄▄▄█████▀',
  '   ▀█████████████████████▄',
  '  ▄█████▄▄▄█▀▀█▄▄▄█▀▀█▄▄█████▄',
  ' ▄███▀▀  ▄████▄  ▄████▄  ▀▀████▄',
  ' ███     ▀████▀  ▀████▀     ████',
  ' ██▀      ▀▀▀▀▀  ▀▀▀▀▀      ████',
  ' ▀██▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄███▀',
  '   ▀▀█████████████████████████▀▀',
]

/** Same gesture at three lines, for windows too short to give the head its room. */
export const MASCOT_COMPACT: readonly string[] = [
  '   /\\__/\\',
  '  ( o  o )',
  '   \\_^^_/',
]

/** Widest mascot line; the header reserves this many columns plus a gap. */
export const MASCOT_WIDTH = Math.max(
  ...MASCOT.map((line) => line.length),
  ...MASCOT_COMPACT.map((line) => line.length),
)
