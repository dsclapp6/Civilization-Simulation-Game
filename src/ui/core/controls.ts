// The controls and first-steps text of the Help page (SPEC §22), kept as data so a test can check it against
// KEYMAP and the page and the docs say the same thing.
import { boundTo, keysMoved } from '../../player/keybinds';
import { KEYMAP } from '../../player/types';

export interface ControlRow { keys: string[]; what: string }
export interface ControlGroup { title: string; rows: ControlRow[] }

/** Human names for KeyboardEvent codes the keymap uses. */
export function keyLabel(code: string): string { return codeLabel(boundTo(code)); }

/** A line of prose that names keys by their defaults ("press E", "(Z)"), with the keys they sit on now. */
export function keyed(text: string): string {
  if (!keysMoved()) return text;
  return text.replace(/\b([Pp]ress|[Hh]old|[Tt]ap) ([A-Z])\b/g, (_m, w: string, c: string) => `${w} ${keyLabel(`Key${c}`)}`).replace(/\(([A-Z])\)/g, (_m, c: string) => `(${keyLabel(`Key${c}`)})`)
    .replace(/\b([B-HJ-Z]) (is|mounts|opens|takes|does|stops)\b/g, (_m, c: string, w: string) => `${keyLabel(`Key${c}`)} ${w}`);
}

/** The name of a key as such. */
export function codeLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'ShiftLeft': case 'ShiftRight': return 'Shift';
    case 'Space': return 'Space';
    case 'Escape': return 'Esc';
    case 'AltLeft': case 'AltRight': return 'Alt';
    case 'Quote': return "'";
    case 'Semicolon': return ';';
    case 'Comma': return ',';
    case 'Period': return '.';
    case 'Slash': return '/';
    case 'Backslash': return '\\';
    case 'BracketLeft': return '[';
    case 'BracketRight': return ']';
    case 'Minus': return '-';
    case 'Equal': return '=';
    case 'Backquote': return '`';
    default: return code;
  }
}

const K = KEYMAP;
const k = keyLabel;

export const CONTROL_GROUPS: readonly ControlGroup[] = [
  {
    title: 'Moving',
    rows: [
      { keys: [k(K.input.forward), k(K.input.left), k(K.input.back), k(K.input.right)], what: 'Walk, relative to where you look (↑ and ↓ work too). The default gait is a jog. A and D turn you: with W held you bend round to that side, alone you turn where you stand. With your weapon drawn on foot they step aside instead (Settings → A and D turn the view).' },
      { keys: ['←', '→'], what: 'Turn the view left or right (always; hold to sweep round).' },
      { keys: [k(K.input.sprint)], what: 'Run, held with a direction; it costs stamina. On a horse: gallop. (Shift does the same.)' },
      { keys: [k(K.input.dodge)], what: 'Jump, or over (or on to) what is in front of you. On a horse at a trot or faster she jumps. Facing a foe it is a dodge; at a run it is always a jump.' },
      { keys: ['Mouse'], what: 'Move the mouse (or a trackpad) and the view turns with it; no button needs holding. You see through your own eyes: look down for your hands, your body and what you hold. The first click in the game takes the mouse.' },
      { keys: ['Alt'], what: 'Left Alt (Option on a Mac) frees the cursor for the buttons on the screen, and to point at things and read what they are; the view stays still. Alt again, or a click on the world, takes the mouse back. Esc frees it too; opening a page does.' },
      { keys: ['LMB'], what: 'Strike, the same as J. With your weapon put away it is drawn for the blow, and goes back by itself once things are quiet. At work it is the stroke of the hand. A click never walks you anywhere: E does things.' },
      { keys: ['Wheel'], what: 'First person, over the shoulder, farther out: scroll out or in to step between them. Your choice is remembered. Settings has a head-bob switch.' },
      { keys: [k(K.input.mount)], what: 'Mount or dismount your household’s horse.' },
      { keys: [k(K.hero.saddle)], what: 'Saddlebags: beside your horse, off her back, put things on her and take them back.' },
      { keys: [k(K.hero.tent)], what: 'Tent: pitch it on open ground before you; beside it, take it down again.' },
      { keys: [k(K.input.whistle)], what: 'Whistle: your horse comes to you from wherever it was left.' },
    ],
  },
  {
    title: 'Doing',
    rows: [
      { keys: [k(K.input.interact)], what: 'Tap: the default action on what is under the crosshair (it is outlined, named and the action written under it); a tap of the left button does the same.' },
      { keys: ['Hold ' + k(K.input.interact)], what: 'The action wheel: every option on the target, with the reasons for the greyed ones.' },
      { keys: [k(K.input.cancel)], what: 'Stop the work you are doing (walking away stops it too). One action is one job: the bar over the prompt names it, says which bout it is on (“Bout 1 of 2”) and the time left for the whole job at the present speed, and it stops when the job is done. Work that goes on until you stop (“Keep working the strip”) is its own choice in the wheel and says so. At the forge, the butcher’s block or the kiln the bar also says which step the bout is at.' },
      { keys: ['J', 'K'], what: 'While a bout of hands-on work runs, its little game beside the bar: J strikes as the needle crosses the gold, holds a steady hand or draws the bow; K covers the seed when sowing. Good strokes finish the bout sooner and make better work and more skill (the card tells how much); leave it be and the work runs as before. Paused, it waits. With no bout, J is the ledger and K the realm. Settings → Work games switches it off.' },
      { keys: [k(K.ui.rest)], what: 'Sleep or wait until a time you choose.' },
      // H1: Go to…
      { keys: [k(K.ui.goto)], what: 'Go to…: pick a place of your lands (home, your fields, the smithy, the mill, the market, the church, your lord, the next village) and the walk there is skipped: the time passes and you stand at its door. Not in a fight, with the host, bound or on hostile land.' },
      // overhaul: Send for…
      { keys: [k(K.ui.imports)], what: 'Send for…: a carter for goods, settlers and craftsmen for the places you hold, a hired hand for your household; and your people held by others (pay the ransom, send smugglers, or see where they are kept).' },
      { keys: [k(K.ui.whatNow)], what: 'What now? The next step of your task and what else is worth doing; choose one to be shown the way.' },
      { keys: [k(K.ui.task)], what: 'Your task: opens the card with the whole of what is asked of you, and closes it again.' },
      { keys: [k(K.ui.journal)], what: 'The journal: your tasks, who wants something of you (a gold ! over their head), what kind of day it is, the people you know (with Live as) and the places (each with Find).' },
    ],
  },
  {
    title: 'Fighting',
    rows: [
      { keys: [k(K.input.weapon)], what: 'Draw or put away your weapon; a fight draws it by itself.' },
      { keys: ['LMB'], what: 'Strike (weapon drawn, mouse looking). A tap is a quick blow; hold it for a big hit, and the longer you hold the harder it falls. The click that takes the mouse is never a blow.' },
      { keys: ['Click, click…'], what: 'Chains: strike again as a blow ends to follow it on. Each kind of weapon has its own: three clicks, two clicks and a hold, a click and a hold. The bar over the action names what comes next. A sword is even, an axe hooks and splits shields, a mace staggers, a spear keeps him off and sweeps his legs, a knife finds the gap, a greatsword cuts through several at once.' },
      { keys: ['RMB'], what: 'Guard with a weapon or shield (weapon drawn; a two-finger click on a Mac trackpad). With a bow: draw and aim along the crosshair.' },
      { keys: [k(K.input.strike), k(K.input.guard)], what: 'Fight from the keyboard alone (weapon drawn): J strikes (hold for a heavy blow, or to draw a bow and loose on release), K guards; while the mouse rests you turn to face the nearest foe. W A S D and Space as ever.' },
      { keys: ['S + J', 'A/D + J'], what: 'The line of a blow: S with it cuts low at the legs, A or D with it thrusts with the point (good against armor). In the saddle W with it comes down at the head.' },
      { keys: ['W + K', 'S + K'], what: 'The line of the guard: a guard covers its own line, the next mostly, the far one hardly at all (a shield covers the body whatever the guard). The bar over the action shows the line of the blow coming at you: match it.' },
      { keys: ['Hold J'], what: 'Break his shield: a heavy blow brought down on a raised shield hacks it through in a few strokes, an axe soonest. Cuts only spring back off it and leave you open; his blade springs back off yours the same way.' },
      { keys: ['K, then J'], what: 'Jab from behind your guard: short and quick, it slips past the edge of his shield. W or S with it goes high or low, where his guard is not. Your own shield wears too: a smith, a carpenter or an armory mends it.' },
      { keys: ['K in a swing'], what: 'Feint: check your own blow early; a foe who guarded against it is drawn wide, and your next blow finds him more surely.' },
      { keys: ['J after a parry'], what: 'Riposte: a guard raised just as the blow comes turns it aside; strike at once for a quicker, surer, harder answer. A tired arm is slow and weak: mind your breath.' },
      { keys: ['E at the stairs'], what: 'Walls and towers: at the foot of a flight of stairs (a door in every tower and gatehouse) E climbs to the wall-walk; up there you walk, shoot and fight, the parapet holds you, and E at a landing goes down (or jump down for a hard fall). A ladder in a storm lands you there too.' },
      { keys: ['RMB then LMB'], what: 'Bow: hold RMB to draw, click LMB to loose. The crosshair in the middle of the screen is where the arrow goes.' },
      { keys: [k(K.input.dodge)], what: 'Slip a blow: facing a foe you step aside the way the keys say (back, with none), running you roll; for a moment nothing can touch you. Strike out of it for a rushing blow, and a blow slipped just in time opens him to an answer.' },
      { keys: ['Guard + ' + k(K.input.dodge)], what: 'Drive him back: the shield in his face, or a boot without one. It opens his guard and does little harm.' },
      { keys: [k(K.input.sprint), 'LMB'], what: 'On a horse with a lance: gallop at someone and hold LMB to couch the lance.' },
    ],
  },
  {
    title: 'Time',
    rows: [
      { keys: [k(K.input.speed1), k(K.input.speed2), k(K.input.speed3)], what: 'Game speed 1×, 3×, 8× (refused while an enemy is close).' },
      { keys: [k(K.input.pause)], what: 'Pause.' },
    ],
  },
  {
    title: 'Books and pages',
    rows: [
      { keys: [k(K.ui.character)], what: 'Character: stats, skills, perks.' },
      { keys: [k(K.ui.inventory)], what: 'Inventory and equipment.' },
      { keys: [k(K.ui.family)], what: 'Family tree, household and House.' },
      { keys: [k(K.ui.ledger)], what: 'Ledger: holdings, dues, property, authority.' },
      { keys: [k(K.ui.map)], what: 'The map: your town live, the whole land farther out. Click to set your marker: it stands on the compass and in the world, and the card walks you there by the roads (Enter) or travels there. Wheel or + and − zoom, drag or the arrows move it; the Places tab at the left edge pulls out the list of places.' },
      { keys: [k(K.ui.chronicle)], what: 'The chronicle of your House and the land.' },
      { keys: [k(K.ui.journal)], what: 'The journal: tasks, today, the people you know, places.' },
      { keys: [k(K.ui.requests)], what: 'Requests and news: favours people have asked of you.' },
      { keys: [k(K.ui.character)], what: 'Wounds: a tab of the character sheet (also the red or gold mark under your name): what the blows left, and bind them.' },
      { keys: [k(K.ui.builder)], what: 'Builder mode (also on the dock): raise, upgrade, repair or pull down buildings on land you may build on.' },
      { keys: [k(K.ui.ruler)], what: 'Ruler mode (also on the dock): the seat of government of what you rule: research, troops, fields, trade, rivals.' },
      { keys: [k(K.ui.liveAs)], what: 'Live as the person under the cursor or in front of you: anyone alive, at any time (a card asks first; it can be turned off in the settings). Also in the wheel (Live as…), the journal’s people, the family page and the map.' },
      { keys: [k(K.ui.techs)], what: 'House techniques: what your House knows.' },
      { keys: [k(K.ui.politics)], what: 'Realm and politics: Houses, wars, claims, offices.' },
      { keys: [k(K.ui.command)], what: 'Command and army (the household page of the ledger when you have no troops).' },
      { keys: [k(K.ui.help)], what: 'This help.' },
      { keys: [k(K.ui.menu)], what: 'Free the cursor (it never opens the menu for that press); else close the top page; with nothing open, the pause menu.' },
    ],
  },
  {
    title: 'Inside pages',
    rows: [
      { keys: ['← →'], what: 'Switch the tab of a page (or 1–9).' },
      { keys: ['↑ ↓', 'PgUp', 'PgDn'], what: 'Move down a list or scroll.' },
      { keys: ['Enter'], what: 'Confirm; with a notice showing at the top of the screen, open the page it points to.' },
    ],
  },
];

/** Owner's pass (Dec 2026): all a hero run needs to know, on one page. */
export const HERO_CONTROL_GROUPS: readonly ControlGroup[] = [
  {
    title: 'Moving',
    rows: [
      { keys: ['W', 'A', 'S', 'D'], what: 'W and S go forward and back; A and D turn you, and bend your way while you run. With your weapon drawn on foot they step aside. The mouse (or ← →) turns the view.' },
      { keys: [k(K.input.sprint)], what: 'Hold it with W to run. On a horse: gallop. (Shift does the same.)' },
      { keys: ['F'], what: 'Mount or dismount the horse beside you.' },
      { keys: ['X'], what: 'Whistle for your horse: one press, and she comes to you.' },
    ],
  },
  {
    title: 'Doing',
    rows: [
      { keys: ['E'], what: 'Do, talk, take, search. Hold it for every choice.' },
      { keys: ['Tab'], what: 'The quick menu: a number takes a weapon in hand, binds a wound or eats.' },
      { keys: ['Z'], what: 'Sleep, or wait for an hour.' },
    ],
  },
  {
    title: 'Fighting',
    rows: [
      { keys: ['G'], what: 'Draw or put away your weapon.' },
      { keys: ['LMB', 'J'], what: 'Strike; hold for a big blow. Clicks and holds in a row make chains, and every kind of weapon has its own. It wears the weapon: a smith mends it.' },
      { keys: ['RMB', 'K'], what: 'Guard; a strike from behind it is a quick jab. With a bow: draw, then the left button looses.' },
      { keys: ['Space'], what: 'Slip a blow, the way W A S D say. Best against swords and axes: a spear reaches after you, so guard against it. With the guard up: drive him back with the shield, or kick.' },
      { keys: [`${k(K.input.sprint)} + Space`, 'LMB'], what: 'Leaping strike: run, jump, and strike in the air. It floors the man it hits; a miss leaves you open.' },
      { keys: ['1 – 6'], what: 'The quick bar at the foot of the screen: weapons, bandage, salve, food, drink. Choose what lies there under Gear and bag.' },
      { keys: ['Q', 'V'], what: 'Your two skills, once you have learned them.' },
      { keys: ['C'], what: 'Command: your own men, or your part of the host in a battle.' },
    ],
  },
  {
    title: 'Pages',
    rows: [
      { keys: ['U'], what: 'You: the story, tasks, gear and skills.' },
      { keys: ['I'], what: 'Your bag: food, goods, what you picked up.' },
      { keys: ['M'], what: 'The map. Click to set a marker, Enter to walk to it.' },
      { keys: ['Alt'], what: 'Free the cursor for the buttons on the screen.' },
      { keys: ['Esc'], what: 'Close a page; with none open, the menu. Every key can be changed there, under Settings.' },
    ],
  },
];

export interface HelpSection { title: string; paragraphs: string[] }

export const BASICS: readonly HelpSection[] = [
  {
    title: 'The first days',
    paragraphs: [
      'You begin as a child of twelve in a peasant household. Nobody expects glory of you yet: be useful. Your task is written in the top left corner of the screen, with the next step and how to do it; a gold marker in the world, the compass ribbon at the top and the minimap show where it is. Y asks “what now?” whenever you are lost; O opens the journal.',
      'Point the cursor at something: its name and what you can do there appear beside it. Walk up and press E. Reaping, hauling, tending beasts and fetching water earn the household’s keep, a few pence of your own, and skill that you will need later.',
      'Watch the four little signs under your name: hunger, rest, warmth and mood. A gold sign means you will soon need to eat, sleep, get warm or cheer up; a red one means now. Z sleeps; the bread in your inventory (I) feeds you.',
      'A day lasts thirty minutes at normal speed (about twenty of them in daylight) and a year is sixteen days. Do not hurry: use 3× or 8× when you are only waiting, and drop to 1× when you work or fight. When you sleep, the day is written up: what you did, what it earned and what tomorrow holds.',
    ],
  },
  {
    title: 'Starting as a lord',
    paragraphs: [
      'On the New run page you may begin as a lord instead of being born into a family: a grown holder of a manor, with its fields, purse and men to order from the seat of government (U) from the first morning, and a first day that teaches the ruling (hear your steward, set the fields, put your purse to work, drill at the yard). The birth lottery with the Legacy shop is the default.',
      'A lord has no chores, duties or errands: he manages. Under the tracked steps the tracker lists the matters of the realm that want his decision (raiders on the lands, the host in the field, works standing idle, fields with no crop named, no research under way, a thin treasury, people in want, a petition), dangers first and glowing; click one to open the page where it is decided.',
    ],
  },
  {
    title: 'Duties of your station',
    paragraphs: [
      'Someone with no master to set the day still has the work of their station, one duty at a time through the working day: a knight rides the bounds, trains the men at the yard, sees to his arms at the forge or stands the watch; a soldier guards, patrols and drills; a priest keeps the church and visits the sick; a healer tends whoever is ailing; a master craftsman works at his own bench. A tradesman is not asked to choose his path again.',
      'If the tracker is crowded, the Settings page (Interface) has a Compact HUD: flat soft cards, narrower columns and a slim button bar.',
    ],
  },
  {
    title: 'Growing up',
    paragraphs: [
      'At fourteen you choose a field: the Career page (the Career paths button on the Character page, Tab, or Think about your career in the action wheel) lists the trades, the Church, the army and service that your birth allows. Each rewards different skills; practice at the work raises them, and every fifth level offers a perk.',
      'On holy days (the fourth day of each season) men and youths practise archery at the butts after Mass. It is the cheapest way to learn the bow.',
      'You may talk to anybody. Opinion matters: people who like you will trade fairly, marry you, speak for you and take your side in a quarrel.',
    ],
  },
  {
    title: 'Money, land and the House',
    paragraphs: [
      'Everything is paid in coins. Bread is about 3, water 2, meat 10; a day\'s work earns about 16, and a plain sword costs 200. Your household’s holdings, its dues to the lord and what you own are in the Ledger (J). Your family and the House that bears your name are on H.',
      'You may live as anyone alive, at any time: press V looking at someone (or choose Live as… in the wheel, the journal’s people, the family page, or a place’s people on the map). The camera glides to them when they are near and the screen fades when they are far; a card says who you are now and what they were doing. The one you leave goes on with their life. When you die, choose anyone to go on as: your family and House first, then people near, or search everyone alive. The run ends only when you give it up, and your Legacy gold carries over.',
    ],
  },
];

export const HERO_BASICS: readonly HelpSection[] = [
  {
    title: 'What to do',
    paragraphs: [
      'You are one man with a sword in somebody else’s service. The card in the top left corner says what to do next, and a gold marker in the world and on the compass shows where. Your own page (U) keeps the story: the chapters so far, and the side quests people tell you about.',
      'Press E on people, doors, bushes and beasts. Press M for the map, click where you want to go, and Enter walks you there along the roads.',
      'Eat when the bread sign under your name turns gold, sleep (Z) when the moon does. A day lasts thirty minutes.',
    ],
  },
  {
    title: 'The open road',
    paragraphs: [
      'Between the villages there are berries in the hedges, deer, boar and hare to hunt (kill one and E takes the meat), and people: carters with goods, pilgrims, lords in carriages with mounted knights about them, and robbers who want your purse.',
      'You can strike anybody. A villager who is hit runs or falls on his knees, and those who see it are frightened for a while; knights and guards fight you. You can stop a carriage, kill its guard and empty it.',
      'It is remembered. Every place has an opinion of you, and it is worst where your victims came from: dearer prices, worse words, and in the end a shut gate and men who attack you on sight. Good deeds, gifts and amends mend it.',
      'Make a campfire anywhere in the open (the wheel on yourself) and cook what you have hunted: raw meat fills you half as well and may turn your stomach, a hot meal mends you. Pitch a tent by it and sleep. Others camp by the road too: traders, pilgrims and envoys will share their pot, robbers will want your purse.',
      'The lord’s men walk his roads and the edge of his villages. They ask a stranger with a drawn sword or a company at his back who he is; if your lord is at war with theirs, they attack once you are past their line and seen. By night, or on soft feet, they see less.',
      'A walled city takes a levy at the gate, once a day. The wardens stop you; pay, or turn round. Run past them and they come after you.',
    ],
  },
];

export const COMBAT_HELP: readonly HelpSection[] = [
  {
    title: 'Blows and guards',
    paragraphs: [
      'There is no health bar that refills: blows leave wounds, and wounds bleed, fester and mend over days. The red drop under your health shows the blood you have left; bind your wounds on the Wounds page of the character sheet (Tab, or the mark under your name) or ask a healer. Stamina pays for every swing, guard and roll: when you are out of breath you can only walk.',
      'Tap the left mouse button (or J) for a quick blow, hold it for a heavy one that costs more breath. Hold the right button (or K) to guard; a shield helps a great deal, and armor turns edges. Space rolls out of the way.',
    ],
  },
  {
    title: 'Bows',
    paragraphs: [
      'With a bow or crossbow in hand, hold the right button to draw. A ring closes on the reticle as the string comes back; at the centre the aim is steady and holding on tires the arm. Click the left button to loose. Arrows drop over distance: aim a little high at a far target.',
    ],
  },
  {
    title: 'When you are down',
    paragraphs: [
      'A heavy blow can knock you down. While you lie there you cannot act; bleeding goes on. Friends, a lord’s men or the enemy’s mercy may decide how it ends. A yielded noble is held for ransom rather than killed.',
    ],
  },
];

export const REALM_HELP: readonly HelpSection[] = [
  {
    title: 'Lords, wars and levies',
    paragraphs: [
      'When your lord goes to war he calls the levy: every man from fifteen to sixty on his manors. A notice tells you; open Command and army (C) and march to the muster or refuse and pay for it. In an army you fight where your rank puts you, and your rank decides whom you command.',
      'In a host marching on a place, the card at the left of the screen shows its companies, each under a captain with a task: bows on the walls, the ram at the gate, ladders, the charge, the reserve. Change a task at any time, even in the storm; Storm now sends the host in by day, Sound the retreat (two clicks) breaks off in good order. C opens the tactical view if you command men. The main menu has a scenario that puts you in such a host: 250 against a castle of 300.',
      'Raiders burn villages and carry off herds and people; castles and walled towns are besieged and starved or stormed. Stay near the walls when armies are about.',
    ],
  },
  {
    title: 'Politics and techniques',
    paragraphs: [
      'The Realm page (K) shows where your House stands: its liege, vassals, claims, wars and the letters that reach you. Posts such as reeve or alderman are filled by election or appointment; you may stand for them. What you may command grows with your station: a household, a manor, a barony, a crown.',
      'Techniques live in people, not in books alone: the House tree (T) shows what your House knows and how to learn the next. Practise a craft or study at a school and the knowledge is yours; if its last master dies it can be lost.',
    ],
  },
  {
    title: 'Requests',
    paragraphs: [
      'People will ask you for things: a fetched sack, a quarrel settled, a debt. The Requests page (F2) is your journal of them; a dot on its dock button means somebody waits. Doing right by people earns opinion, pence and points.',
    ],
  },
];
