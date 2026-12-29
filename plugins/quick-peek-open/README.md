# Quick Peek Open

[Quick Peek](https://github.com/midudev/better-claude/tree/main/plugins/quick-peek) (MIT, Miguel Ángel Durán), with buttons on its preview: hover a path in Claude's replies, and the window by the pointer lets you open it.

- **VS Code**: every file and folder. A file opens at the line the path names, by the `vscode://file` URL, so it needs no `code` in the PATH.
- **Carpeta**: every file. Finder opens the folder that holds it, the file selected.

- **Copiar**: every picture (PNG, JPEG, GIF, WebP, HEIC, TIFF, BMP). The picture goes to the clipboard at its full size, as PNG, ready to paste in a chat, a ticket or a prompt; the button says **Copiado** and the window stays. A GIF copies its first frame.

Why **Copiar**: Claude saves the screenshots of its tests in a temp folder and names their path. The preview shows them, but to paste one elsewhere you had to open the file and copy it there.

The window waits 0.6 s for the pointer on its way from the path, and stays while the pointer is on it. It never takes the focus: the terminal keeps it. A click on the path still shows it in Finder, an Option-click opens it.

Only on macOS, in the window: the one-line card of other systems has no buttons. Hovering needs Claude Code's fullscreen interface (`"tui": "fullscreen"`).

MIT.
