/**
 * Press once instead of holding (Settings, for sprinting and for aiming): the first press switches it on, the next one off,
 * for hands that can't hold a button long. `pressOnce` is the setting, read by the input and by the hints that say "Hold".
 */
export const pressOnce = { sprint: false, aim: false };

export class Switch {
  private on = false;
  private was = false;

  /** `held`: the button now. `once`: the setting. `stop`: something ends it (you stand still, you change weapon). */
  now(held: boolean, once: boolean, stop: boolean): boolean {
    if (once && held && !this.was) this.on = !this.on;
    this.was = held;
    if (!once || stop) this.on = false;
    return once ? this.on : held;
  }
}
