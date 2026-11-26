# Changelog

## Unreleased

- ⌘+click (Mac) / Ctrl+click (Windows) now deletes instantly, like Shift+click.
- The trash button has a solid background, so the title no longer shows through it.

## 1.1.0 (2026-11-26)

- Settings page: ask before deleting, Shift+click instant delete, chat name in popup, notifications, keyboard shortcut.
- The "Deleted" notification now waits until the chat has actually left the sidebar, and warns if it hasn't.
- Instant mode falls back to the confirmation popup when the confirm button can't be identified safely.
- Keyboard support: the icon appears on focus, and `Delete` / `⌘/Ctrl+Backspace` deletes the focused chat.
- Works with Gemini in other languages: menu items are matched by test id and icon before text.
- Recovers when Gemini re-renders sidebar rows, and stops cleanly after the extension is updated.
- All text moved to `_locales/` for translation. Added icons, privacy policy and build script.

## 1.0.0 (2026-11-26)

- Trash icon on hover for each sidebar chat.
- Chat name shown in the "Delete chat?" popup, which has a red Delete button.
- Shift+click deletes without confirmation. Success and error notifications.
