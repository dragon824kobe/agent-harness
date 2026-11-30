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
 * The dragon, drawn at three sizes. The renderer keeps the largest one the
 * window has room for, so the header never crowds out the conversation.
 *
 * Every size is the same heraldic design scaled down: horns, a head with
 * cut-out eyes, wings swept up and out with a scalloped trailing edge, a narrow
 * body with chest stripes, a forked tail and a cloud base. Rows are mirrored
 * around the centre column, so the drawing stays symmetrical in any font.
 */
export const MASCOTS: readonly Mascot[] = [
  {
    width: 63,
    art: [
        '  ▄                 ▄█▄                 ▄█▄                 ▄',
        ' ▄██▄             ▀▀████▄             ▄████▀▀             ▄██▄',
        '▄██████▄      █▄     ▀████▄         ▄████▀     ▄█      ▄██████▄',
        ' ▀████████▄  ▀▀███▄▄    ▀███▄     ▄███▀    ▄▄███▀▀  ▄████████▀',
        '   ▀████████▄▄   ▀▀███▄▄  ▀█████████▀  ▄▄███▀▀   ▄▄████████▀',
        '     ██████████▄     ▀▀▀▀██▀▀▀███▀▀▀██▀▀▀▀     ▄██████████',
        '     █████████████▄      █▄ ▀ ███ ▀ ▄█      ▄█████████████',
        '     ██▀█████████████▄   █████████████   ▄█████████████▀██',
        '        ██▀█████████████▄█████████████▄█████████████▀██',
        '        ▀  ███▀█████████▀ ███████████ ▀█████████▀███  ▀',
        '           █▀  ███▀▀██▀   █▄▄▄▄▄▄▄▄▄█   ▀██▀▀███  ▀█',
        '               █▀         ███████████         ▀█',
        '                          █▄▄▄▄▄▄▄▄▄█',
        '                          ███████████',
        '                          █▄▄▄▄▄▄▄▄▄█',
        '                         ▄███████████▄',
        '                       ▄█▀███████████▀█▄',
        '                      ▀█▄█████████████▄█▀',
        '                     ▄██████▀▀▀▀▀▀▀██████▄',
        '                     ▀█████         █████▀',
        '                     ▄████           ████▄',
        '                    ▄████▀           ▀████▄',
        '                     ▀▀▀▄▄▄▄▄▄   ▄▄▄▄▄▄▀▀▀',
        ' ▀▀▀▄▄    ▄ ▄▄▄▄▄▄    ▀▀               ▀▀    ▄▄▄▄▄▄ ▄    ▄▄▀▀▀',
    ],
  },
  {
    width: 42,
    art: [
        ' ▄           ▄▄            ▄▄           ▄',
        '▄██▄▄    ▄   ▀██▄        ▄██▀   ▄    ▄▄██▄',
        '▀█████▄  ▀▀█▄▄  ▀█▄    ▄█▀  ▄▄█▀▀  ▄█████▀',
        '  ▀██████▄   ▀▀▄▄▄██████▄▄▄▀▀   ▄██████▀',
        '   ████████▄▄    █▀ ██ ▀█    ▄▄████████',
        '   ▀ █████████▄▄ ████████ ▄▄█████████ ▀',
        '     ▀ ██▀██████▀████████▀██████▀██ ▀',
        '       ▀  █▀ ▀▀  █▄▄▄▄▄▄█  ▀▀ ▀█  ▀',
        '                 █▄▄▄▄▄▄█',
        '                 █▀▀▀▀▀▀█',
        '                 ████████',
        '               ▄▀████████▀▄',
        '             ▄██████████████▄',
        '            ▀ ▄███      ███▄ ▀',
        '              ██▀        ▀██',
        '▄▄▄           █▄▀▀▀    ▀▀▀▄█           ▄▄▄',
        '      ▀▀▀▀▀                    ▀▀▀▀▀',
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
