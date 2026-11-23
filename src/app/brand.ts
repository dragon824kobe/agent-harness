/** Product identity: one name shared by the command, the frame and the config dir. @module */

/** Command name typed in the terminal and used as the message prefix. */
export const APP_NAME = 'daodaodragon'

/** Compact uppercase form, used for message markers. */
export const APP_MARK = APP_NAME.toUpperCase()

/** Letter-spaced title used by the frame when the terminal is wide enough. */
export const APP_TITLE = APP_MARK.split('').join(' ')
