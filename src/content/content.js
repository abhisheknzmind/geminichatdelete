/**
 * Quick Delete for Gemini: content script.
 *
 * Adds a trash icon to each chat in Gemini's sidebar. Clicking it performs
 * Gemini's own UI flow (⋮ menu → Delete → confirm) so deletion goes through
 * Gemini itself; no private APIs are called.
 */
(() => {
  'use strict';

  if (window.__gqdLoaded) return; // guard against double injection
  window.__gqdLoaded = true;

  const { DEFAULTS, load, onChange, t, alive } = globalThis.GQD;
  let settings = { ...DEFAULTS };

  const log = (...args) => settings.debug && console.debug('[Quick Delete]', ...args);
  const warn = (...args) => console.warn('[Quick Delete]', ...args);

  // ---------------------------------------------------------------------------
  // Selectors. Gemini changes its markup now and then, so each lookup has fallbacks.
  // ---------------------------------------------------------------------------
  const SEL = {
    sidebar: 'nav, side-navigation, bard-sidenav, mat-sidenav, conversations-list, [role="navigation"]',
    convo: [
      '[data-test-id="conversation"]',
      'a[href^="/app/"]',
      'a[href*="gemini.google.com/app/"]',
      '.conversation',
    ].join(','),
    menuBtn: [
      'button[data-test-id="actions-menu-button"]',
      'button[aria-label*="more" i]',
      'button[aria-label*="options" i]',
      'button[aria-haspopup="menu"]',
      'button[aria-haspopup="true"]',
    ].join(','),
    title: '.conversation-title, [data-test-id="conversation-title"]',
    menuItems: '.cdk-overlay-container [role="menuitem"], .cdk-overlay-container button',
    dialog: 'mat-dialog-container, [role="dialog"], [role="alertdialog"]',
    dialogTitle: 'h1, h2, h3, [mat-dialog-title], .mat-mdc-dialog-title, .mat-dialog-title',
    dialogContent: 'mat-dialog-content, .mat-mdc-dialog-content, .mat-dialog-content',
    backdrop: '.cdk-overlay-backdrop',
  };

  // "Delete" in common Gemini UI languages, used only as a text fallback.
  const DELETE_WORDS = [
    'delete', 'löschen', 'supprimer', 'eliminar', 'excluir', 'elimina', 'verwijderen',
    'usuń', 'sil', 'удалить', 'видалити', 'हटाएं', 'हटाएँ', 'मिटाएं', '削除', '삭제', '删除', '刪除',
  ];

  const TRASH_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 21q-.825 0-1.412-.587Q5 19.825 5 19V6H4V4h5V3h6v1h5v2h-1v13q0 .825-.587 1.413Q17.825 21 17 21Zm10-15H7v13h10ZM9 17h2V8H9Zm4 0h2V8h-2ZM7 6v13Z"/></svg>';

  const TIMEOUT = { menuButton: 1500, menuItem: 2000, dialog: 3000, removal: 6000 };

  // ---------------------------------------------------------------------------
  // Small DOM helpers
  // ---------------------------------------------------------------------------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** Polls until fn() returns something truthy, or resolves null on timeout. */
  async function waitFor(fn, timeout, interval = 50) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(interval);
    }
    return null;
  }

  const isVisible = (el) => !!el && el.isConnected && el.getClientRects().length > 0;
  const textOf = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
  // Matches "delete", "delete delete" (icon ligature + label), "delete削除"; not words that merely end in "sil".
  const hasDeleteWord = (s) =>
    DELETE_WORDS.some(
      (w) => s === w || s.endsWith(' ' + w) || s.endsWith('delete' + w) || (!/^[a-z]+$/.test(w) && s.endsWith(w))
    );
  const isInSidebar = (el) => !!el.closest(SEL.sidebar);
  const shortTitle = (s) => (s.length > 48 ? s.slice(0, 47) + '…' : s);

  function dispatchHover(el) {
    const opts = { bubbles: true, cancelable: true, view: window };
    for (const type of ['pointerover', 'pointerenter', 'mouseover', 'mouseenter']) {
      el.dispatchEvent(new MouseEvent(type, opts));
    }
  }

  function closeOverlays() {
    document.querySelector(SEL.backdrop)?.click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
  }

  // ---------------------------------------------------------------------------
  // Sidebar rows
  // ---------------------------------------------------------------------------
  /** Number of chats inside el. Counted per selector, since one chat can match several. */
  function countConvos(el) {
    return Math.max(
      el.querySelectorAll('[data-test-id="conversation"]').length,
      el.querySelectorAll('a[href*="/app/"]').length
    );
  }

  /**
   * The row is the smallest ancestor of the chat link that also contains the ⋮
   * button, and never one that holds more than one chat.
   */
  function findRow(convo) {
    let el = convo;
    let lastSingle = convo;
    for (let i = 0; i < 5 && el && el !== document.body; i++) {
      if (el !== convo && countConvos(el) > 1) break;
      lastSingle = el;
      if (el.querySelector(SEL.menuBtn)) return el;
      el = el.parentElement;
    }
    return lastSingle; // ⋮ may only render on hover
  }

  function getTitleEl(convo) {
    const explicit = convo.querySelector(SEL.title);
    if (explicit) return explicit;
    let el = convo;
    while (el.children.length === 1 && textOf(el.children[0]) === textOf(el)) el = el.children[0];
    return el;
  }

  function getTitle(convo) {
    return (getTitleEl(convo).textContent || '')
      .replace(/more_vert|more_horiz/g, '') // Material icon ligature text
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getChatPath(convo) {
    const a = convo.matches('a[href]') ? convo : convo.querySelector('a[href]') || convo.closest('a[href]');
    if (!a) return null;
    try {
      return new URL(a.getAttribute('href'), location.origin).pathname;
    } catch {
      return null;
    }
  }

  /** Whether the chat still appears in the sidebar. */
  function chatStillListed(ctx) {
    if (ctx.path) {
      return [...document.querySelectorAll('a[href]')].some((a) => {
        if (!isInSidebar(a)) return false;
        try {
          return new URL(a.getAttribute('href'), location.origin).pathname === ctx.path;
        } catch {
          return false;
        }
      });
    }
    return ctx.row.isConnected;
  }

  const isOpaque = (color) => {
    const m = color.match(/rgba?\(([^)]+)\)/);
    if (!m) return false;
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    return parts.length < 4 || parseFloat(parts[3]) > 0;
  };

  /**
   * Gives the button a solid background matching whatever is painted behind it
   * (the row's hover highlight, or the sidebar), so it cleanly covers the title.
   */
  function paintBackground(ctx) {
    const r = ctx.btn.getBoundingClientRect();
    if (!r.width) return;
    let color = null;
    for (const el of document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)) {
      if (el === ctx.btn || ctx.btn.contains(el)) continue;
      const bg = getComputedStyle(el).backgroundColor;
      if (isOpaque(bg)) {
        color = bg;
        break;
      }
    }
    ctx.btn.style.setProperty('--gqd-row-bg', color || getComputedStyle(document.body).backgroundColor);
  }

  function updateTooltip(ctx) {
    const title = getTitle(ctx.convo);
    const hint = !settings.confirmBeforeDelete
      ? t('tooltipInstant')
      : settings.shiftSkipsConfirm
        ? t('tooltipShiftHint')
        : '';
    ctx.btn.title = [t('tooltipDelete', [title]), hint].filter(Boolean).join('\n');
    ctx.btn.setAttribute('aria-label', t('ariaDelete', [title]));
  }

  // ---------------------------------------------------------------------------
  // Gemini's menu and dialog
  // ---------------------------------------------------------------------------
  function findMenuButton(row) {
    return [...row.querySelectorAll(SEL.menuBtn)].find((b) => !b.classList.contains('gqd-btn')) || null;
  }

  function isDeleteMenuItem(item) {
    if (item.matches('[data-test-id="delete-button"]')) return true;
    const icon = item.querySelector('mat-icon, [fonticon], [data-mat-icon-name]');
    if (icon) {
      const name = icon.getAttribute('fonticon') || icon.getAttribute('data-mat-icon-name') || textOf(icon);
      if (name === 'delete' || name === 'delete_outline') return true;
    }
    return hasDeleteWord(textOf(item));
  }

  function findDeleteMenuItem() {
    const direct = document.querySelector('[data-test-id="delete-button"]');
    if (isVisible(direct)) return direct;
    return [...document.querySelectorAll(SEL.menuItems)].find((it) => isVisible(it) && isDeleteMenuItem(it)) || null;
  }

  const visibleDialogs = () => [...document.querySelectorAll(SEL.dialog)].filter(isVisible);

  /** Gemini's confirm button. Only strict matches, because we may click it automatically. */
  function findConfirmButton(dialog) {
    // Search the dialog and the overlay it lives in: Gemini may nest the
    // buttons outside the element we matched as "the dialog".
    const scopes = [dialog, dialog.closest('.cdk-overlay-pane'), document.querySelector('.cdk-overlay-container')];
    for (const scope of scopes) {
      if (!scope) continue;
      const direct = scope.querySelector('[data-test-id="confirm-button"]');
      if (isVisible(direct)) return direct;
      const match = [...scope.querySelectorAll('button, [role="button"]')].find(
        (b) => isVisible(b) && !b.disabled && hasDeleteWord(textOf(b))
      );
      if (match) return match;
    }
    return null;
  }

  /** Red styling set inline with !important, so Gemini's own styles can't override it. */
  function styleDanger(btn) {
    btn.classList.add('gqd-danger');
    btn.style.setProperty('background-color', 'var(--gqd-danger)', 'important');
    btn.style.setProperty('color', '#fff', 'important');
  }

  /**
   * While the popup is open, keeps the live Delete button red and listens for a
   * click on it. Gemini can replace the button after it first renders.
   */
  function watchDialog(dialog, onConfirm) {
    const seen = new WeakSet();
    let confirmed = false;
    let focused = false;
    const tick = () => {
      if (!isVisible(dialog)) return clearInterval(timer);
      const btn = findConfirmButton(dialog);
      if (!btn || seen.has(btn)) return;
      seen.add(btn);
      styleDanger(btn);
      btn.addEventListener('click', () => {
        if (confirmed) return;
        confirmed = true;
        onConfirm();
      });
      if (!focused) {
        btn.focus({ preventScroll: true });
        focused = true;
      }
    };
    const timer = setInterval(tick, 100);
    setTimeout(() => clearInterval(timer), 60000);
    tick();
  }

  /** Replaces Gemini's generic warning text with the chat's name. */
  function annotateDialog(dialog, title) {
    if (!title || dialog.querySelector('.gqd-dialog-title')) return;
    const box = document.createElement('div');
    box.className = 'gqd-dialog-title';
    const name = document.createElement('div');
    name.className = 'gqd-dialog-name';
    name.textContent = title;
    name.title = title;
    box.append(name);

    const content = dialog.querySelector(SEL.dialogContent);
    const heading = dialog.querySelector(SEL.dialogTitle);
    if (content) {
      content.before(box);
      content.style.display = 'none';
    } else if (heading) {
      heading.after(box);
    } else {
      (dialog.firstElementChild || dialog).prepend(box);
    }
  }

  // ---------------------------------------------------------------------------
  // Toasts
  // ---------------------------------------------------------------------------
  let toastHost = null;

  function toast(message, type = 'success') {
    if (!settings.showToasts && type === 'success') return; // errors always show
    if (!toastHost?.isConnected) {
      toastHost = document.createElement('div');
      toastHost.className = 'gqd-toast-host';
      toastHost.setAttribute('role', 'status');
      toastHost.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastHost);
    }
    const el = document.createElement('div');
    el.className = `gqd-toast gqd-toast-${type}`;
    const icon = document.createElement('span');
    icon.className = 'gqd-toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = type === 'success' ? '✓' : type === 'info' ? 'i' : '!';
    const text = document.createElement('span');
    text.textContent = message;
    el.append(icon, text);
    toastHost.appendChild(el);

    while (toastHost.children.length > 3) toastHost.firstElementChild.remove();
    requestAnimationFrame(() => el.classList.add('gqd-show'));
    setTimeout(() => {
      el.classList.remove('gqd-show');
      setTimeout(() => el.remove(), 250);
    }, type === 'success' ? 2800 : 5500);
  }

  // ---------------------------------------------------------------------------
  // Delete flow
  // ---------------------------------------------------------------------------
  let busy = false;

  const setPageState = (cls, on) => document.documentElement.classList.toggle(cls, on);

  /** After the user (or we) confirm: wait for the chat to leave the sidebar, then report. */
  async function reportOutcome(ctx, title) {
    ctx.row.classList.add('gqd-deleting');
    const gone = await waitFor(() => !chatStillListed(ctx), TIMEOUT.removal, 100);
    if (gone) {
      log('deleted', ctx.path || title);
      toast(title ? t('toastDeleted', [shortTitle(title)]) : t('toastDeletedGeneric'));
    } else {
      ctx.row.classList.remove('gqd-deleting');
      toast(t('toastNotConfirmed'), 'error');
    }
  }

  async function deleteChat(ctx, instant) {
    if (busy || !alive()) return;
    busy = true;

    const title = getTitle(ctx.convo);
    ctx.path = getChatPath(ctx.convo);
    log('delete requested', { title, path: ctx.path, instant });

    setPageState('gqd-busy', true); // hides the ⋮ menu while we drive it
    setPageState('gqd-fast', instant); // also hides the confirm popup
    ctx.btn.classList.add('gqd-working');

    try {
      dispatchHover(ctx.row);
      const menuBtn = await waitFor(() => findMenuButton(ctx.row), TIMEOUT.menuButton);
      if (!menuBtn) throw new Error(t('errMenuButton'));
      menuBtn.click();

      const item = await waitFor(findDeleteMenuItem, TIMEOUT.menuItem);
      if (!item) throw new Error(t('errMenuItem'));

      const before = new Set(visibleDialogs());
      item.click();
      const dialog = await waitFor(() => visibleDialogs().find((d) => !before.has(d)), TIMEOUT.dialog);
      if (!dialog) throw new Error(t('errDialog'));

      if (settings.showChatNameInDialog) annotateDialog(dialog, title);
      // The buttons can render a moment after the dialog itself.
      const confirm = await waitFor(() => findConfirmButton(dialog), 1500);
      if (!confirm) {
        log('confirm button not found; dialog buttons:',
          [...dialog.querySelectorAll('button')].map((b) => ({ text: textOf(b), testId: b.dataset.testId })));
      }

      if (instant && confirm) {
        // Gemini may have swapped the button after render: click the live one.
        await sleep(60);
        (findConfirmButton(dialog) || confirm).click();
        // If the popup is still open shortly after, click once more.
        const closed = await waitFor(() => !isVisible(dialog), 800);
        if (!closed) findConfirmButton(dialog)?.click();
        await reportOutcome(ctx, title);
        return;
      }

      // Show the popup and let the user decide. This is also the safe fallback
      // when instant mode can't identify the confirm button.
      setPageState('gqd-fast', false);
      setPageState('gqd-busy', false);
      if (instant) toast(t('toastConfirmManually'), 'info');
      if (confirm) watchDialog(dialog, () => reportOutcome(ctx, title));
    } catch (err) {
      warn(err);
      ctx.row.classList.remove('gqd-deleting');
      closeOverlays();
      toast(t('toastFailed', [err.message]), 'error');
    } finally {
      await sleep(250);
      setPageState('gqd-busy', false);
      setPageState('gqd-fast', false);
      ctx.btn.classList.remove('gqd-working');
      busy = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Injection
  // ---------------------------------------------------------------------------
  const rows = new WeakMap(); // row element → ctx

  const swallow = (e) => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  };

  function attach(convo) {
    convo.setAttribute('data-gqd', '');
    if (!isInSidebar(convo)) return;
    const row = findRow(convo);
    if (!row) return;
    const existing = rows.get(row);
    if (existing?.btn.isConnected) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gqd-btn';
    btn.innerHTML = TRASH_SVG;
    const ctx = { row, convo, btn, path: null };

    for (const type of ['mousedown', 'mouseup', 'pointerdown', 'pointerup']) {
      btn.addEventListener(type, swallow, true);
    }
    btn.addEventListener(
      'click',
      (e) => {
        swallow(e);
        // Shift, ⌘ (Mac) or Ctrl (Windows/Linux) + click skips the popup.
        const modifier = e.shiftKey || e.metaKey || e.ctrlKey;
        const instant = !settings.confirmBeforeDelete || (settings.shiftSkipsConfirm && modifier);
        deleteChat(ctx, instant);
      },
      true
    );
    if (!existing) {
      // Look up ctx at event time so a re-created button is used.
      row.addEventListener('mouseenter', () => {
        const c = rows.get(row);
        updateTooltip(c);
        // Paint now and again after Gemini's hover-highlight transition finishes.
        requestAnimationFrame(() => paintBackground(c));
        setTimeout(() => paintBackground(c), 200);
      });
    }

    row.classList.add('gqd-row');
    row.appendChild(btn);
    rows.set(row, ctx);
    updateTooltip(ctx);
  }

  function scan() {
    // Rows whose button Gemini removed during a re-render get it back.
    for (const row of document.querySelectorAll('.gqd-row:not(:has(> .gqd-btn))')) {
      const ctx = rows.get(row);
      if (ctx) ctx.convo.removeAttribute('data-gqd');
    }
    for (const convo of document.querySelectorAll(`:is(${SEL.convo}):not([data-gqd])`)) attach(convo);
  }

  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (!alive()) return observer.disconnect(); // extension was updated or removed
      scan();
    });
  });

  // ---------------------------------------------------------------------------
  // Keyboard
  // ---------------------------------------------------------------------------
  // Holding any of these previews "instant delete" (solid red icon).
  const INSTANT_KEYS = new Set(['Shift', 'Meta', 'Control']);

  function onKeyDown(e) {
    if (INSTANT_KEYS.has(e.key)) setPageState('gqd-shift', true);
    if (!settings.keyboardShortcut || busy) return;

    const isDelete = e.key === 'Delete' || (e.key === 'Backspace' && (e.metaKey || e.ctrlKey));
    if (!isDelete) return;
    const active = document.activeElement;
    if (!active || active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
    const row = active.closest('.gqd-row');
    const ctx = row && rows.get(row);
    if (!ctx) return;

    swallow(e);
    deleteChat(ctx, !settings.confirmBeforeDelete || (settings.shiftSkipsConfirm && e.shiftKey));
  }

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  function applySettingsClasses() {
    setPageState('gqd-instant', !settings.confirmBeforeDelete);
    setPageState('gqd-shift-enabled', settings.confirmBeforeDelete && settings.shiftSkipsConfirm);
  }

  async function init() {
    settings = await load();
    applySettingsClasses();
    onChange((patch) => {
      settings = { ...settings, ...patch };
      applySettingsClasses();
      log('settings updated', patch);
    });

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', (e) => {
      if (INSTANT_KEYS.has(e.key) && !e.shiftKey && !e.metaKey && !e.ctrlKey) setPageState('gqd-shift', false);
    });
    window.addEventListener('blur', () => setPageState('gqd-shift', false));

    scan();
    observer.observe(document.body, { childList: true, subtree: true });
    log('ready');
  }

  init().catch(warn);
})();
