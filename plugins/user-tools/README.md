# User Tools

A framed panel above the prompt for the session's settings, shown and hidden from the **◆ User Tools ▾** button in the footer or with `/user-tools` (or its own **✕**).

If you fold the band above the prompt (its `[-]`, or **ctrl+x ctrl+a**), the button opens the panel in a pane instead, so it always shows.

```text
MODEL    Haiku  [Sonnet]  Opus  Fable
EFFORT   Low  Medium  [High]  XHigh  Max
```

- Click a model: it runs `/model <model>`.
- Click an effort: it runs `/effort <level>`; where the engine has no `/effort`, the panel sends that effort on every main request itself.
- The highlighted button follows the session: a `/model` typed by hand moves it too, and the panel's top right corner names the exact version in use (`Opus 5.6`).

### Settings

- **Narrator**: switches the [narrator](../narrator/README.md) mod (`/narrator on|off`), and **↻ Replay** says the last narration again (`/narrator again`). To keep its switch only here, turn off **Footer switch** in `/config` → narrator.
- **Remote Control**: on while the session is connected to claude.ai/code or the Claude app. Off → On runs `/remote-control`; On → Off runs it too, which opens Claude Code's own dialog: pick **Disconnect this session**.

## Make it yours

`/config` → **user-tools**:

| Option | Default | What it is |
| --- | --- | --- |
| Panel name | `User Tools` | The footer button and the pane's tab. |
| Models | `Haiku=haiku, Sonnet=sonnet, Opus=opus, Fable=fable` | `Label=model`, comma separated. An alias (`opus`) always runs its latest version; a full id (`claude-opus-5-6`) stays on that one. |
| Efforts | `Low=low, Medium=medium, High=high, XHigh=xhigh, Max=max` | `Label=level`, or just the level. |

Inspired by the "Tristen's Tools" panel, generalized for any user.
