/** Product identity: the command typed in the terminal is shorter than the displayed name. @module */

/** Executable name: what the user types to start a session. */
export const COMMAND = 'dragon'

/** Displayed agent name, used by the header and message notes. */
export const APP_NAME = 'daodaodragon'

/** Compact uppercase form, used for message markers. */
export const APP_MARK = APP_NAME.toUpperCase()

/** Letter-spaced title used by the frame when the terminal is wide enough. */
export const APP_TITLE = APP_MARK.split('').join(' ')

export interface Mascot {
  /** Rows of the drawing; every row is padded to {@link width} when rendered. */
  readonly art: readonly string[]
  /** Columns the drawing occupies. */
  readonly width: number
}

/**
 * A dragon head drawn at two sizes, plus the drawing to use when neither fits.
 * The renderer picks the largest one that the window has room for, so the
 * header never crowds out the conversation.
 *
 * Both sizes are the same design: horns, a solid skull cut by two brow slits,
 * a pupil in each socket, and a jaw split by two fangs. Every row is mirrored
 * around the centre column, so the face stays symmetrical at any font.
 */
export const MASCOTS: readonly Mascot[] = [
  {
    width: 20,
    art: [
      '     ▄▄      ▄▄',
      '    ████████████',
      '  ████████████████',
      ' ████▀▀██████▀▀████',
      ' ████ ▄█▄  ▄█▄ ████',
      ' ██████████████████',
      '  ████  ▀▀▀▀  ████',
      '   ▀████████████▀',
      '     ▀▀▀▀▀▀▀▀▀▀',
    ],
  },
  {
    width: 14,
    art: [
      '   ▄▄    ▄▄',
      '  ██████████',
      ' ██▀▀████▀▀██',
      ' ████████████',
      '   ▀▀████▀▀',
    ],
  },
]
