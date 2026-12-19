/**
 * "Keep me logged in on this device", the tick box on both login forms (the start screen's and the account card's:
 * `data-keep-login` in index.html). Ticked, as it comes: the login lasts as an account's always did (30 days, on this
 * browser). Unticked: it ends when the browser closes, and after 12 hours at the latest (server/accounts.mjs BRIEF_MS),
 * for a computer that is not your own. The choice is kept on the device (localStorage `briel.keep`, '0' when unticked)
 * and is the same on both forms. Nothing of it is sent but the login's own `remember`.
 */
const KEY = 'briel.keep';

function saved(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

const boxes = (): HTMLInputElement[] => [...document.querySelectorAll<HTMLInputElement>('input[data-keep-login]')];

/** Whether the login about to be sent is one to keep. */
export function keepLogin(): boolean {
  const b = boxes();
  return b.length ? b[0].checked : saved();
}

for (const box of boxes()) {
  box.checked = saved();
  box.addEventListener('change', () => {
    for (const other of boxes()) other.checked = box.checked;
    try {
      if (box.checked) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, '0');
    } catch {
      // no storage: the choice holds for this visit
    }
  });
}
