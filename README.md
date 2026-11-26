# Quick Delete for Gemini

A Chrome extension that adds a **trash icon** to every chat in Gemini's sidebar. Hover over a chat, click the icon, and it's gone. You no longer need to open the ⋮ menu first.

## Features

- **Delete from the sidebar.** The icon appears only on the chat you hover over or focus with the keyboard.
- **Know what you're deleting.** The "Delete chat?" popup shows the chat's name, and its Delete button is red.
- **Instant delete.** ⌘+click (Mac), Ctrl+click (Windows) or Shift+click skips the popup. You can also turn the popup off completely in Settings.
- **Keyboard shortcut.** Press `Delete` or `⌘/Ctrl+Backspace` while a sidebar chat has keyboard focus.
- **Accurate feedback.** The "Deleted" notification appears only after the chat actually leaves the sidebar. If Gemini doesn't confirm the deletion, you get a warning instead.
- **Safe fallback.** If instant mode can't recognise Gemini's confirm button, it shows the popup and lets you confirm. It never guesses.
- Works in light and dark mode, respects "reduce motion", and adapts to Gemini in other languages.

## How it works

The extension runs Gemini's own flow for you (⋮ → Delete → confirm), hiding the menu while it works. It calls no private Gemini APIs and makes no network requests. If Gemini changes its layout, the worst outcome is an error notification, and you can still use the ⋮ menu as usual.

## Install (development)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Refresh gemini.google.com.

Settings: right-click the extension icon → **Options**, or click **Details → Extension options** on `chrome://extensions`.

## Settings

| Setting | Default | What it does |
|---|---|---|
| Ask before deleting | On | Shows Gemini's "Delete chat?" popup |
| ⌘/Ctrl+click or Shift+click deletes instantly | On | Modifier+click skips the popup |
| Show the chat name in the popup | On | Replaces Gemini's generic warning with the chat's name |
| Show notifications | On | Success notification after each delete (errors always show) |
| Keyboard shortcut | On | `Delete` / `⌘/Ctrl+Backspace` on a focused chat |

Settings sync across your Chrome browsers via `chrome.storage.sync`.

## Project layout

```
manifest.json            Extension manifest (MV3)
_locales/en/             All user-facing text (add folders to translate)
icons/                   Toolbar and store icons
src/shared/settings.js   Settings defaults, storage, i18n helper
src/content/             Script and styles injected into gemini.google.com
src/options/             Settings page
scripts/build.sh         Creates the Web Store zip in dist/
scripts/make_icons.py    Regenerates icons (needs Pillow)
```

## Release

1. Bump `version` in `manifest.json` and add an entry to `CHANGELOG.md`.
2. Run `./scripts/build.sh`. It produces `dist/quick-delete-for-gemini-v<version>.zip`.
3. Upload the zip in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
   - **Permission justifications:** `storage` saves settings. The host access to `gemini.google.com` is needed to add the delete icon there.
   - **Privacy policy:** host `PRIVACY.md` publicly (for example on GitHub Pages) and link to it.
   - **Single purpose:** "Adds a one-click delete button to chats in Gemini's sidebar."

## Troubleshooting

- **No trash icon:** reload the extension, then refresh the Gemini tab.
- **"Couldn't delete this chat" notification:** Gemini has probably changed its layout. Open DevTools and run `chrome.storage.sync.set({debug: true})` from the extension's options page console to get detailed logs. The selectors to update are at the top of `src/content/content.js` (`SEL`).

## Disclaimer

Not affiliated with, endorsed by, or sponsored by Google. "Gemini" is a trademark of Google LLC and is used only to describe what this extension works with.
