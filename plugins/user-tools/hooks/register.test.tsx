// Mod tests, run against the engine itself: `claude plugin test .`
import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const BAND = {
  plugin: 'user-tools',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 19 },
    view: {},
  },
} as const

const PANE = {
  plugin: 'user-tools',
  component: 'Pane',
  requestId: 'user-tools',
  props: {
    title: 'User Tools',
    isFocused: false,
    bodyColumns: 54,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const TOGGLE = {
  command: 'user-tools',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 100 },
} as const

/** What sits beneath the mod: the commands it runs and the effort each request sends. */
function world (on: On, commands: (string | { name: string, description: string })[] = ['model', 'effort']) {
  const ran: string[] = []
  const efforts: unknown[] = []
  on('command.list', () => ({ value: commands.map(c => typeof c === 'string' ? { name: c } : c) as never }))
  on('command.run', ($, e) => {
    ran.push(`/${e.command} ${e.args}`)
    return { text: '' }
  })
  on('session.model', () => ({ value: 'claude-sonnet-5-6' }))
  on('ui.toast', () => ({ value: undefined }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 1 }))
  on('ui.render', ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box key="engine" />
  })
  on('turn.step', async function* ($, e) {
    efforts.push(e.effort)
    return { turnId: e.turnId, index: e.index, answer: 'ok', toolUses: [] } as never
  })
  return { ran, efforts }
}

test('the panel shows only once /user-tools opens it', async ($, on) => {
  world(on)
  const closed = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await closed.find({ type: 'Text', text: /MODEL/ })).toBeUndefined()
  await closed.unmount()
  await $.command.run(TOGGLE)
  const open = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await open.find({ type: 'Text', text: /^Sonnet 5\.6 +$/ })).toBeDefined()
  expect(await open.find({ type: 'Text', text: /^ Sonnet $/ })).toBeDefined()
  await open.unmount()
})

test('a click on a model or an effort runs /model or /effort', async ($, on) => {
  const w = world(on)
  await $.command.run(TOGGLE)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    await ui.press({ key: 'MODEL:opus' })
    await ui.press({ key: 'EFFORT:xhigh' })
    await ui.unmount()
  }
  expect(w.ran).toEqual(['/model opus', '/effort xhigh', '/model opus', '/effort xhigh'])
})

test('without /effort the chosen effort is sent on each main request', async ($, on) => {
  const w = world(on, ['model'])
  await $.command.run(TOGGLE)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'EFFORT:max' })
  await ui.unmount()
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-sonnet-5-6', effort: 'low', messageCount: 1 })) void _
  expect(w.efforts).toEqual(['max'])
})

test('the narrator row switches the narrator mod through /narrator', async ($, on) => {
  const w = world(on)
  await $.command.run(TOGGLE)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'setting:narrator' })
  await ui.unmount()
  expect(w.ran).toContain('/narrator on')
})

test('the narrator row replays the last narration through /narrator again', async ($, on) => {
  const w = world(on)
  await $.command.run(TOGGLE)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'setting:narrator:replay' })
  await ui.unmount()
  expect(w.ran).toContain('/narrator again')
})

test('the Remote Control row runs /remote-control and follows its state', async ($, on) => {
  const w = world(on, ['model', 'effort', { name: 'remote-control', description: 'Disconnect Remote Control' }])
  await $.command.run(TOGGLE)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /off opens its Disconnect dialog/ })).toBeDefined()
  await ui.press({ key: 'setting:remote' })
  await ui.unmount()
  expect(w.ran.map(r => r.trim())).toContain('/remote-control')
})

test('the ✕ in the panel hides it', async ($, on) => {
  world(on)
  await $.command.run(TOGGLE)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'close' })
  await ui.unmount()
  const after = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await after.find({ type: 'Text', text: /MODEL/ })).toBeUndefined()
  await after.unmount()
})

test('while the band is folded the panel opens in a pane', async ($, on) => {
  world(on)
  const panes: string[] = []
  on('ui.open', ($, e) => {
    panes.push(`open ${e.id}`)
    return { value: { isPlaced: true } }
  })
  on('ui.close', ($, e) => {
    panes.push(`close ${e.id}`)
    return { value: undefined }
  })
  // Shown in the band, then folded away: the next toggle brings it back instead of hiding it.
  await $.command.run(TOGGLE)
  const band = await $.ui.mount({ ...BAND, props: { ...BAND.props, isCollapsed: true }, surface: 'terminal' })
  await $.command.run(TOGGLE)
  expect(panes).toEqual(['open user-tools'])
  expect(await band.find({ type: 'Text', text: /MODEL/ })).toBeUndefined()

  const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await pane.find({ type: 'Text', text: /MODEL/ })).toBeDefined()
  await pane.press({ key: 'close' })
  await pane.unmount()
  await band.unmount()
  expect(panes).toEqual(['open user-tools', 'close user-tools'])
})
