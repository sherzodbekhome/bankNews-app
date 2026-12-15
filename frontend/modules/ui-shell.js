/* BankNews UI shell: shared focus, dialog and navigation behavior. */

const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled])',
  'select:not([disabled])', 'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const DIALOGS = [
  '.fullpanel.open', '.bsheet.open', '.share-overlay.open .share-modal',
  '.geo-sheet.open', '.cd-sheet.open', '.auth-modal.open',
  '.theme-sheet.open', '.cpick-panel.on', '#bsPanel.open',
].join(',');
const ALL_DIALOGS = '.fullpanel,.bsheet,.share-modal,.geo-sheet,.cd-sheet,.auth-modal,.theme-sheet,.cpick-panel,#bsPanel';

let activeDialog = null;
let lastFocused = null;

const isVisible = (element) => {
  if (!element) return false;
  const style = getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
};
const focusables = (dialog) => [...dialog.querySelectorAll(FOCUSABLE)].filter(isVisible);
const currentDialog = () => [...document.querySelectorAll(DIALOGS)].filter(isVisible).at(-1) || null;
const nameOf = (dialog) => dialog.getAttribute('aria-label')
  || (dialog.getAttribute('aria-labelledby') && document.getElementById(dialog.getAttribute('aria-labelledby'))?.textContent?.trim())
  || 'Oyna';

function announce(message) {
  let status = document.getElementById('bnA11yStatus');
  if (!status) {
    status = document.createElement('div');
    status.id = 'bnA11yStatus';
    status.className = 'sr-only';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    document.body.appendChild(status);
  }
  status.textContent = '';
  requestAnimationFrame(() => { status.textContent = message; });
}

function sync() {
  document.querySelectorAll(ALL_DIALOGS).forEach((element) => {
    const open = element.classList.contains('open')
      || element.classList.contains('on')
      || element.closest('.share-overlay')?.classList.contains('open');
    const hidden = String(!open);
    if (element.getAttribute('aria-hidden') !== hidden) element.setAttribute('aria-hidden', hidden);
  });

  const next = currentDialog();
  if (next === activeDialog) return;

  if (next) {
    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    activeDialog = next;
    document.body.classList.add('has-modal');
    if (!next.hasAttribute('role')) next.setAttribute('role', 'dialog');
    if (!next.hasAttribute('aria-modal')) next.setAttribute('aria-modal', 'true');
    if (!next.hasAttribute('tabindex')) next.setAttribute('tabindex', '-1');
    requestAnimationFrame(() => (focusables(next)[0] || next).focus({ preventScroll: true }));
    announce(`${nameOf(next)} ochildi`);
  } else {
    activeDialog = null;
    document.body.classList.remove('has-modal');
    // lastFocused quyida null qilinadi, shuning uchun elementni oldindan olib qo'yamiz
    const restoreTo = lastFocused;
    if (restoreTo && document.contains(restoreTo)) {
      requestAnimationFrame(() => restoreTo.focus({ preventScroll: true }));
    }
    lastFocused = null;
  }
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && activeDialog) {
    event.preventDefault();
    if (typeof window._uiBack === 'function') window._uiBack();
    return;
  }
  if (!activeDialog || event.key !== 'Tab') return;
  const items = focusables(activeDialog);
  if (!items.length) {
    event.preventDefault();
    activeDialog.focus();
    return;
  }
  const first = items[0];
  const last = items.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

const observer = new MutationObserver((mutations) => {
  if (mutations.some((mutation) => mutation.type === 'attributes')) sync();
});
observer.observe(document.body, {
  subtree: true,
  attributes: true,
  attributeFilter: ['class', 'style', 'hidden'],
});

document.addEventListener('click', (event) => {
  const nav = event.target.closest?.('[data-nav]');
  if (nav) {
    const label = nav.querySelector('[data-nav-i]')?.textContent?.trim() || nav.dataset.nav;
    if (label) announce(`${label} bo‘limi`);
  }
});

queueMicrotask(sync);

export { announce, sync };