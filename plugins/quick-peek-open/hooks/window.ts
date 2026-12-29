// The program that previews a path in a window of its own, by the pointer, outside the terminal:
// macOS's, run by `osascript` with what it needs in the environment (QUICK_PEEK_FILE, the path;
// QUICK_PEEK_LIFE, how many seconds at most it stays; QUICK_PEEK_HINT, the line that says what a
// click does; QUICK_PEEK_CODE, for a file of code or text, the lines it shows as JSON, an
// `Excerpt` without its source; QUICK_PEEK_BUTTONS, the buttons under it as JSON, `{ id, label }`,
// the one that copies the picture with the labels it takes then, `done` and `failed`).
// It writes `shown` once the window is up, or a line starting `error`, then every tenth of a second
// `in` with the pointer on the window, else a `.`, so the one reading it is woken to end it, and it
// ends when nobody reads. A button pressed writes `clicked <id>`, and the program ends;
// `copy` it does itself, and stays to say so on the button. The window never takes the focus: the terminal keeps it.

/**
 * The ticks the pointer has been off the path and off the window, after what the program said in
 * `text`: `in`, or a pointer on the path (`isOnPath`), starts them over; each `.` adds one, by the
 * line, as ticks a slow reader gets at once are one chunk.
 */
export const idleAfter = (idle: number, text: string, isOnPath: boolean) =>
  isOnPath || /^in$/m.test(text) ? 0 : idle + (text.match(/^\.$/gm)?.length ?? 0)

/**
 * macOS: JavaScript for Automation drawing an AppKit panel. A file of code or text shows its
 * lines, coloured, numbered, the one the path names lit; any other file its Quick Look thumbnail
 * (a video's frame, an image, a document's first page), else its icon; a folder its icon and its
 * first entries. Under it, the name, the kind, size and age as the system words them (a language's
 * name, and its lines, for code), and where it is.
 */
export const MACOS = String.raw`
ObjC.import('Cocoa')
ObjC.import('QuickLook')

// The colours of a token's kind (code.ts's Kind), on the panel's dark backdrop.
const PALETTE = { k: '569CD6', s: 'CE9178', n: 'B5CEA8', c: '6A9955', t: '4EC9B0', a: '9CDCFE', f: 'DCDCAA', '': 'D4D4D4' }

function run () {
  const env = $.NSProcessInfo.processInfo.environment
  const read = key => { const value = env.objectForKey(key); return value.isNil() ? '' : ObjC.unwrap(value) }
  const say = text => $.NSFileHandle.fileHandleWithStandardOutput.writeData($(text + '\n').dataUsingEncoding($.NSUTF8StringEncoding))
  const path = read('QUICK_PEEK_FILE')
  const files = $.NSFileManager.defaultManager
  const isFolder = Ref()
  if (!files.fileExistsAtPathIsDirectory(path, isFolder)) { say('error: not there'); return }
  const folder = !!isFolder[0]
  // An accessory app: no Dock icon, never the active one.
  $.NSApplication.sharedApplication.setActivationPolicy(1)

  const mouse = $.NSEvent.mouseLocation
  const screens = $.NSScreen.screens
  let screen = $.NSScreen.mainScreen
  for (let i = 0; i < screens.count; i++) {
    const frame = screens.objectAtIndex(i).frame
    if (mouse.x >= frame.origin.x && mouse.x < frame.origin.x + frame.size.width && mouse.y >= frame.origin.y && mouse.y < frame.origin.y + frame.size.height) screen = screens.objectAtIndex(i)
  }
  const area = screen.visibleFrame
  const scale = screen.backingScaleFactor
  const largest = Math.min(Number(read('QUICK_PEEK_SIZE')) || 360, area.size.width * 0.5, area.size.height * 0.5)

  const url = $.NSURL.fileURLWithPath(path)
  const keys = [$.NSURLLocalizedTypeDescriptionKey, $.NSURLFileSizeKey, $.NSURLContentModificationDateKey]
  const values = url.resourceValuesForKeysError($(keys), $())
  const value = key => (values.isNil() ? $() : values.objectForKey(key))

  // The picture: a text file's lines; else Quick Look's thumbnail; else the icon Finder shows.
  const code = read('QUICK_PEEK_CODE') ? JSON.parse(read('QUICK_PEEK_CODE')) : undefined
  let image = $()
  let width = 0
  let height = 0
  let lines = []
  const inset = 8
  if (code) {
    const mono = $.NSFont.monospacedSystemFontOfSizeWeight(11, 0)
    const inks = {}
    for (const kind in PALETTE) {
      const hex = PALETTE[kind]
      inks[kind] = $.NSColor.colorWithSRGBRedGreenBlueAlpha(parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255, 1)
    }
    const gutter = String(code.first + code.lines.length - 1).length
    // A line wider than the plate ends in an ellipsis, its letters not drawn closer: the columns stay.
    const cut = $.NSMutableParagraphStyle.alloc.init
    cut.lineBreakMode = 4
    cut.allowsDefaultTighteningForTruncation = false
    lines = code.lines.map((tokens, i) => {
      // JXA bridges no initWithString: here: the text is appended, then each piece coloured.
      const text = $.NSMutableAttributedString.alloc.init
      const add = (piece, ink) => {
        const at = text.length
        text.mutableString.appendString($(piece))
        text.addAttributeValueRange($.NSForegroundColorAttributeName, ink, $.NSMakeRange(at, piece.length))
      }
      add(String(code.first + i).padStart(gutter) + '  ', $.NSColor.tertiaryLabelColor)
      for (const [kind, piece] of tokens) add(piece, inks[kind] || inks[''])
      if (tokens.length === 0) add(' ', inks[''])
      text.addAttributeValueRange($.NSFontAttributeName, mono, $.NSMakeRange(0, text.length))
      text.addAttributeValueRange($.NSParagraphStyleAttributeName, cut, $.NSMakeRange(0, text.length))
      const field = $.NSTextField.labelWithAttributedString(text)
      field.maximumNumberOfLines = 1
      if (code.first + i === code.mark) {
        field.drawsBackground = true
        field.backgroundColor = $.NSColor.colorWithWhiteAlpha(1, 0.12)
      }
      return field
    })
    const widest = lines.reduce((most, field) => Math.max(most, field.sizeThatFits($.NSMakeSize(10000, 100)).width), 0)
    width = Math.round(Math.min(Math.max(widest + inset * 2, 280), largest * 1.6))
    height = lines.reduce((sum, field) => sum + Math.ceil(field.sizeThatFits($.NSMakeSize(10000, 100)).height), 0) + inset * 2
  }
  if (!folder && !code) {
    const thumbnail = $.QLThumbnailImageCreate($.kCFAllocatorDefault, url, $.CGSizeMake(largest * scale, largest * scale), $())
    if (thumbnail && !(thumbnail.isNil && thumbnail.isNil())) {
      image = $.NSImage.alloc.initWithCGImageSize(thumbnail, $.NSZeroSize)
      width = image.size.width / scale
      height = image.size.height / scale
    }
  }
  if (!code && (image.isNil() || width === 0)) {
    image = $.NSWorkspace.sharedWorkspace.iconForFile(path)
    width = height = folder ? 64 : 128
    image.size = $.NSMakeSize(width, height)
  }

  // The lines under it.
  const name = ObjC.unwrap(files.displayNameAtPath(path))
  const details = []
  // A language's name over the system's kind, which may be another's (a .ts is a video's to it).
  const kind = value($.NSURLLocalizedTypeDescriptionKey)
  if (code) details.push(code.language)
  else if (!kind.isNil()) details.push(ObjC.unwrap(kind))
  let entries = []
  if (folder) {
    const listed = files.contentsOfDirectoryAtPathError(path, $())
    if (!listed.isNil()) {
      entries = ObjC.unwrap(listed.sortedArrayUsingSelector('localizedStandardCompare:')).map(entry => ObjC.unwrap(entry)).filter(entry => !entry.startsWith('.'))
      details.push(entries.length === 1 ? '1 item' : entries.length + ' items')
    }
  } else {
    const size = value($.NSURLFileSizeKey)
    if (!size.isNil()) details.push(ObjC.unwrap($.NSByteCountFormatter.stringFromByteCountCountStyle(size.longLongValue, 0)))
    if (code) details.push(code.count === 1 ? '1 line' : code.count + ' lines')
  }
  const modified = value($.NSURLContentModificationDateKey)
  if (!modified.isNil()) {
    const ago = $.NSRelativeDateTimeFormatter.alloc.init
    details.push(ObjC.unwrap(ago.localizedStringForDateRelativeToDate(modified, $.NSDate.date)))
  }
  const home = ObjC.unwrap($.NSHomeDirectory())
  let where = ObjC.unwrap($(path).stringByDeletingLastPathComponent)
  if (where === home || where.startsWith(home + '/')) where = '~' + where.slice(home.length)

  const pad = 12
  const gap = 18
  const inner = Math.max(width, 280)
  const label = (text, font, color, lines) => {
    const field = $.NSTextField.labelWithString($(text))
    field.font = font
    field.textColor = color
    field.lineBreakMode = lines > 1 ? 0 : 5
    if (lines > 1) field.maximumNumberOfLines = lines
    field.preferredMaxLayoutWidth = inner
    const fit = field.sizeThatFits($.NSMakeSize(inner, 1000))
    field.frame = $.NSMakeRect(0, 0, inner, Math.ceil(fit.height))
    return field
  }
  const rows = []
  rows.push(label(name, $.NSFont.boldSystemFontOfSize(13), $.NSColor.labelColor, 2))
  if (details.length > 0) rows.push(label(details.join(' · '), $.NSFont.systemFontOfSize(11), $.NSColor.secondaryLabelColor, 1))
  if (folder && entries.length > 0) {
    const shown = entries.slice(0, 10).map(entry => {
      const inside = Ref()
      files.fileExistsAtPathIsDirectory(path + '/' + entry, inside)
      return entry + (inside[0] ? '/' : '')
    })
    if (entries.length > shown.length) shown.push('…')
    rows.push(label(shown.join('\n'), $.NSFont.monospacedSystemFontOfSizeWeight(11, 0), $.NSColor.secondaryLabelColor, shown.length))
  }
  rows.push(label(where, $.NSFont.systemFontOfSize(11), $.NSColor.tertiaryLabelColor, 1))
  const hint = read('QUICK_PEEK_HINT')
  if (hint) rows.push(label(hint, $.NSFont.systemFontOfSize(10), $.NSColor.tertiaryLabelColor, 1))
  const buttons = read('QUICK_PEEK_BUTTONS') ? JSON.parse(read('QUICK_PEEK_BUTTONS')) : []
  // Puts the picture on the pasteboard at its full size, not the thumbnail, as PNG, which every app
  // pastes: a PNG's own bytes, any other format drawn again, turned the way its EXIF says.
  const copy = () => {
    let png = $.NSData.dataWithContentsOfFile(path)
    if (png.isNil() || png.length < 4) return false
    const isPng = ObjC.unwrap(png.subdataWithRange($.NSMakeRange(0, 4)).base64EncodedStringWithOptions(0)) === 'iVBORw=='
    // Decoded before the pasteboard is cleared, a PNG too: a broken file leaves what was on it.
    const whole = $.NSImage.alloc.initWithData(png)
    if (whole.isNil()) return false
    const pixels = whole.TIFFRepresentation
    if (pixels.isNil()) return false
    if (!isPng) {
      const bitmap = $.NSBitmapImageRep.imageRepWithData(pixels)
      if (bitmap.isNil()) return false
      png = bitmap.representationUsingTypeProperties(4, $({}))
      if (png.isNil()) return false
    }
    const board = $.NSPasteboard.generalPasteboard
    board.clearContents
    return !!board.setDataForType(png, 'public.png')
  }
  const buttonHeight = 26
  const bar = buttons.length > 0 ? buttonHeight + 10 : 0

  const spacing = 3
  const texts = rows.reduce((sum, row) => sum + row.frame.size.height, 0) + spacing * (rows.length - 1)
  const outer = { width: inner + pad * 2, height: pad + bar + height + 10 + texts + pad }
  const top = area.origin.y + area.size.height
  const right = area.origin.x + area.size.width
  // Above the pointer and to its right; under it, or to its left, where there is no room: never
  // over the pointer, which stays on the terminal.
  let x = mouse.x + gap
  let y = mouse.y + gap
  if (y + outer.height > top) y = mouse.y - gap - outer.height
  if (x + outer.width > right) x = mouse.x - gap - outer.width
  x = Math.max(area.origin.x, Math.min(x, right - outer.width))
  y = Math.max(area.origin.y, Math.min(y, top - outer.height))

  // Borderless and non-activating; over every app window, on every space, full-screen ones too.
  const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(x, y, outer.width, outer.height), 128, 2, false)
  panel.level = 25
  panel.ignoresMouseEvents = buttons.length === 0
  panel.hasShadow = true
  panel.opaque = false
  panel.backgroundColor = $.NSColor.clearColor
  panel.collectionBehavior = 1 | 16 | 256
  panel.appearance = $.NSAppearance.appearanceNamed('NSAppearanceNameVibrantDark')
  const backdrop = $.NSVisualEffectView.alloc.initWithFrame($.NSMakeRect(0, 0, outer.width, outer.height))
  backdrop.material = 13
  backdrop.state = 1
  backdrop.wantsLayer = true
  backdrop.layer.cornerRadius = 10
  backdrop.layer.masksToBounds = true
  // AppKit counts from the bottom: the buttons first, the lines, the picture over them. A button is
  // a box the loop below hits by hand: an NSButton needs a target, and JXA gives it none here.
  const IDLE = $.NSColor.colorWithWhiteAlpha(1, 0.12)
  const HOT = $.NSColor.colorWithWhiteAlpha(1, 0.28)
  // Each as wide as the widest label it takes, in a row from the left.
  let left = pad
  const hits = buttons.map(button => {
    const text = $.NSTextField.labelWithString($(button.label))
    text.font = $.NSFont.systemFontOfSize(12)
    text.textColor = $.NSColor.labelColor
    const fit = text.sizeThatFits($.NSMakeSize(10000, 100))
    for (const other of [button.done, button.failed]) {
      if (!other) continue
      text.stringValue = other
      fit.width = Math.max(fit.width, text.sizeThatFits($.NSMakeSize(10000, 100)).width)
    }
    text.stringValue = button.label
    // The label is placed, not aligned: the number of a centred text is another on Apple silicon.
    const labelWidth = Math.ceil(fit.width)
    const buttonWidth = labelWidth + 20
    const box = $.NSBox.alloc.initWithFrame($.NSMakeRect(left, pad, buttonWidth, buttonHeight))
    box.boxType = 4
    box.titlePosition = 0
    box.borderWidth = 0
    box.cornerRadius = 6
    box.fillColor = IDLE
    box.contentViewMargins = $.NSMakeSize(0, 0)
    const tall = Math.ceil(fit.height)
    text.frame = $.NSMakeRect(10, Math.floor((buttonHeight - tall) / 2), labelWidth, tall)
    box.addSubview(text)
    backdrop.addSubview(box)
    const hit = { ...button, box, text, x: x + left, y: y + pad, width: buttonWidth, height: buttonHeight }
    left += buttonWidth + 8
    return hit
  })
  let at = pad + bar
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]
    row.frame = $.NSMakeRect(pad, at, inner, row.frame.size.height)
    backdrop.addSubview(row)
    at += row.frame.size.height + spacing
  }
  at += 10 - spacing
  const frame = $.NSMakeRect(pad + Math.round((inner - width) / 2), at, width, height)
  if (code) {
    // The lines on a darker plate, top first, each cut where the plate ends. A custom box paints
    // it: a layer's colour, a CGColor, crashes JXA.
    const plate = $.NSBox.alloc.initWithFrame(frame)
    plate.boxType = 4
    plate.titlePosition = 0
    plate.borderWidth = 0
    plate.cornerRadius = 6
    plate.fillColor = $.NSColor.colorWithWhiteAlpha(0, 0.3)
    plate.contentViewMargins = $.NSMakeSize(0, 0)
    let top = height - inset
    for (const field of lines) {
      const tall = Math.ceil(field.sizeThatFits($.NSMakeSize(10000, 100)).height)
      top -= tall
      field.frame = $.NSMakeRect(inset, top, width - inset * 2, tall)
      plate.addSubview(field)
    }
    backdrop.addSubview(plate)
  } else {
    const view = $.NSImageView.alloc.initWithFrame(frame)
    view.image = image
    view.imageScaling = 3
    backdrop.addSubview(view)
  }
  panel.contentView = backdrop
  if (read('QUICK_PEEK_DRY') === '1') { say('dry ' + Math.round(outer.width) + 'x' + Math.round(outer.height) + ' ' + rows.length + ' rows ' + hits.length + ' buttons'); return }
  panel.orderFrontRegardless
  say('shown')
  // A pointer that leaves the terminal says nothing to it: the window also ends when another app
  // comes to the front, or the pointer goes off both the path and the window, with what lies
  // between them, the way from one to the other.
  const app = $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier
  const end = Date.now() + (Number(read('QUICK_PEEK_LIFE')) || 60) * 1000
  const within = (spot, box) => spot.x >= box.x && spot.x < box.x + box.width && spot.y >= box.y && spot.y < box.y + box.height
  const slack = 30
  const reach = { x: Math.min(x, mouse.x) - slack, y: Math.min(y, mouse.y) - slack }
  reach.width = Math.max(x + outer.width, mouse.x) + slack - reach.x
  reach.height = Math.max(y + outer.height, mouse.y) + slack - reach.y
  const whole = { x, y, width: outer.width, height: outer.height }
  // Never finishLaunching: it makes this program the active app, and the terminal loses the focus.
  const application = $.NSApplication.sharedApplication
  let lit
  let pressed
  let said = 0
  while (Date.now() < end) {
    const event = application.nextEventMatchingMaskUntilDateInModeDequeue(0xFFFFFFFF, $.NSDate.dateWithTimeIntervalSinceNow(0.05), $.NSDefaultRunLoopMode, true)
    const spot = $.NSEvent.mouseLocation
    const hit = hits.find(button => within(spot, button))
    if (hit !== lit) {
      if (lit) lit.box.fillColor = IDLE
      if (hit) hit.box.fillColor = HOT
      lit = hit
    }
    // JXA bridges an event's type as a string.
    const type = event.isNil() ? 0 : Number(event.type)
    if (type === 1) pressed = hit
    else if (type === 2) {
      if (hit && hit === pressed && hit.id === 'copy') {
        const isCopied = copy()
        hit.text.stringValue = isCopied ? hit.done : hit.failed
        say(isCopied ? 'copied' : 'not copied')
      } else if (hit && hit === pressed) {
        say('clicked ' + hit.id)
        return
      }
      pressed = undefined
    } else if (type !== 0) application.sendEvent(event)
    if (!within(spot, reach) || $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier !== app) return
    if (Date.now() - said >= 100) {
      said = Date.now()
      say(within(spot, whole) ? 'in' : '.')
    }
  }
}
`
