/**
 * Shared settings helper, loaded by both the content script and the options page.
 * Settings live in chrome.storage.sync so they follow the user across browsers.
 */
(() => {
  'use strict';

  const DEFAULTS = Object.freeze({
    confirmBeforeDelete: true, // show Gemini's "Delete chat?" popup
    shiftSkipsConfirm: true, // Shift+click deletes without the popup
    showChatNameInDialog: true, // put the chat title in the popup
    showToasts: true, // success / error notifications
    keyboardShortcut: true, // Delete or Cmd/Ctrl+Backspace on a focused chat
    debug: false, // verbose console logging (not exposed in the UI)
  });

  /** True while this script's extension context is still alive (false after an update/reload). */
  const alive = () => {
    try {
      return !!chrome.runtime?.id;
    } catch {
      return false;
    }
  };

  async function load() {
    if (!alive()) return { ...DEFAULTS };
    try {
      return { ...DEFAULTS, ...(await chrome.storage.sync.get(DEFAULTS)) };
    } catch {
      return { ...DEFAULTS };
    }
  }

  async function save(patch) {
    if (!alive()) return;
    await chrome.storage.sync.set(patch);
  }

  /** Calls cb(patch) with only the changed keys whenever settings change. */
  function onChange(cb) {
    if (!alive()) return;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      const patch = {};
      for (const [key, { newValue }] of Object.entries(changes)) {
        if (key in DEFAULTS) patch[key] = newValue ?? DEFAULTS[key];
      }
      if (Object.keys(patch).length) cb(patch);
    });
  }

  /** chrome.i18n.getMessage with a safe fallback. */
  function t(key, subs) {
    try {
      return chrome.i18n.getMessage(key, subs) || key;
    } catch {
      return key;
    }
  }

  globalThis.GQD = Object.freeze({ DEFAULTS, load, save, onChange, t, alive });
})();
