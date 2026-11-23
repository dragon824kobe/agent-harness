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
 * A dragon head drawn at three sizes. The renderer picks the largest one that
 * fits both the window width and the height budget, so the header never crowds
 * out the conversation.
 *
 * Every size is the same front-on face scaled down: two horns, a brow ridge,
 * cut-out eye sockets with lit pupils, nostrils and a mouth slit. Shading is
 * flat on purpose; gradients turn to noise at this resolution.
 */
export const MASCOTS: readonly Mascot[] = [
  {
    width: 63,
    art: [
      '█▄                                                           ▄█',
      '██▄                                                         ▄██',
      '████▄▄                                                   ▄▄████',
      ' ██████▄▄                                             ▄▄██████',
      '  ▀████████▄▄                                     ▄▄████████▀',
      '    ▀███████████▄▄                           ▄▄███████████▀',
      '      ▀████████████            ▄            ████████████▀',
      '        ▀██████████▄▄▄▄█████████████████▄▄▄▄██████████▀',
      '           ▀▀██▀▀▀▀▀▀▀▀▀███████████████▀▀▀▀▀▀▀▀▀██▀▀',
      '            ▄▀    ▄█▄    ▀███████████▀    ▄█▄    ▀▄',
      '          ▄█      ███      █████████      ███      █▄',
      '        ▄██▄     ▀███▀     ▄███████▄     ▀███▀     ▄██▄',
      '       ▄████▄     ███     ▄█████████▄     ███     ▄████▄',
      '       ███████▄    ▀    ▄█████████████▄    ▀    ▄███████',
      '      ▄█████████████████████████████████████████████████▄',
      '       ████████████████▀   ▀███████▀   ▀████████████████',
      '       █████████████████▄▄▄█████████▄▄▄█████████████████',
      '        ████████████████▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀████████████████',
      '         ▀███████▀▀                         ▀▀███████▀',
      '          ▄█████▄                             ▄█████▄',
      '           ████████▄▄▄▄▄               ▄▄▄▄▄████████',
      '            ▀█████████████████████████████████████▀',
      '              ▀▀███████████████████████████████▀▀',
      '                  ▀▀▀▀███████████████████▀▀▀▀',
    ],
  },
  {
    width: 44,
    art: [
      '██                                        ██',
      ' ██▄▄                                  ▄▄██',
      ' ▀████▄▄▄                          ▄▄▄████▀',
      '   ▀███████▄▄                  ▄▄███████▀',
      '     ▀███████▄  ▄▄▄▄▄▄▄▄▄▄▄▄  ▄███████▀',
      '        ▀██▀▀▀▀▀▀██████████▀▀▀▀▀▀██▀',
      '        ▄    ██   ▀██████▀   ██    ▄',
      '      ▄█    ▀██    ██████    ██▀    █▄',
      '     ▄███▄   █▀   ▄██████▄   ▀█   ▄███▄',
      '     ███████▄▄▄▄████████████▄▄▄▄███████',
      '     ███████████▄  ██████  ▄███████████',
      '      █████████████▀▀▀▀▀▀█████████████',
      '       ▀███▀▀                  ▀▀███▀',
      '        ████▄▄▄              ▄▄▄████',
      '         ▀████████████████████████▀',
      '           ▀▀▀████████████████▀▀▀',
    ],
  },
  {
    width: 26,
    art: [
      '▀█▄                    ▄█▀',
      ' ▀███▄▄            ▄▄███▀',
      '   ▀████▄▄▄▄▄▄▄▄▄▄████▀',
      '        █  ████  █',
      '   ▄█▄ ▀█  ████  █▀ ▄█▄',
      '   ███████▀▀██▀▀███████',
      '   ▀█████▀▀▀▀▀▀▀▀█████▀',
      '     ██▄▄        ▄▄██',
      '     ▀▀████████████▀▀',
    ],
  },
]
