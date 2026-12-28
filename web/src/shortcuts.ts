/**
 * Every key and button the game answers to, in one table, per way of playing: keyboard and mouse,
 * the controller, or touch. The menu's Controls tab is built from it, and the hints in the game
 * read their key names from it too (the HUD's menu key, the prompts, the portals' list, the map's
 * help, the Resume button), so the two can't drift apart.
 *
 * A key read by its place on the keyboard (e.code: walking, E, Q ...) is named as the player's
 * keyboard prints it (src/keys.ts: Z Q S D on AZERTY). M and Shift+M are read by their letter, so
 * they stay M. A controller's buttons are named as that kind of controller prints them
 * (src/controls/padFamily.ts: ✕ on PlayStation, A on Xbox, B on Nintendo). Where the keys are read: src/controls/input.ts (playing), src/main.ts (M, P, N),
 * src/start.ts (Shift+M), src/ui/chat.ts (T, Enter) and src/ui/menu.ts (the arrow keys on the tab
 * rail); each asks keys.ts typing() first, so nothing acts while you type in a field.
 */
import { PORTALS } from '../shared/portals.mjs';
import { btn, hasTouchpad, type PadButton } from './controls/padFamily';
import { t, type PlainKey } from './i18n';
import { keyName, moveKeys } from './keys';
import { pressOnce } from './controls/pressOnce';
import { keyFor } from './ownKeys';

export type Control = 'kbm' | 'pad' | 'touch';

/** A label, given whether you play in Action mode (a click shoots there instead of opening doors). */
type Label = (action: boolean) => string;
type Entry = Partial<Record<Control, Label>>;

/** A key read by its place, named as the keyboard prints it. */
const place = (code: string): Label => () => keyName(code);
/** A key with a name of its own (Space, Shift), unless you put it elsewhere (src/ownKeys.ts). */
const own = (code: string, label: Label): Label => (a) => (keyFor(code) === code ? label(a) : keyName(code));
/** A key or button by its own name. */
const named = (name: string): Label => () => name;
/** A text in the player's language. */
const say = (key: PlainKey): Label => () => t(key);
/** A controller's button by its place, named as the connected kind of controller prints it. */
const pad = (b: PadButton): Label => () => btn(b);
/** Two buttons, "R2 / L2". */
const pads = (a: PadButton, b: PadButton): Label => () => `${btn(a)} / ${btn(b)}`;

const TABLE = {
  move: { kbm: () => moveKeys(), pad: say('key.leftStick'), touch: say('tctl.move') },
  look: { kbm: say('key.mouse'), pad: say('key.rightStick'), touch: say('tctl.look') },
  /** Sprint on foot, gallop on a horse. */
  sprint: { kbm: own('ShiftLeft', named('Shift')), pad: pad('l3'), touch: say('touch.run') },
  /** On a bike, out of the saddle (world/bikeRider.ts): on touch its button has a name of its own. */
  bikeSprint: { kbm: own('ShiftLeft', named('Shift')), pad: pad('l3'), touch: say('touch.sprint') },
  /** Walk instead of jog: Alt held; on a stick, tilted a little. */
  walk: { kbm: named('Alt'), pad: say('key.tiltLittle'), touch: say('touch.walkLittle') },
  /** Jump, fly up (held), the handbrake in a car. */
  jump: { kbm: own('Space', say('key.space')), pad: pad('south'), touch: say('touch.jump') },
  /** Crouch (held) in Action mode, fly down. */
  down: { kbm: own('KeyC', say('key.ctrlC')), pad: pad('east'), touch: say('touch.down') },
  shoot: { kbm: say('key.leftClick'), pad: pad('r2'), touch: say('touch.fire') },
  aim: { kbm: say('key.rightClick'), pad: pad('l2'), touch: say('touch.aim') },
  reload: { kbm: place('KeyR'), pad: pad('west'), touch: say('touch.reload') },
  weapons: { kbm: () => t('key.weaponKeys', { q: keyName('KeyQ') }), pad: () => t('key.weaponPad', { l1: btn('l1') }), touch: named('⇄') },
  grenade: { kbm: place('KeyG'), pad: pad('r1'), touch: say('touch.nade') },
  /** The scope found in Zombies, on or off (on a phone: a tap on the ammo counter). */
  scope: { kbm: place('KeyB'), pad: pad('r3'), touch: say('touch.scope') },
  /** Doors, cars, horses, a portal's choice; tagging in a party game. */
  use: { kbm: place('KeyE'), pad: pad('north'), touch: say('touch.use') },
  /** Doors in Explore mode also open with a click (R2), which shoots in Action mode. */
  click: { kbm: say('key.click'), pad: pad('r2'), touch: say('touch.use') },
  /** Faster and slower (a car, a horse). */
  drive: { kbm: () => `${keyName('KeyW')} / ${keyName('KeyS')}`, pad: pads('r2', 'l2'), touch: say('tctl.thumbUpDown') },
  steer: { kbm: () => `${keyName('KeyA')} / ${keyName('KeyD')}`, pad: say('key.leftStick'), touch: say('tctl.thumbLeftRight') },
  /** The brake in a car (held at a standstill it reverses); on touch its own button at the wheel. */
  brake: { kbm: place('KeyS'), pad: pad('l2'), touch: say('touch.brake') },
  handbrake: { kbm: own('Space', say('key.space')), pad: pad('south'), touch: say('touch.handbrake') },
  /** In a car: look behind while held. */
  lookBack: { kbm: place('KeyC'), pad: pad('r3') },
  /** A bike's bell (the jump key, as the car's handbrake). */
  bell: { kbm: own('Space', say('key.space')), pad: pad('south'), touch: say('touch.bell') },
  /**
   * The helicopter (src/heliPilot.ts; Yoshi, 15 Nov 2026: as in open-world driving games): W and S fly, A and D turn,
   * the arrows fly sideways, the mouse only looks.
   */
  heliMove: { kbm: () => `${keyName('KeyW')} / ${keyName('KeyS')} · ↑ / ↓`, pad: say('key.stickUpDown'), touch: say('tctl.thumbUpDown') },
  heliTurn: { kbm: () => `${keyName('KeyA')} / ${keyName('KeyD')}`, pad: pads('l1', 'r1'), touch: say('tctl.thumbLeftRight') },
  heliSide: { kbm: named('← / →'), pad: say('key.stickLeftRight') },
  heliLook: { kbm: say('key.mouse'), pad: say('key.rightStick'), touch: say('tctl.look') },
  heliUp: { kbm: own('Space', say('key.space')), pad: pads('r2', 'south'), touch: say('touch.up') },
  heliDown: { kbm: () => t('key.or', { a: keyName('KeyC'), b: t('key.ctrlC') }), pad: pads('l2', 'east'), touch: say('touch.down') }, // C first: Ctrl with W closes the tab
  heliView: { kbm: place('KeyV'), pad: pad('r3'), touch: say('touch.view') },
  /** In a car: behind it, or from your seat (world/carCockpit.ts); R3 looks behind there. */
  carView: { kbm: place('KeyV'), pad: pad('west') },
  /** On a horse: behind it, or the saddle's own view (world/horseCam.ts). */
  horseView: { kbm: place('KeyV'), pad: pad('r3'), touch: say('touch.view') },
  /** On foot: from behind you, or your own eyes; while aiming from behind, the other shoulder (world/footCam.ts). V is the view key everywhere: on foot, on a horse, in the helicopter (Yoshi, 18 Dec 2026: "one simple way to change it"). */
  footView: { kbm: place('KeyV'), pad: pad('r3'), touch: say('touch.view') },
  /** A place in a portal's list (digits pick only places while it shows: src/ui/travel.ts). */
  portal: {
    kbm: (): string => t('travel.pickKbm', { n: PORTALS.length, use: key('use', 'kbm') }),
    pad: (): string => t('travel.pickPad', { use: key('use', 'pad') }),
    touch: say('travel.pickTouch'),
  },
  /** The menu on its Map tab, and back to the game from there: the touchpad, or View or − without one. */
  map: { kbm: named('M'), pad: () => (hasTouchpad() ? t('key.bigMapPad') : t('key.tapPad', { key: btn('select') })), touch: say('tctl.bigMapHow') },
  /** The menu, open and close. */
  menu: { kbm: named('Esc'), pad: pad('start'), touch: named('☰') },
  /** The menu's tabs (the arrow keys while the tab rail has the keyboard). */
  tabs: { kbm: named('↑ / ↓'), pad: pads('l1', 'r1') },
  /** Create on a PlayStation controller; the others use its place for the map, so only Settings. */
  fps: { kbm: place('KeyF'), pad: () => (hasTouchpad() ? btn('select') : '') },
  minimap: { kbm: place('KeyN') },
  speed: { kbm: say('key.menuSettings'), pad: say('key.speedPad') },
  graphics: { kbm: say('key.menuSettings'), pad: () => t('key.squareInMenu', { key: btn('west') }) },
  chat: { kbm: () => t('key.or', { a: keyName('KeyT'), b: 'Enter' }) },
  /** The team game's call for help: the middle mouse button, as team shooters ping (V is the view's). */
  ping: { kbm: say('key.middleClick') },
  scores: { kbm: () => t('key.hold', { key: 'Tab' }), pad: () => (hasTouchpad() ? t('key.holdTouchpad') : t('key.hold', { key: btn('select') })) },
  sound: { kbm: named('Shift+M') },
  /** A timed route's race, started and stopped (world/goals.ts): K is free on foot, in a car and on a bike, as the D-pad's right. */
  race: { kbm: place('KeyK'), pad: say('key.dpadRight'), touch: say('tctl.raceHow') },
  /** The Things to do board, opened and closed (ui/thingsBoard.ts); with a controller or touch from the menu. */
  things: { kbm: place('KeyJ') },
  /** Whistle for a horse (world/horseCall.ts): H as in the big westerns, the D-pad's left (free while playing), Use held on touch. */
  whistle: { kbm: place('KeyH'), pad: say('key.dpadLeft'), touch: say('tctl.whistleHow') },
} satisfies Record<string, Entry>;

export type Action = keyof typeof TABLE;

/** The key or button for `action` when playing with `control` ('' where there is none). */
export function key(action: Action, control: Control, actionMode = false): string {
  return (TABLE[action] as Entry)[control]?.(actionMode) ?? '';
}

export type Group = { title: string; rows: [string, string][] };

/** The few controls shown when you start playing (ui/controlsCard.ts): moving, the use key, the map and the menu; shooting in Action. */
export function essentials(control: Control, action: boolean): [string, string][] {
  const k = (a: Action) => key(a, control, action);
  const touch = control === 'touch';
  const rows: [string, string][] = [
    [t('ctl.move'), touch ? t('cc.tMove') : k('move')], // short: the Controls tab says it in full
    [t('ctl.look'), touch ? t('cc.tLook') : k('look')],
    [t('ctl.sprint'), control === 'kbm' && !pressOnce.sprint ? t('key.hold', { key: k('sprint') }) : k('sprint')],
    [t('cc.jumpFly'), control === 'touch' ? k('jump') : t('cc.jumpFlyHow', { key: k('jump') })],
    [t('cc.use'), action || control === 'touch' ? k('use') : t('key.or', { a: k('click'), b: k('use') })],
  ];
  if (action) rows.push([t('cc.shoot'), k('shoot')]);
  rows.push([t('cc.view'), k('footView')], [t('cc.map'), k('map')], [t('ctl.menu'), k('menu')]);
  return rows;
}

/** The Controls tab: the table grouped by what you do, for this way of playing and mode. */
export function controlGroups(control: Control, action: boolean): Group[] {
  return control === 'touch' ? touchGroups(action) : padOrKeyGroups(control, action);
}

function padOrKeyGroups(control: 'kbm' | 'pad', action: boolean): Group[] {
  const kbm = control === 'kbm';
  const k = (a: Action) => key(a, control, action);
  const hold = (a: Action) => ((a === 'sprint' && pressOnce.sprint) || (a === 'aim' && pressOnce.aim) ? k(a) : t('key.hold', { key: k(a) }));
  const moving: [string, string][] = [
    [t('ctl.move'), k('move')],
    [t('ctl.look'), k('look')],
    [t('ctl.sprint'), kbm ? hold('sprint') : t('key.l3', { key: k('sprint') })], // L3 switches sprint on until the stick is let go
    [t('ctl.walk'), kbm ? hold('walk') : k('walk')],
    [t('ctl.jump'), k('jump')],
    [t('ctl.climb'), t('ctl.climbHow', { key: k('jump') })],
  ];
  if (action) moving.push([t('ctl.crouch'), hold('down')]);
  moving.push([t('ctl.footView'), k('footView')]);
  if (action) moving.push([t('ctl.shoulder'), t('ctl.shoulderHow', { aim: k('aim'), key: k('footView') })]);
  moving.push([t('ctl.flyUp'), hold('jump')], [t('ctl.flyDown'), k('down')], [t('ctl.stopFlying'), t('key.double', { key: k('jump') })]);
  const groups: Group[] = [{ title: t('ctl.moving'), rows: moving }];
  if (action) {
    groups.push({
      title: t('ctl.weapons'),
      rows: [
        [t('ctl.shoot'), k('shoot')], [t('ctl.aim'), hold('aim')], [t('ctl.reload'), k('reload')],
        [t('ctl.switchWeapon'), k('weapons')], [t('ctl.grenade'), k('grenade')], [t('ctl.pickUp'), t('ctl.pickUpHow')],
        [t('ctl.claymore'), hold('grenade')], [t('ctl.stakes'), hold('reload')], [t('ctl.turret'), hold('use')],
        [t('ctl.scope'), k('scope')],
        [t('ctl.stall'), k('use')],
      ],
    });
  }
  groups.push(
    {
      title: t('ctl.house'),
      rows: [
        [t('ctl.door'), action ? k('use') : t('key.or', { a: k('click'), b: k('use') })],
        // Spawning things with /name (src/spawn.ts) is typed in the chat: a keyboard's.
        ...(kbm ? [[t('ctl.spawn'), t('ctl.spawnHow')], [t('ctl.despawn'), t('ctl.despawnHow')], [t('ctl.parachute'), t('ctl.parachuteHow')]] as [string, string][] : []),
      ],
    },
    {
      title: t('ctl.cars'),
      rows: [[t('ctl.getIn'), k('use')], [t('ctl.drive'), k('drive')], [t('ctl.reverse'), t('ctl.reverseHow', { key: k('brake') })], [t('ctl.steer'), k('steer')], [t('ctl.handbrake'), k('handbrake')], [t('ctl.lookBack'), t('key.hold', { key: k('lookBack') })], [t('ctl.carView'), k('carView')]],
    },
    {
      title: t('ctl.portals'),
      rows: [
        [t('ctl.pickPlace'), k('portal')], [t('ctl.withCar'), t('ctl.withCarHow')],
        ...(kbm ? [[t('ctl.fromChat'), t('ctl.fromChatHow')] as [string, string]] : []),
        [t('ctl.fromMenu'), kbm ? t('ctl.fromMenuHow') : t('ctl.fromMenuPad', { use: k('use') })],
      ],
    },
    {
      title: t('ctl.horses'),
      rows: [
        [t('ctl.getOn'), k('use')], [t('ctl.faster'), k('drive')], [t('ctl.steer'), k('steer')],
        [t('ctl.gallop'), kbm ? hold('sprint') : k('sprint')], [t('ctl.jump'), k('jump')], [t('ctl.horseView'), k('horseView')],
        [t('ctl.whistle'), k('whistle')], [t('ctl.rideBehind'), k('use')],
      ],
    },
    { title: t('ctl.bikes'), rows: [[t('ctl.getOn'), k('use')], [t('ctl.pedal'), k('drive')], [t('ctl.sprint'), kbm ? hold('sprint') : k('sprint')], [t('ctl.steer'), k('steer')], [t('ctl.bell'), k('bell')], [t('ctl.lookBack'), t('key.hold', { key: k('lookBack') })]] },
    heliGroup(k),
    {
      title: t('ctl.other'),
      rows: [
        [t('ctl.menu'), k('menu')],
        [t('ctl.menuTabs'), k('tabs')],
        [t('ctl.bigMap'), kbm ? t('key.bigMapKbm', { key: k('map') }) : k('map')],
        [t('ctl.walkSpeed'), k('speed')],
        [t('ctl.graphics'), k('graphics')],
        [t('ctl.fps'), k('fps') ? t('key.orSetting', { key: k('fps') }) : t('key.menuSettings')],
        [t('ctl.minimap'), kbm ? t('key.orSetting', { key: k('minimap') }) : t('key.menuSettings')],
        [t('ctl.chat'), kbm ? k('chat') : t('key.keyboardOnly')],
        ...(kbm ? [[t('tactics.ping'), k('ping')]] as [string, string][] : []),
        [t('ctl.scoreboard'), k('scores')],
        [t('ctl.sound'), kbm ? t('key.soundKbm', { key: k('sound') }) : t('key.soundPad')],
        // A football (world/football.ts): Use next to it; in Explore a click too, as for doors.
        [t('ctl.kick'), t('ctl.kickHow', { use: action ? k('use') : t('key.or', { a: k('click'), b: k('use') }), run: k('sprint') })],
        [t('ctl.race'), k('race')],
        ...(kbm ? [[t('todo.menu'), k('things')]] as [string, string][] : []),
        [t('ctl.report'), kbm ? 'F1' : t('ctl.reportHow')], // ui/report.ts
      ],
    },
  );
  return groups;
}

/** The helicopter's group, the same for every way of playing. */
function heliGroup(k: (a: Action) => string): Group {
  return {
    title: t('ctl.heli'),
    rows: [
      [t('ctl.heliIn'), k('use')], [t('ctl.heliStart'), t('key.hold', { key: k('heliUp') })], [t('ctl.heliFly'), k('heliMove')], [t('ctl.heliTurn'), k('heliTurn')],
      [t('ctl.heliSide'), k('heliSide')], [t('ctl.heliUp'), k('heliUp')], [t('ctl.heliDown'), k('heliDown')], [t('ctl.heliView'), k('heliView')],
      [t('ctl.heliLook'), k('heliLook')], [t('ctl.heliRide'), k('use')], [t('ctl.heliTake'), k('heliUp')],
    ].filter(([, v]) => v !== '') as [string, string][],
  };
}

/** The touch controls: the same groups in a few lines. */
function touchGroups(action: boolean): Group[] {
  const k = (a: Action) => key(a, 'touch', action);
  const groups: Group[] = [{
    title: t('ctl.moving'),
    rows: [[t('ctl.move'), k('move')], [t('ctl.look'), k('look')], [t('tctl.run'), t('tctl.runHow')], [t('tctl.jump'), k('jump')], [t('tctl.crouch'), k('down')], [t('ctl.footView'), k('footView')]],
  }];
  if (action) {
    groups.push({
      title: t('ctl.weapons'),
      rows: [
        [t('tctl.shoot'), k('shoot')], [t('ctl.aim'), t('tctl.aimHow')], [t('ctl.reload'), k('reload')], [t('tctl.grenade'), k('grenade')], [t('tctl.nextWeapon'), k('weapons')],
        [t('ctl.claymore'), t('key.hold', { key: k('grenade') })], [t('ctl.stakes'), t('key.hold', { key: k('reload') })], [t('ctl.turret'), t('key.hold', { key: k('use') })],
        [t('ctl.scope'), k('scope')],
        [t('ctl.stall'), k('use')],
      ],
    });
  }
  groups.push(
    { title: t('ctl.house'), rows: [[t('ctl.door'), k('use')]] },
    {
      title: t('ctl.cars'),
      rows: [[t('ctl.getIn'), k('use')], [t('ctl.drive'), k('drive')], [t('ctl.reverse'), t('ctl.reverseHow', { key: k('brake') })], [t('ctl.steer'), k('steer')], [t('ctl.handbrake'), k('handbrake')]],
    },
    {
      title: t('ctl.horses'),
      rows: [[t('ctl.getOn'), k('use')], [t('ctl.faster'), k('drive')], [t('ctl.steer'), k('steer')], [t('ctl.gallop'), k('sprint')], [t('ctl.jump'), k('jump')], [t('ctl.horseView'), k('horseView')], [t('ctl.whistle'), k('whistle')], [t('ctl.rideBehind'), k('use')]],
    },
    { title: t('ctl.bikes'), rows: [[t('ctl.getOn'), k('use')], [t('ctl.pedal'), k('drive')], [t('ctl.sprint'), k('bikeSprint')], [t('ctl.steer'), k('steer')], [t('ctl.bell'), k('bell')], [t('ctl.lookBack'), t('key.hold', { key: k('lookBack') })]] },
    heliGroup(k),
    {
      title: t('ctl.portals'),
      rows: [[t('tctl.goElsewhere'), t('tctl.goElsewhereHow')], [t('ctl.withCar'), t('tctl.withCarHow')], [t('ctl.fromMenu'), t('tctl.fromMenuHow')]],
    },
    {
      title: t('ctl.other'),
      rows: [
        [t('ctl.menu'), k('menu')], [t('tctl.bigMap'), k('map')], [t('ctl.kick'), t('ctl.kickHow', { use: k('use'), run: k('sprint') })],
        [t('tctl.soundFull'), t('tctl.soundFullHow')], [t('tctl.best'), t('tctl.bestHow')],
        [t('ctl.race'), k('race')],
        [t('ctl.report'), t('ctl.reportHow')],
      ],
    },
  );
  return groups;
}
