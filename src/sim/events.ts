// Events emitted by the simulation (consumed by UI, chronicle, audio, tests). Payloads carry ids,
// never live entity references, so listeners cannot mutate sim state by accident.
import type { RankTier, SkillId } from '../core/domain';
import type { ActionEvent, UiRequest } from './actions';
import type { CareerId } from './careers';
import type { Speed } from '../core/time';
import type { DayInfo, HourInfo, SeasonInfo, SkipKind, YearInfo } from './clock';
import type { ChronicleEntry, DeathCause, PersonId, ScoreKind, TitleId } from './state';

export type SimEvents = {
  birth: { person: PersonId; mother: PersonId; father: PersonId; settlement: number };
  death: { person: PersonId; cause: DeathCause; age: number; wasHead: boolean };
  marriage: { a: PersonId; b: PersonId; settlement: number };
  inheritance: { from: PersonId; to: PersonId; title: TitleId };
  rankChanged: { person: PersonId; from: RankTier; to: RankTier };

  runStarted: { seed: string; player: PersonId };
  /** The player's character died; `eligible` lists who may be taken over (empty ⇒ game over follows). */
  playerDied: { person: PersonId; cause: DeathCause; eligible: PersonId[] };
  playerSwitched: { from: PersonId; to: PersonId; reason: 'death' | 'voluntary' };
  gameOver: { reason: 'extinct' | 'abandoned'; score: number; bestScore: number; bestContinentPct: number; legacyGold: number };
  points: { kind: ScoreKind; amount: number; reason: string; total: number };

  hourStarted: HourInfo;
  dayStarted: DayInfo;
  seasonStarted: SeasonInfo;
  yearStarted: YearInfo;
  speedChanged: { speed: Speed; paused: boolean };
  skip: { phase: 'start' | 'end' | 'timeout' | 'cancel'; kind: SkipKind; label: string };

  // ---- wave 2 (gameplay) ----
  /** Timed/instant actions of the player (sim/actions.ts). */
  action: ActionEvent;
  /** A system asks the UI to open a panel. */
  ui: UiRequest;
  /** A line for the HUD message feed. `person` = whom it concerns (the player if omitted). */
  notify: { kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest' | 'social'; text: string; person?: PersonId; ref?: string };
  /** Something heard at a place (a smith's hammer, a falling tree, a house coming down): `sfx` one of the UI's effects, `reach` in metres. */
  /** Somebody not the player cut a tree through (sim/mishaps): the logs lie where it fell. */
  treeFelled: { id: number; x: number; z: number; scale: number; kind: string; by: PersonId };
  noise: { sfx: string; x: number; z: number; gain: number; reach: number; pitch?: number };
  /** Skill level gained (perk choice at 5/10/15/20). */
  skillLevel: { person: PersonId; skill: SkillId; level: number; perkChoice: boolean };
  careerChanged: { person: PersonId; from: CareerId; to: CareerId; stage: number };
  /** Goods or money changed hands (markets, shops, barter). `seller` 0 = a market's stock. */
  trade: { buyer: PersonId; seller: PersonId; settlement: number; item: string; qty: number; pence: number };
  /** A host drawn up before a place goes in: the trumpets (combat/muster.ts). */
  stormBegun: { settlement: number };
  conversation: { phase: 'start' | 'end'; id: number; actor: PersonId; with: PersonId };
  /** Opinion change worth showing ("Agnes likes that"). */
  opinion: { of: PersonId; about: PersonId; delta: number; reason: string };
  travel: { phase: 'start' | 'arrive' | 'encounter' | 'cancel'; to: number; encounter?: string };

  // ---- wave 3 (conflict, politics, happenings) ----
  war: { phase: 'declared' | 'ended'; war: number; attackers: number[]; defenders: number[]; winner?: 'attackers' | 'defenders' | 'white_peace' };
  battle: { war: number; x: number; z: number; settlement: number; attacker: number; defender: number; attackerWon: boolean; dead: number; playerPresent: boolean };
  siege: { phase: 'start' | 'fell' | 'lifted'; settlement: number; besieger: number };
  raid: { settlement: number; raider: number; burned: number; stolen: number; captives: number };
  fightEnded: import('./wave3').FightResult;
  /** Hero pass (sim/hero): somebody was struck down in a fight, and by whom (0 = a beast, an arrow from the walls). */
  slain: { victim: PersonId; killer: PersonId; elite: boolean; /** Where he lies. */ x?: number; z?: number };
  /** Hero pass, second round: a beast killed in a fight (its kind, who killed it, where). */
  /** `owner`: the household it belonged to; `livery`: the public stable's building id (owner's pass, Dec 2026). */
  'beast-slain': { kind: string; killer: PersonId; x: number; z: number; id?: number; owner?: number; livery?: number };
  /** Hero pass: the hero fell (spared, as on the gentlest difficulty): the hero module takes them to recover. */
  heroFell: { person: PersonId };
  captured: { captive: PersonId; captor: PersonId; ransom: number };
  /** A House changed its stance to another (oaths, alliances, truces). */
  stance: { a: number; b: number; stance: import('./wave3').Stance };
  office: { person: PersonId; office: string; place: number; gained: boolean };
  happening: { phase: 'start' | 'end'; id: number; kind: string; settlement: number; text: string };
  /** An NPC asks the player for something (SPEC §18). */
  request: { id: number; from: PersonId; text: string };
  tech: { house: number; tech: string; person: PersonId };

  // ---- clarity pass ----
  objective: { phase: 'added' | 'progress' | 'done' | 'failed' | 'expired'; id: number; title: string };
  /** The player's day closed (they slept, or midnight passed): the summary is ready (objectives.daySummary). */
  dayEnd: { day: number };
  // ---- civilization pass (docs/CIV.md) ----
  /** A construction site changed (src/sim/construction). */
  construction: { phase: 'placed' | 'started' | 'progress' | 'done' | 'cancelled' | 'stalled'; site: number; building: number; settlement: number; kind: string; work: 'build' | 'upgrade' | 'repair' | 'demolish'; house: number };
  /** News of the realm and its neighbours (src/sim/realm): rivals' works, research, troops, wars. */
  news: { id: number; kind: string; house: number; settlement: number; text: string; threat: number };
  /** A research project changed (src/sim/realm). */
  research: { phase: 'started' | 'done' | 'stalled' | 'abandoned'; project: number; tech: string; house: number; researcher: number };
  /** Trespass on someone's land (src/sim/territory): seen, warned, escorted, attacked, captured, released. */
  trespass: { phase: 'seen' | 'warned' | 'escorted' | 'left' | 'attacked' | 'captured' | 'released' | 'escaped'; person: number; house: number; settlement: number; level: 'private' | 'hostile' };

  /** Something worth an immediate autosave happened. */
  important: { reason: string };
  saved: { records: number; bytes: number; ms: number };
  chronicle: ChronicleEntry;
};
