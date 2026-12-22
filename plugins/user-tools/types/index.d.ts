/** Where the panel shows: the band above the prompt, or a pane while that is folded. */
export type Place = 'band' | 'pane'

declare module 'claude-code' {
  interface PluginState {
    'user-tools': {
      /** Where the panel shows, null while hidden. */
      place: Place | null
      /** The effort the session runs at, as the last main request sent it; null before one. */
      effort: string | null
      /** The effort chosen in the panel where the engine has no /effort command to set it. */
      effortOverride: string | null
    }
    /** The narrator mod's switch, read to draw its row (narrator owns it). */
    narrator: {
      isEnabled: boolean
    }
  }
}
