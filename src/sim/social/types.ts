// CONTRACT (wave 2) — conversations, opinions and relationships (SPEC §5 Social, §18 Lively NPCs).
// Implemented by src/sim/social/** (`installSocial`). Other systems add conversation options by
// registering TopicProviders (the economy adds "Ask for work", "Trade…"; politics adds proposals).
//
// A conversation runs in action time (calendar slowed 20×): starting one sets it, ending clears it.
import type { UiRequest } from '../actions';
import type { PersonId } from '../state';

export type Tone = 'neutral' | 'friendly' | 'warm' | 'flirt' | 'wary' | 'cold' | 'angry' | 'afraid' | 'pleased' | 'sad';

export interface DialogueLine {
  speaker: PersonId;
  text: string;
  tone?: Tone;
}

export type OptionKind =
  | 'chat' | 'ask' | 'news' | 'trade' | 'work' | 'learn' | 'court' | 'marry' | 'family' | 'request'
  | 'favour' | 'gift' | 'flatter' | 'insult' | 'threaten' | 'bribe' | 'persuade' | 'manage' | 'leave';

export interface DialogueOption {
  /** Unique within the conversation's current list. */
  id: string;
  /** Filled in by the social system. */
  provider: string;
  label: string;
  kind: OptionKind;
  enabled: boolean;
  reason?: string;
  /** Chance of success 0..1 when the option is a check (shown to the player). */
  chance?: number;
  /** Sort order within the list (higher first). */
  priority?: number;
  data?: unknown;
}

export interface Conversation {
  id: number;
  actor: PersonId;
  with: PersonId;
  lines: DialogueLine[];
  options: DialogueOption[];
  /** Their opinion of the actor (−100..100) and how much it moved during this conversation. */
  opinion: number;
  opinionDelta: number;
  mood: 'friendly' | 'neutral' | 'wary' | 'hostile';
  /** "your father", "the reeve", "a stranger". */
  relation: string;
  ended: boolean;
  /** Menu page the built-in topics are showing ("root", "chat", "ask", "say", "favour", "gift", "court", "family"). Optional for UIs. */
  page?: string;
  /** Title of that page ("Pass the time of day", "Speak your mind"). */
  pageLabel?: string;
}

export interface TopicReply {
  lines: DialogueLine[];
  /** Opinion change of the other person towards the actor. */
  opinion?: number;
  end?: boolean;
  /** Open a panel (trade, jobs…) — the conversation stays open underneath unless `end`. */
  ui?: UiRequest;
  /** Short code for why the opinion moved ("gift", "insult"…); kept in the NPC's memory of the actor. */
  reason?: string;
  /** Change to the NPC's mood need (−1..1 scale of the 0..1 need). */
  mood?: number;
}

export interface TopicProvider {
  readonly id: string;
  options(conv: Readonly<Conversation>, out: DialogueOption[]): void;
  choose(conv: Readonly<Conversation>, option: DialogueOption): TopicReply;
}

export type RelationKind =
  | 'spouse' | 'betrothed' | 'parent' | 'child' | 'sibling' | 'kin' | 'in_law' | 'friend' | 'lover' | 'rival'
  | 'enemy' | 'lord' | 'vassal' | 'employer' | 'employee' | 'master' | 'apprentice' | 'neighbour';

export interface RelationView {
  person: PersonId;
  kinds: RelationKind[];
  /** "your sister", "Wat's apprentice". */
  label: string;
  /** Their opinion of the subject and the subject's of them. */
  theirOpinion: number;
  myOpinion: number;
}

export interface Courtship {
  a: PersonId;
  b: PersonId;
  /** 0..1 how far it has gone; marriage can be proposed at 1. */
  progress: number;
  /** Families' consent still outstanding (minors, nobles, serfs need the lord's leave — merchet). */
  needsConsentFrom: PersonId[];
  /** Consents already given. */
  consentGiven?: PersonId[];
  /** Promised in marriage (an arranged match for a ward below the age to wed); the wedding follows by itself. */
  betrothed?: boolean;
}

export interface Result { ok: boolean; reason?: string }

export type BarkSituation =
  | 'greet' | 'greet_superior' | 'greet_kin' | 'busy' | 'working' | 'bump' | 'weather' | 'holy_day'
  | 'market' | 'night' | 'fear' | 'angry' | 'thanks' | 'farewell' | 'idle';

/** One line of market gossip supplied by the economy: how dear a good is against its reference price. */
export interface PriceTip {
  /** Good id ("wheat"). */
  good: string;
  /** −1 (very cheap) … +1 (very dear) against the reference price. */
  trend: number;
  /** Current price in pence per unit, if known. */
  price?: number;
}

/** Optional links other modules set so social stays decoupled from them (`SocialApi.setHooks`). */
export interface SocialHooks {
  /** Economy: move goods or money between two people (carry limits, equipment…). Without it gifts move Person.money / Person.inventory directly. */
  giveHook?: (from: PersonId, to: PersonId, key: string | 'money', qty: number) => Result;
  /** Economy: display name and reference value (pence per unit) of an item key. */
  itemInfoHook?: (key: string) => { name: string; value: number } | null;
  /** Economy: market gossip for a settlement ("wheat is dear"). */
  priceTipsHook?: (settlement: number) => PriceTip[];
  /** Agents/player: is this person awake and able to talk right now? Default: asleep at night unless on watch. */
  awakeHook?: (person: PersonId) => boolean;
  /** Economy/player: standing (1..8) the clothes someone wears suggest to strangers. Default: rank tier shaded by wealth. */
  dressTierHook?: (person: PersonId) => number;
  /**
   * Economy: bind a youth to a master craftsman as an apprentice (parent and master have agreed). With `dryRun` it only
   * says whether that could be done and at what premium (pence). Without the hook social moves the youth into the
   * master's household itself and pays a premium of its own from the youth's household purse.
   */
  apprenticeHook?: (youth: PersonId, master: PersonId, dryRun?: boolean) => Result & { premium?: number };
  /** Economy (Dec 2026): what someone calls out to a passer-by who carries a thing they want, or to whom they would sell; null for nothing. */
  offerHook?: (speaker: PersonId, listener: PersonId) => string | null;
}

export interface SocialApi {
  // conversations
  start(actor: PersonId, other: PersonId): Conversation | Result;
  choose(conversation: number, optionId: string): Conversation;
  end(conversation: number): void;
  current(): Conversation | null;
  registerTopic(provider: TopicProvider): () => void;

  // opinions and relationships
  /** What `of` thinks of `about` (−100..100), including kinship, rank and reputation. */
  opinion(of: PersonId, about: PersonId): number;
  adjustOpinion(of: PersonId, about: PersonId, delta: number, reason: string): void;
  relations(person: PersonId): RelationView[];
  /** How `viewer` would describe `other` ("your father", "Agnes, the alewife"). */
  relationLabel(viewer: PersonId, other: PersonId): string;

  // courtship and marriage
  courtship(a: PersonId, b: PersonId): Courtship | null;
  /** Ask `b` to marry `a` (needs courtship complete and consents). */
  propose(a: PersonId, b: PersonId): Result;
  /** A household head arranges a match for a ward (child, sibling) — SPEC §15 marriage. */
  arrangeMatch(head: PersonId, ward: PersonId, partner: PersonId): Result;
  /** Suitable partners for someone, best first (age, rank, kinship, distance). */
  matchCandidates(person: PersonId, limit?: number): PersonId[];

  // flavour
  /** A short line an NPC says aloud (speech bubble), or null to stay quiet. */
  bark(speaker: PersonId, situation: BarkSituation, listener?: PersonId): string | null;
  /** Local news and rumours in a settlement (recent chronicle, prices, deaths, weddings…). */
  news(settlement: number, limit?: number): string[];

  /** Links to other modules (see SocialHooks); merges into the current hooks. */
  setHooks?(hooks: SocialHooks): void;
}
