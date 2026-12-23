/**
 * Your own keys in Settings (src/ownKeys.ts): a row per action with its key; press the row, then the key you want. Two keys
 * swap, and the line under the list says what the other one does now. Esc, or a click elsewhere, leaves it as it was.
 */
import { onLang, t } from '../i18n';
import { keyName, onKeys } from '../keys';
import { MOVABLE, allowed, anyOwn, choose, keyFor, nextKey, standard } from '../ownKeys';

export function ownKeysPanel(list: HTMLElement, note: HTMLElement, reset: HTMLButtonElement): void {
  let waits: string | null = null;
  const rows = MOVABLE.map(([code, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'own-key';
    const what = document.createElement('span');
    const key = document.createElement('kbd');
    b.append(what, key);
    list.append(b);
    b.addEventListener('click', () => (waits === code ? stop() : wait(code)));
    b.addEventListener('blur', () => waits === code && stop());
    return { code, label, b, what, key };
  });
  const show = () => {
    for (const r of rows) {
      r.what.textContent = t(r.label);
      r.key.textContent = waits === r.code ? t('own.press') : keyName(r.code);
      r.b.classList.toggle('waits', waits === r.code);
      r.b.classList.toggle('own', keyFor(r.code) !== r.code);
    }
    reset.disabled = !anyOwn();
  };
  const stop = (say = '') => {
    waits = null;
    nextKey(null);
    note.textContent = say || t('own.note');
    show();
  };
  const wait = (code: string) => {
    waits = code;
    note.textContent = t('own.pressNote');
    nextKey((pressed, letter) => {
      if (pressed === 'Escape') return stop();
      if (!allowed(pressed, letter)) {
        note.textContent = t('own.taken');
        return;
      }
      const before = keyFor(code);
      const other = rows.find((r) => r.code !== code && keyFor(r.code) === pressed);
      choose(code, pressed);
      stop(other && before !== pressed ? t('own.swapped', { action: t(other.label), key: keyName(other.code) }) : '');
    });
    show();
  };
  reset.addEventListener('click', () => {
    standard();
    stop();
  });
  onKeys(show);
  onLang(() => stop());
  stop();
}
