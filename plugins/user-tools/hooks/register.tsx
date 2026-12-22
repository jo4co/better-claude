import { atom, read, update } from 'claude-code'
import type { EngineInterface as Engine, Register, RenderChildren, RenderInput } from 'claude-code'

const ON_GREEN = '#4caf6e'
const ACCENT = '#d97757'
const EFFORT_BG = '#8b5a8c'
const WIDTH = 80
// Narrower than this (a docked pane), the settings go without their hints.
const HINTS_WIDTH = 72
const PANEL_PANE = 'user-tools'

const place = atom({ plugin: 'user-tools', key: 'place' } as const, null)
const effort = atom({ plugin: 'user-tools', key: 'effort' } as const, null)
const effortOverride = atom({ plugin: 'user-tools', key: 'effortOverride' } as const, null)

type Choice = { label: string, value: string }
type Options = { title?: string, models?: string, efforts?: string }
type Panel = { title: string, models: Choice[], efforts: Choice[] }

const narratorOn = { plugin: 'narrator', key: 'isEnabled' } as const

/** `Label=value, value` → choices; a bare value is its own label. */
function choicesOf (text: string | undefined): Choice[] {
  return (text ?? '')
    .split(',')
    .map(part => part.trim())
    .filter(Boolean)
    .map(part => {
      const [label = '', value = ''] = part.includes('=') ? part.split('=', 2).map(s => s.trim()) : [part, part]
      return { label: label || value, value: value || label }
    })
}

/** `User Tools` → `U S E R   T O O L S`, the header's letterspacing. */
function spaced (text: string): string {
  return text.toUpperCase().split(' ').map(word => word.split('').join(' ')).join('   ')
}

// Whether the engine has /effort, asked once per load.
let hasEffortCommand: boolean | undefined

async function canSetEffort ($: Engine): Promise<boolean> {
  hasEffortCommand ??= (await $.command.list()).some(command => command.name === 'effort')
  return hasEffortCommand ?? false
}

/** `claude-opus-5-6` → `Opus 5.6`; an id of another form stays as it is, less its `claude-`. */
function modelName (id: string): string {
  const [, family = '', major = '', minor] = /^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?!\d)/.exec(id) ?? []
  if (!family) return id.replace(/^claude-/, '')
  return `${family[0]?.toUpperCase()}${family.slice(1)} ${minor ? `${major}.${minor}` : major}`
}

// Whether the person folded the band above the prompt ([-] or ctrl+x ctrl+a), as its last drawing
// said. A mod cannot unfold it, so the panel opens in a pane of its own meanwhile.
let isBandFolded = false

async function hide ($: Engine) {
  const from = await read($, place)
  await update($, place, () => null)
  if (from === 'pane') await $.ui.close({ id: PANEL_PANE })
}

/** Shows the panel where it can be seen, or hides it if it is seen already. */
async function toggle ($: Engine, title: string) {
  const now = await read($, place)
  if (now === 'pane' || (now === 'band' && !isBandFolded)) return hide($)
  if (!isBandFolded) return update($, place, () => 'band' as const)
  await update($, place, () => 'pane' as const)
  const opened = await $.ui.open({ id: PANEL_PANE, title, rows: 14 })
  if (!opened.isPlaced) $.ui.toast(`No room for ${title}: press ctrl+x ctrl+a to unfold the band`)
}

function pickModel ($: Engine, model: Choice) {
  $.command.run({ command: 'model', args: model.value })
    .then(() => $.ui.invalidate('ui.render'))
    .catch(() => $.ui.toast(`Could not switch to ${model.label}`))
}

async function pickEffort ($: Engine, level: Choice) {
  await update($, effort, () => level.value)
  if (await canSetEffort($)) {
    await update($, effortOverride, () => null)
    $.command.run({ command: 'effort', args: level.value })
      .catch(() => $.ui.toast(`Could not set effort ${level.label}`))
  } else {
    await update($, effortOverride, () => level.value)
    $.ui.toast(`Effort ${level.label} from the next request on`)
  }
}

/** The narrator lives in its own mod: /narrator switches it, and its state says where it stands. */
async function switchNarrator ($: Engine) {
  const { value: isOn = false } = await $.state.get(narratorOn)
  await $.command.run({ command: 'narrator', args: isOn ? 'off' : 'on' })
    .catch(() => $.ui.toast('Narrator is not installed: /plugin install narrator@jo4co-claude'))
}

/** Replay: /narrator again says the last narration once more, with no model call. */
async function replayNarrator ($: Engine) {
  const { text = '' } = await $.command.run({ command: 'narrator', args: 'again' })
    .catch(() => ({ text: 'Narrator is not installed: /plugin install narrator@jo4co-claude' }))
  if (!text.includes('saying it again')) $.ui.toast(text || 'Narrator: nothing said yet.')
}

/**
 * Remote Control has no state a mod can read, but /remote-control says where it stands:
 * its description turns to "Disconnect Remote Control" while the session is connected.
 */
async function isRemoteControlOn ($: Engine): Promise<boolean> {
  const command = (await $.command.list()).find(c => c.name === 'remote-control')
  return command?.description.startsWith('Disconnect') ?? false
}

/** /remote-control connects the session, or, while connected, opens its own Disconnect dialog. */
function switchRemoteControl ($: Engine) {
  $.command.run({ command: 'remote-control' })
    .then(() => $.ui.invalidate('ui.render'))
    .catch(() => $.ui.toast('Remote Control is not available in this session'))
}

/** The panel: a framed box, drawn in the band or in its pane. */
async function renderPanel ($: Engine, e: RenderInput<'AbovePrompt'> | RenderInput<'Pane'>, { title, models, efforts }: Panel) {
  const { Box, Button, Text } = $.ui.resolve(e)
  const model = (await $.session.model()) ?? ''
  const level = await read($, effort)
  const isModel = (c: Choice) => model === c.value || model.includes(c.value)
  const effortLabel = efforts.find(c => c.value === level)?.label ?? level
  const { value: isNarratorOn = false } = await $.state.get(narratorOn)
  const isRemoteOn = await isRemoteControlOn($)
  const width = Math.min(WIDTH, e.props.bodyColumns)

  const heading = (name: string) => (
    <Box flexDirection="row" marginTop={1}>
      <Text dimColor>{`── ${spaced(name)} ${'─'.repeat(Math.max(0, width - 8 - spaced(name).length))}`}</Text>
    </Box>
  )

  const setting = (key: string, name: string, hint: string, isOn: boolean, press: () => void, extra?: RenderChildren) => (
    <Box flexDirection="row" justifyContent="space-between">
      <Box flexDirection="row">
        <Text color={isOn ? ON_GREEN : undefined} dimColor={!isOn}>{isOn ? '● ' : '○ '}</Text>
        <Text bold>{name}</Text>
        <Text dimColor>{width < HINTS_WIDTH ? '' : `  ${hint}`}</Text>
      </Box>
      <Box flexDirection="row">
        {extra}
        <Button key={key} plain onPress={press}>
          {isOn
            ? <Text color="#ffffff" backgroundColor={ON_GREEN}>{' ● On  '}</Text>
            : <Text dimColor>{' ○ Off '}</Text>}
        </Button>
      </Box>
    </Box>
  )

  const row = (name: string, list: Choice[], isOn: (c: Choice) => boolean, bg: string, press: (c: Choice) => void) => (
    <Box flexDirection="row">
      <Text dimColor>{name.padEnd(10)}</Text>
      {list.map(choice => (
        <Button key={`${name}:${choice.value}`} plain onPress={() => press(choice)}>
          {isOn(choice)
            ? <Text color="#ffffff" backgroundColor={bg}>{` ${choice.label} `}</Text>
            : <Text>{` ${choice.label} `}</Text>}
        </Button>
      ))}
    </Box>
  )

  return (
    <Box flexDirection="row" justifyContent="flex-end">
      <Box flexDirection="column" width={width} borderStyle="round" borderColor={ACCENT} paddingX={1}>
        <Box flexDirection="row" justifyContent="space-between" marginBottom={1}>
          <Text color={ACCENT} bold>{`◆  ${spaced(title)}`}</Text>
          <Box flexDirection="row">
            <Text dimColor>{effortLabel ? `${modelName(model)} · ${effortLabel}  ` : `${modelName(model)}  `}</Text>
            {/* Ours, not the engine's [-]: that one folds the band, and the footer button cannot unfold it. */}
            <Button key="close" plain dimColor onPress={() => void hide($)}>✕</Button>
          </Box>
        </Box>
        {row('MODEL', models, isModel, ACCENT, c => pickModel($, c))}
        {row('EFFORT', efforts, c => level === c.value, EFFORT_BG, c => void pickEffort($, c))}
        {heading('Settings')}
        {setting('setting:narrator', 'Narrator', 'reads each answer out loud', isNarratorOn, () => void switchNarrator($),
          <Button key="setting:narrator:replay" plain onPress={() => void replayNarrator($)}>
            <Text color={ACCENT}>{' ↻ Replay '}</Text>
          </Button>)}
        {setting('setting:remote', 'Remote Control', isRemoteOn ? 'off opens its Disconnect dialog' : 'control this session from your phone', isRemoteOn, () => switchRemoteControl($))}
      </Box>
    </Box>
  )
}

export const register: Register = (on, options) => {
  const opts = options as Options
  const title = opts.title?.trim() || 'User Tools'
  const models = choicesOf(opts.models)
  const efforts = choicesOf(opts.efforts)
  const panel: Panel = { title, models, efforts }

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'user-tools', description: `Show or hide the ${title} panel` })
    return next(e)
  })

  // The pane closed by hand hides the panel.
  on('ui.close', async ($, e, next) => {
    if (e.id === PANEL_PANE && e.origin.kind === 'person') await update($, place, () => null)
    return next(e)
  })

  on('command.run', { command: 'user-tools' }, async $ => {
    await toggle($, title)
    return { text: `${title} ${(await read($, place)) ? 'shown' : 'hidden'}.` }
  })

  // Keeps the effort row on what the session really sends, and applies the panel's own choice
  // where the engine has no /effort command.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined || e.effort === undefined) return yield* next(e)
    const override = await read($, effortOverride)
    const sent = override ?? e.effort
    if (String(sent) !== (await read($, effort))) await update($, effort, () => String(sent))
    return yield* next(override ? { ...e, effort: override as typeof e.effort } : e)
  })

  // The footer button that shows or hides the panel, after whatever is drawn there already.
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const beneath = await next(e)
    const at = await read($, place)
    const open = at === 'pane' || (at === 'band' && !isBandFolded)
    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="row">
        {beneath}
        <Text dimColor>{'  '}</Text>
        <Button key="user-tools" plain onPress={() => void toggle($, title)}>
          <Text color="#ffffff" backgroundColor={ACCENT}>{` ◆ ${title} ${open ? '▴' : '▾'} `}</Text>
        </Button>
      </Box>
    )
  })

  // The panel itself, at the right end of the band above the prompt.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.isCollapsed !== isBandFolded) {
      isBandFolded = e.props.isCollapsed
      $.ui.invalidate('ui.render') // the footer button's arrow follows
    }
    if (e.props.hasSurvey || (await read($, place)) !== 'band') return next(e)
    return renderPanel($, e, panel)
  })

  // The same panel in a pane, while the band is folded.
  on('ui.render', { component: 'Pane', requestId: PANEL_PANE }, ($, e) => renderPanel($, e, panel))
}
