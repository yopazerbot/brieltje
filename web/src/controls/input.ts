/**
 * Combines the controller (browser Gamepad API), keyboard/mouse and the touch
 * controls into one set of values per frame. Sticks: x to the right, y up
 * (forward) positive. Which controller it is and what its buttons are called:
 * src/controls/padFamily.ts.
 */
import { typing } from '../keys';
import { gamepads, seat } from '../seat';
import { hasTouchpad, notePad } from './padFamily';
import { Switch, pressOnce } from './pressOnce';
import type { TouchControls } from './touch';

const DEAD_ZONE = 0.15;

// Button numbers in the browser's "standard" layout, by their place: Chrome and Edge use it for the
// DualSense, Xbox pads (XInput) and Nintendo's Pro Controller alike. Named here as on the DualSense
// (cross is the lowest face button: A on Xbox, B on Nintendo); create is View or − on the others.
const BTN = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, create: 8, options: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15, touchpad: 17 };

export interface FrameInput {
  moveX: number;
  moveY: number;
  /** Look speed from the right stick, -1..1 */
  lookX: number;
  lookY: number;
  /** Mouse movement since last frame, in pixels */
  mouseX: number;
  mouseY: number;
  sprint: boolean;
  /** Alt held: walk instead of the jog the move keys give (on a controller or the touch stick: tilted a little) */
  walk: boolean;
  /** Jump was pressed this frame (Space, or Cross on the controller) */
  jumpPressed: boolean;
  /** Jump button is held down (hold to fly up) */
  jumpHeld: boolean;
  /** Fly down is held (C, or Circle on the controller) */
  downHeld: boolean;
  /** C or R3 held: in a car or on a bike, the view looks behind you (car.ts, bike.ts chase) */
  lookBackHeld: boolean;
  /** Left click (mouse captured) or R2: opens doors in Explore, shoots in Action */
  clickPressed: boolean;
  /** E or Triangle: opens doors in both modes */
  usePressed: boolean;
  /** E, Triangle or the touch Use button held down (helping a teammate up in Zombies) */
  useHeld: boolean;
  /** Right mouse button or L2 held: aim down the sights */
  aimHeld: boolean;
  /** Shift or L3 held: through a scope, hold your breath */
  steadyHeld: boolean;
  /** R key or Square while playing: reload */
  reloadPressed: boolean;
  /** R, Square or the touch reload button held down (Zombies: held, it plants a row of stakes) */
  reloadHeld: boolean;
  menuPressed: boolean;
  fpsPressed: boolean;
  /** Cross on the controller: confirm in menus */
  confirmPressed: boolean;
  /** Square on the controller: change the graphics setting in menus */
  squarePressed: boolean;
  /** D-pad left/right in menus: walking speed down/up */
  speedStep: number;
  /** L1 (-1) or R1 (+1) in the menu: the previous or next tab */
  tabStep: number;
  /** A step in the menu (src/ui/padNav.ts): the D-pad, or the left stick pushed one way and repeating while held; -1, 0 or 1 */
  navX: number;
  navY: number;
  /** Tab, or the touchpad (View or − without one) held: show the scoreboard */
  scoreHeld: boolean;
  /** A short press on the controller's touchpad, or View or − without one: the big map (M on the keyboard is handled in main.ts) */
  mapPressed: boolean;
  /** Left mouse button or R2 held (automatic fire) */
  fireHeld: boolean;
  /** Weapon key 1 to 4 pressed this frame (0: none) */
  weaponSlot: number;
  /**
   * The number keys 0 to 9, a bit each: down now, and gone down since the last frame (the keyboard in the café, toys/keys.ts);
   * gone down twice, as an 11 typed during one slow picture (ui/typedNumber.ts): the bit ten higher too.
   */
  digits: number;
  digitsPressed: number;
  /** X or Delete (Circle on the controller): back out of the menu with a controller, close the feedback card */
  deletePressed: boolean;
  /** Next (+1) or previous (-1) weapon: mouse wheel, D-pad up/down, L1; 2 = Q, back to the last one */
  weaponCycle: number;
  /** G or R1: throw a grenade */
  throwPressed: boolean;
  /** The found scope on or off (Zombies): B, or a click of the right stick */
  scopePressed: boolean;
  /** R3 or the touch View button (with scopePressed): on foot the view from behind you (world/footCam.ts) */
  viewPressed: boolean;
  /** G, R1 or the touch grenade button held down (Zombies: held, it places a claymore) */
  throwHeld: boolean;
  /** H or the D-pad's left while playing: whistle for a horse (world/horseCall.ts; Use held with nothing to use too) */
  whistlePressed: boolean;
  /** Driving: accelerate (W or Up, or R2 as far as it is pressed), 0..1 */
  throttle: number;
  /** Driving: brake, then reverse (S or Down, or L2), 0..1 */
  brake: number;
  /**
   * Driving: the wheel, -1 left .. 1 right (A/D, the left stick, the touch stick): moveX before it is scaled to
   * length 1 with moveY, so W + A still turns the wheel all the way.
   */
  steer: number;
  anyPadButton: boolean;
}

export const NO_INPUT: FrameInput = {
  moveX: 0, moveY: 0, lookX: 0, lookY: 0, mouseX: 0, mouseY: 0, sprint: false, walk: false,
  jumpPressed: false, jumpHeld: false, downHeld: false, lookBackHeld: false, clickPressed: false, usePressed: false, useHeld: false, aimHeld: false, steadyHeld: false, reloadPressed: false, reloadHeld: false,
  menuPressed: false, fpsPressed: false, confirmPressed: false, squarePressed: false, scopePressed: false, viewPressed: false, speedStep: 0, tabStep: 0, navX: 0, navY: 0, scoreHeld: false, mapPressed: false, fireHeld: false, weaponSlot: 0, digits: 0, digitsPressed: 0, weaponCycle: 0, throwPressed: false, throwHeld: false, whistlePressed: false, deletePressed: false, anyPadButton: false,
  throttle: 0, brake: 0, steer: 0,
};

/** Radial dead zone, rescaled so movement starts smoothly just outside it. */
function stick(x: number, y: number): [number, number] {
  const mag = Math.hypot(x, y);
  if (mag < DEAD_ZONE) return [0, 0];
  const scaled = Math.min(1, (mag - DEAD_ZONE) / (1 - DEAD_ZONE));
  return [(x / mag) * scaled, (y / mag) * scaled];
}

/** Keys the browser acts on (help, find, reload, caret browsing, the menu bar, quick find, back), kept from it while playing. */
const BROWSER_KEYS = new Set(['F1', 'F3', 'F5', 'F6', 'F7', 'F10', 'Slash', 'Quote', 'Backspace', 'ContextMenu']);

export class Input {
  padName: string | null = null;
  /** On-screen controls on a phone or tablet (when playing with touch) */
  touch: TouchControls | null = null;
  /** A menu is open (src/start.ts): Tab, Space and the arrow keys then work the page as usual. */
  menuOpen: () => boolean = () => false;
  /**
   * Split screen (src/seat.ts): a seat plays with its own controller only, by its index, and with the
   * keyboard and mouse only when it was given them (seat 1, instead of a controller).
   */
  private padIndex: number | null = seat ? seat.pad : null;
  private keyboard = !seat || seat.pad < 0;
  private keys = new Set<string>();
  private mouseX = 0;
  private mouseY = 0;
  private prevButtons: boolean[] = [];
  private padSprint = false;
  /** On a bike (main.ts): pedalling with R2 keeps L3's sprint on, though the left stick is let go */
  pedals = false;
  private touchpadAt = 0; // when the map button went down: a short press is the map, holding it the scores
  private navKey = ''; // the left stick's push in the menu ('x,y'), and when it next repeats (navX, navY)
  private navAt = 0;
  private keyMenu = false;
  private keyFps = false;
  private keyJump = false;
  private keyUse = false;
  private keyReload = false;
  private click = false;
  private leftHeld = false;
  /** Nothing to aim with now (at a wheel): an aim that was switched on ends (main.ts). */
  noAim = false;
  private rightHeld = false;
  private rightDown = false; // pressed since the last frame, however short
  private sprintSwitch = new Switch(); // press once instead of holding (Settings)
  private aimSwitch = new Switch();
  private slot = 0;
  private digits = 0; // number keys pressed since the last frame, however short
  private keyDelete = false;
  private keyScope = false;
  private keyThrow = false;
  private cycle = 0;
  private keyView = false;
  private keyWhistle = false;
  /**
   * The helicopter's extras this frame (src/heliPilot.ts; Yoshi, 15 Nov 2026: a bit more controls like the helicopters
   * in open-world driving games): `fwd` forward and back (W and S, the arrows up and down, the left stick, the touch stick) before the
   * stick's push is evened out to length 1; `side` sideways (the arrows left and right, the left stick); `turn` (A and D,
   * L1 and R1, the touch stick pushed sideways); R2 less L2 (up and down); I pressed (the cockpit view). The mouse, the
   * right stick and a drag on touch only look.
   */
  heli = { fwd: 0, side: 0, turn: 0, triggers: 0, view: false };

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keyup', (e) => {
      if (!this.keyboard) return;
      // Alt on its own opens the browser's menu bar when it's let go.
      if (!this.menuOpen() && !typing(e) && (e.code === 'AltLeft' || e.code === 'AltRight')) e.preventDefault();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.keyboard) return;
      if (e.code === 'Escape' && !e.repeat) this.keyMenu = true; // also from a field in the menu (the chat keeps its own Esc)
      if (typing(e)) return; // typing a name is not walking
      if (e.code === 'KeyF' && !e.repeat) this.keyFps = true;
      if (e.code === 'Space' && !e.repeat) this.keyJump = true;
      if (e.code === 'KeyE' && !e.repeat) this.keyUse = true;
      if (e.code === 'KeyR' && !e.repeat) this.keyReload = true;
      const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
      if (digit && !e.repeat) {
        const n = Number(digit[1]);
        if (n >= 1 && n <= 8) this.slot = n;
        this.digits |= this.digits & (1 << n) ? 1024 << n : 1 << n;
      }
      if (e.code === 'KeyQ' && !e.repeat) this.cycle = 2;
      if (e.code === 'KeyG' && !e.repeat) this.keyThrow = true;
      if (e.code === 'KeyB' && !e.repeat) this.keyScope = true;
      if ((e.code === 'KeyV' || e.code === 'KeyI') && !e.repeat) this.keyView = true; // V everywhere; I as before
      if (e.code === 'KeyH' && !e.repeat) this.keyWhistle = true;
      if ((e.code === 'KeyX' || e.code === 'Delete') && !e.repeat) this.keyDelete = true;
      // While playing: no page scrolling or focus jumps. In a menu they move the keyboard's focus and the sliders.
      if (!this.menuOpen() && (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow'))) e.preventDefault();
      // And everything else stays in the game too (Yoshi): the browser's own keys (find, save, bookmark,
      // help, reload, the menu bar) do nothing while playing. Ctrl+W and Ctrl+T are the browser's alone.
      if (!this.menuOpen() && (e.ctrlKey || e.metaKey || e.altKey || BROWSER_KEYS.has(e.code))) e.preventDefault();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('mousemove', (e) => {
      if (!this.keyboard || document.pointerLockElement !== this.canvas) return;
      this.mouseX += e.movementX;
      this.mouseY += e.movementY;
    });
    // Clicks count only while playing with the mouse captured.
    document.addEventListener('mousedown', (e) => {
      if (!this.keyboard || document.pointerLockElement !== this.canvas) return;
      if (e.button === 0) this.click = this.leftHeld = true;
      if (e.button === 2) this.rightHeld = this.rightDown = true;
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.rightHeld = false;
      if (e.button === 0) this.leftHeld = false;
    });
    document.addEventListener('wheel', (e) => {
      if (document.pointerLockElement === this.canvas && e.deltaY) this.cycle = e.deltaY > 0 ? 1 : -1;
    }, { passive: true });
    document.addEventListener('contextmenu', (e) => {
      if (document.pointerLockElement === this.canvas) e.preventDefault();
    });
  }

  /** Shake the controller (if it can): strong and weak motor 0..1, for `ms` milliseconds. */
  rumble(strong: number, weak: number, ms: number): void {
    const act = this.pad()?.vibrationActuator as { playEffect?: (t: string, p: object) => Promise<unknown> } | undefined;
    act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
  }

  private pad(): Gamepad | null {
    const pads = gamepads();
    if (this.padIndex !== null) {
      // A seat: its own controller, whatever kind it is; none when it plays with the keyboard (-1).
      const own = this.padIndex >= 0 ? pads[this.padIndex] : null;
      return own?.connected ? own : null;
    }
    let found: Gamepad | null = null;
    for (const p of pads) {
      if (!p || !p.connected) continue;
      if (!found || (p.mapping === 'standard' && found.mapping !== 'standard')) found = p;
    }
    return found;
  }

  poll(): FrameInput {
    const out: FrameInput = {
      ...NO_INPUT,
      mouseX: this.mouseX, mouseY: this.mouseY,
      menuPressed: this.keyMenu, fpsPressed: this.keyFps, jumpPressed: this.keyJump,
      clickPressed: this.click, usePressed: this.keyUse, reloadPressed: this.keyReload, aimHeld: this.rightHeld,
      fireHeld: this.leftHeld && document.pointerLockElement === this.canvas, weaponSlot: this.slot, weaponCycle: this.cycle, digitsPressed: this.digits,
      deletePressed: this.keyDelete, throwPressed: this.keyThrow, scopePressed: this.keyScope, viewPressed: false, whistlePressed: this.keyWhistle,
    };
    this.keyDelete = this.keyThrow = this.keyScope = this.keyWhistle = false;
    this.slot = this.cycle = this.digits = 0;
    this.mouseX = this.mouseY = 0;
    this.keyMenu = this.keyFps = this.keyJump = this.keyUse = this.keyReload = this.click = false;

    // Keyboard
    const k = (c: string) => this.keys.has(c);
    for (let n = 0; n < 10; n++) if (k(`Digit${n}`) || k(`Numpad${n}`)) out.digits |= 1 << n;
    out.moveY += (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    out.moveX += (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    const shift = k('ShiftLeft') || k('ShiftRight');
    out.sprint = this.sprintSwitch.now(shift, pressOnce.sprint, !out.moveX && !out.moveY);
    out.walk = k('AltLeft') || k('AltRight');
    out.steadyHeld = shift;
    out.jumpHeld = k('Space');
    out.downHeld = k('KeyC') || k('ControlLeft') || k('ControlRight');
    out.lookBackHeld = k('KeyC');
    out.useHeld = k('KeyE');
    out.reloadHeld = k('KeyR');
    out.throwHeld = k('KeyG');
    out.scoreHeld = k('Tab');
    out.throttle = k('KeyW') || k('ArrowUp') ? 1 : 0;
    out.brake = k('KeyS') || k('ArrowDown') ? 1 : 0;

    // Controller
    const p = this.pad();
    let padX = 0; // the left stick's push sideways (the helicopter flies sideways with it)
    this.padName = p ? p.id : null;
    notePad(p);
    if (p) {
      const pressed = p.buttons.map((b) => b.pressed);
      const edge = (i: number) => pressed[i] && !this.prevButtons[i];
      out.anyPadButton = pressed.some((v, i) => v && !this.prevButtons[i]);
      // Without the standard layout, the right stick's vertical axis is axis 5 (DirectInput).
      const ry = p.mapping === 'standard' || p.axes.length < 6 ? p.axes[3] : p.axes[5];
      const [lx, ly] = stick(p.axes[0] ?? 0, p.axes[1] ?? 0);
      const [rx, rys] = stick(p.axes[2] ?? 0, ry ?? 0);
      out.moveX += lx;
      padX = lx;
      out.moveY -= ly; // stick up is negative
      out.lookX = rx;
      out.lookY = -rys;
      // L3 switches sprint on; it stays on until the left stick is released, like in most games.
      if (edge(BTN.l3)) this.padSprint = true;
      if (lx === 0 && ly === 0 && !(this.pedals && (p.buttons[BTN.r2]?.value ?? 0) > 0.05)) this.padSprint = false;
      out.sprint ||= this.padSprint;
      out.steadyHeld ||= !!pressed[BTN.l3];
      if (edge(BTN.options)) out.menuPressed = true;
      // The touchpad (PlayStation) is the map and the scores, Create the FPS counter. Without a
      // touchpad, View or − (Create's place) is the map and the scores; the FPS counter is in Settings.
      const touchpad = hasTouchpad();
      const mapBtn = touchpad ? BTN.touchpad : BTN.create;
      if (touchpad && edge(BTN.create)) out.fpsPressed = true;
      if (edge(BTN.cross)) {
        out.confirmPressed = true;
        out.jumpPressed = true;
      }
      out.jumpHeld ||= !!pressed[BTN.cross];
      out.downHeld ||= !!pressed[BTN.circle];
      out.lookBackHeld ||= !!pressed[BTN.r3];
      if (edge(BTN.r2)) out.clickPressed = true;
      if (edge(BTN.triangle)) out.usePressed = true;
      out.useHeld ||= !!pressed[BTN.triangle];
      out.aimHeld ||= (p.buttons[BTN.l2]?.value ?? 0) > 0.3;
      out.throttle = Math.max(out.throttle, p.buttons[BTN.r2]?.value ?? 0);
      out.brake = Math.max(out.brake, p.buttons[BTN.l2]?.value ?? 0);
      if (edge(BTN.square)) {
        out.squarePressed = true;
        out.reloadPressed = true;
      }
      out.reloadHeld ||= !!pressed[BTN.square];
      const now = performance.now();
      if (edge(mapBtn)) this.touchpadAt = now;
      out.scoreHeld ||= !!pressed[mapBtn] && now - this.touchpadAt > 250;
      if (!pressed[mapBtn] && this.prevButtons[mapBtn] && now - this.touchpadAt <= 250) out.mapPressed = true;
      out.fireHeld ||= !!pressed[BTN.r2];
      if (edge(BTN.circle)) out.deletePressed = true;
      if (edge(BTN.up)) out.weaponCycle = 1;
      if (edge(BTN.r1)) out.throwPressed = true;
      if (edge(BTN.r3)) out.scopePressed = out.viewPressed = true;
      out.throwHeld ||= !!pressed[BTN.r1];
      if (edge(BTN.down) || edge(BTN.l1)) out.weaponCycle = -1;
      if (edge(BTN.l1)) out.tabStep -= 1;
      if (edge(BTN.r1)) out.tabStep += 1;
      if (edge(BTN.left)) {
        out.speedStep -= 1;
        out.whistlePressed = true; // in a menu the walking speed; while playing the whistle (main.ts reads each only there)
      }
      if (edge(BTN.right)) out.speedStep += 1;
      // A step in the menu: the D-pad, or the left stick pushed one way (one axis at a time), first after a
      // moment and then every 150 ms while it is held.
      out.navX = edge(BTN.left) ? -1 : edge(BTN.right) ? 1 : 0;
      out.navY = edge(BTN.up) ? -1 : edge(BTN.down) ? 1 : 0;
      const push = Math.abs(ly) > 0.6 ? [0, Math.sign(ly)] : Math.abs(lx) > 0.6 ? [Math.sign(lx), 0] : null;
      const t = performance.now();
      if (!push) this.navKey = '';
      else if (push.join() !== this.navKey || t >= this.navAt) {
        this.navAt = t + (push.join() !== this.navKey ? 400 : 150);
        this.navKey = push.join();
        if (!out.navX && !out.navY) [out.navX, out.navY] = push;
      }
      this.prevButtons = pressed;
    }
    // Aim: press once instead of holding (Settings); another weapon, a sprint, the menu or a seat in a car ends it.
    // Sprint pressed while you stand still steadies the sniper instead: that keeps the aim.
    const runs = out.sprint && !!(out.moveX || out.moveY);
    out.aimHeld = this.aimSwitch.now(out.aimHeld || (pressOnce.aim && this.rightDown), pressOnce.aim, !!out.weaponSlot || !!out.weaponCycle || runs || this.noAim || this.menuOpen());
    this.rightDown = false;

    const beforeTouch = out.moveX;
    this.touch?.into(out);
    const touchX = out.moveX - beforeTouch; // the touch stick pushed sideways: it turns the helicopter
    const trigger = (b: number) => (p ? p.buttons[b]?.value ?? 0 : 0);
    const held = (b: number) => (p?.buttons[b]?.pressed ? 1 : 0);
    const one = (v: number) => Math.max(-1, Math.min(1, v));
    // The touch stick turns by how far sideways the thumb is (finer near the middle) and less while it is mostly forward.
    const touchTurn = touchX * Math.abs(touchX) * (1 - 0.5 * Math.min(1, Math.abs(this.touch ? out.moveY : 0)));
    const turn = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0) + held(BTN.r1) - held(BTN.l1) + touchTurn;
    const side = (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0) + padX;
    this.heli = { fwd: one(out.moveY), side: one(side), turn: one(turn), triggers: trigger(BTN.r2) - trigger(BTN.l2), view: this.keyView };
    this.keyView = false;
    out.steer = Math.max(-1, Math.min(1, out.moveX));
    const mag = Math.hypot(out.moveX, out.moveY);
    if (mag > 1) {
      out.moveX /= mag;
      out.moveY /= mag;
    }
    return out;
  }
}
