// The variant builder of Create Game. A player picks a variant's suits and rules, and the builder
// writes its recipe. Every recipe that the server accepts is a variant: the server gives a recipe
// that the catalog does not have an ID and a name the first time that a table uses it.

import { pluralize } from "@hanabi-live/client-core/utils.ts";
import type {
  BasicRank,
  catalogSpecialRankSchema,
  ClueRank,
  ExpertCard,
  ExpertRules,
  RankModifier,
  RecipeFlag,
  RecipeSuit,
  Suit,
  SuitFlag,
  SuitIndex,
  Variant,
} from "@hanabi-live/game";
import {
  COLORS_MAP,
  createSuitsVariant,
  createVariant,
  DARK_SUIT_KEY_SUFFIX,
  DEFAULT_CARD_RANKS,
  DEFAULT_VARIANT_ID,
  doesCardMatchClueColor,
  doesCardMatchClueRank,
  EVEN_RANK_CLUE,
  formatRecipe,
  getKeyRecipeSuit,
  getLightSuitKey,
  getNumCopiesOfCard,
  getRecipeSuitKey,
  getRecipeSuitNames,
  getSuitsById,
  isDarkSuitKey,
  MAX_DECK_SIZE,
  MAX_RANK,
  MAX_SUITS,
  MIN_CARDS_DEALT,
  NORMAL_SUIT_IDS,
  normalizeExpertRules,
  ODD_RANK_CLUE,
  parseRecipe,
  RECIPE_ABUNDANT_RANK,
  RECIPE_CRITICAL_RANK,
  RECIPE_DECEPTIVE_RANK,
  RECIPE_FLAG_NAMES,
  RECIPE_SCARCE_RANK,
  RECIPE_SUIT_FLAG_SEPARATOR,
  recipeFlagSchema,
  suitFlagSchema,
  SUITS_MAP,
  UNKNOWN_SUIT_ID,
} from "@hanabi-live/game";
import { ReadonlySet } from "complete-common";
import type { z } from "zod";
import { getRulesProblem } from "./variantBlockReasons.ts";
import {
  describeSuit,
  FLAGS,
  getAbundantDescription,
  getClueText,
  getColorKey,
  getCriticalDescription,
  getInvertedDescription,
  getReversedDescription,
  getSpecialRankDescription,
  SCARCE_ONES_DESCRIPTION,
  touchesSpecially,
} from "./variantDescriptions.ts";

export type { RecipeFlag } from "@hanabi-live/game";

/** The most normal suits that a deck can have. A larger deck needs another suit. */
const MAX_NORMAL_SUITS = NORMAL_SUIT_IDS.length;

const NORMAL_SUITS = new ReadonlySet<string>(NORMAL_SUIT_IDS);

/** The suits that the builder lists first, since many variants use them. */
const SPECIAL_SUIT_IDS = new ReadonlySet([
  "bk",
  "br",
  "brra",
  "nu",
  "om",
  "or",
  "pi",
  "pr",
  "ra",
  "wh",
  "whpi",
]);

/** The rules about every clue, of either type. */
const ALL_CLUE_FLAGS = new ReadonlySet<RecipeFlag>([
  "alt",
  "cowpig",
  "duck",
  "emptyclues",
  "starved",
]);

/** The rules about color clues. */
const COLOR_CLUE_FLAGS = new ReadonlySet<RecipeFlag>(["cb", "cm"]);

/** The rules that take away the rank clues, or leave them touching nothing. */
const NO_RANK_CLUE_FLAGS = [
  "nb",
  "nm",
  "syn",
] as const satisfies readonly RecipeFlag[];

/** The rules that decide which cards a rank clue touches. */
const RANK_TOUCH_FLAGS = [
  "oe",
  "funnels",
  "chimneys",
] as const satisfies readonly RecipeFlag[];

/**
 * The rules about rank clues, of which at most one can be on. Without rank clues that touch cards,
 * another such rule changes nothing, and two rules cannot both decide which cards a rank clue
 * touches. Number Blind is the exception: see `EMPTY_CLUES_PAIRS`.
 */
export const RANK_CLUE_FLAGS = [
  ...NO_RANK_CLUE_FLAGS,
  ...RANK_TOUCH_FLAGS,
] as const satisfies readonly RecipeFlag[];

function isRankClueFlag(flag: RecipeFlag): boolean {
  return (RANK_CLUE_FLAGS as readonly RecipeFlag[]).includes(flag);
}

/** The rules that change the number of cards in each hand. */
const HAND_FLAGS = new ReadonlySet<RecipeFlag>(["extracard", "lesscard"]);

/** The groups of suits that the builder shows, in order. */
export type SuitGroup =
  | "normal"
  | "special"
  | "dark"
  | "ambiguous"
  | "dualColor"
  | "ambiguousDualColor"
  | "matryoshka";

/** A suit that a player can add to a deck. */
export interface SuitPart {
  /** The suit's ID in a recipe, such as "ra.dark". */
  readonly id: string;
  readonly suit: Suit;
  readonly group: SuitGroup;
}

/**
 * A rule that gives a rank the rule of a suit, such as Pink for Pink-Ones or Orange for
 * Orange-Ones, or Deceptive.
 */
export interface SpecialRankRule {
  /** The suit's ID, or the code of Deceptive. */
  readonly code: string;
  readonly name: string;

  /** The suit whose rule the rank takes. Deceptive has none. */
  readonly suit: Suit | undefined;
  readonly description: string;

  /**
   * Whether the variant has no clue for the rank, as the engine decides: a rank that every rank
   * clue touches, or none, or that Deceptive touches with other clues.
   */
  readonly removesRankClue: boolean;
}

export interface FlagPart {
  readonly flag: RecipeFlag;
  readonly name: string;
  readonly icon: string;
  readonly description: string;
}

/** The parts that a variant can have. */
export interface Parts {
  readonly suits: readonly SuitPart[];
  readonly specialRanks: readonly SpecialRankRule[];
  readonly allClueFlags: readonly FlagPart[];
  readonly colorClueFlags: readonly FlagPart[];
  readonly rankClueFlags: readonly FlagPart[];

  /** The rules that change how cards are played, and when the game ends. */
  readonly playFlags: readonly FlagPart[];
  readonly handFlags: readonly FlagPart[];
}

/**
 * What the player chose. The deck is the list of its suits, in the order of the recipe, so that the
 * builder writes back each recipe that it reads.
 */
export interface Choice {
  /**
   * The number of suits that the player wants. The deck has fewer suits when there are not enough
   * normal suits to fill it, such as for 8 suits without a special suit.
   */
  readonly expert?: ExpertRules;
  readonly numSuits: number;

  /**
   * The suits of the deck. The builder names each by its key in `getSuitsById`, such as "ra.dark"
   * (see `getRecipeSuitKey`).
   */
  readonly suits: readonly RecipeSuit[];

  /** The special ranks, in the order that the player added them. */
  readonly specialRanks: readonly RankModifier[];

  /** The ranks with one copy in each suit, from the lowest up. */
  readonly criticalRanks: readonly number[];
  readonly scarceOnes: boolean;

  /** The ranks with one more copy in each suit, from the lowest up. */
  readonly abundantRanks: readonly number[];
  readonly flags: ReadonlySet<RecipeFlag>;
}

let parts: Parts | undefined;

/** The suits and rules that recipes can use. */
export function getParts(): Parts {
  parts ??= readParts();
  return parts;
}

function readParts(): Parts {
  const suits: SuitPart[] = [];
  const specialRanks: SpecialRankRule[] = [];
  for (const suit of SUITS_MAP.values()) {
    const { id } = suit;
    if (id === UNKNOWN_SUIT_ID || suit.reversed) {
      continue;
    }
    suits.push({
      id,
      suit,
      group: getSuitGroup(id, suit),
    });

    // A rank can take the rule of a suit that clues touch in a special way, or of an inverted suit,
    // as the engine allows.
    if (
      !(touchesSpecially(suit) || suit.inverted)
      || suit.oneOfEach
      || suit.prism
    ) {
      continue;
    }
    specialRanks.push({
      code: id,
      name: suit.displayName,
      suit,
      description: getSpecialRankDescription(suit, undefined),
      removesRankClue: suit.allClueRanks || suit.noClueRanks,
    });
  }
  specialRanks.push({
    code: RECIPE_DECEPTIVE_RANK,
    name: "Deceptive",
    suit: undefined,
    description: getSpecialRankDescription(undefined, undefined),
    removesRankClue: true,
  });

  const flags = recipeFlagSchema.options.map((flag) => ({
    flag,
    name: RECIPE_FLAG_NAMES[flag],
    ...FLAGS[flag],
  }));
  return {
    // The builder shows each group in a row of its own, so their order in the list does not matter.
    suits: [
      ...suits.filter(({ group }) => !isDualColorGroup(group)),
      ...suits
        .filter(({ group }) => isDualColorGroup(group))
        .toSorted(compareDualColors),
    ],
    specialRanks,
    allClueFlags: flags.filter(({ flag }) => ALL_CLUE_FLAGS.has(flag)),
    colorClueFlags: flags.filter(({ flag }) => COLOR_CLUE_FLAGS.has(flag)),
    rankClueFlags: flags.filter(({ flag }) => isRankClueFlag(flag)),
    playFlags: flags.filter(
      ({ flag }) =>
        !ALL_CLUE_FLAGS.has(flag)
        && !COLOR_CLUE_FLAGS.has(flag)
        && !isRankClueFlag(flag)
        && !HAND_FLAGS.has(flag),
    ),
    handFlags: flags.filter(({ flag }) => HAND_FLAGS.has(flag)),
  };
}

/**
 * What a variant adds to a game without a variant, one sentence or more for each part, for its
 * tooltip in the menu of curated variants. A suit's line says only which clues touch it, since the
 * menu has no room for why a variant uses it. It starts with the suit's name when the deck has more
 * than one special suit. Otherwise, the variant's name already names the suit, as the builder's
 * tooltip of a suit does.
 */
export function getRecipeDescription(recipe: string): readonly string[] {
  const choice = getChoice(recipe);
  const lines: string[] = [];
  const namesSuits = choice.suits.filter((suit) => !isNormal(suit)).length > 1;
  for (const recipeSuit of choice.suits) {
    const suit = getSuitsById().get(getRecipeSuitKey(recipeSuit));
    if (suit === undefined) {
      continue;
    }
    const name = suit.displayName;
    if (!isNormal(recipeSuit)) {
      const description = describeSuit(suit, getClueText(suit));
      lines.push(namesSuits ? `${name}: ${description}` : description);
    }
    if (recipeSuit.flags.includes(suitFlagSchema.enum.rev)) {
      lines.push(getReversedDescription(name));
    }
    if (recipeSuit.flags.includes(suitFlagSchema.enum.inv)) {
      lines.push(getInvertedDescription(`a ${name} card`));
    }
  }
  for (const { rank, code } of choice.specialRanks) {
    lines.push(getSpecialRankDescription(getSuitsById().get(code), rank));
  }
  for (const rank of choice.criticalRanks) {
    lines.push(getCriticalDescription(rank));
  }
  if (choice.scarceOnes) {
    lines.push(SCARCE_ONES_DESCRIPTION);
  }
  for (const rank of choice.abundantRanks) {
    lines.push(getAbundantDescription(rank));
  }
  for (const flag of choice.flags) {
    lines.push(FLAGS[flag].description);
  }
  return lines;
}

function getSuitGroup(id: string, suit: Suit): SuitGroup {
  if (NORMAL_SUITS.has(id)) {return "normal";}
  if (isDarkSuitKey(id)) {
    return "dark";
  }
  if (SPECIAL_SUIT_IDS.has(id)) {
    return "special";
  }
  // Every other suit takes the clues of other colors: one, such as Tomato (Red), or several, such
  // as Tangerine (Red and Yellow).
  if (MATRYOSHKA_SUIT_IDS.has(id)) {
    return "matryoshka";
  }
  if (suit.clueColors.length === 1) {
    return "ambiguous";
  }
  return hasEarlierTwin(id, suit) ? "ambiguousDualColor" : "dualColor";
}

function isDualColorGroup(group: SuitGroup): boolean {
  return group === "dualColor" || group === "ambiguousDualColor";
}

/**
 * Whether a dual-color suit that comes earlier in "suits.json" takes the same colors, such as Peach
 * for Tangerine. The builder shows the first suit of such a pair with the other dual-color suits,
 * and the second one apart, as it shows Tomato apart from Red.
 */
function hasEarlierTwin(id: string, suit: Suit): boolean {
  const key = getColorKey(suit);
  for (const other of SUITS_MAP.values()) {
    if (other.id === id) {
      return false;
    }
    if (
      !other.reversed
      && !isDarkSuitKey(other.id)
      && !SPECIAL_SUIT_IDS.has(other.id)
      && !MATRYOSHKA_SUIT_IDS.has(other.id)
      && other.clueColors.length > 1
      && getColorKey(other) === key
    ) {
      return true;
    }
  }
  return false;
}

/** The suits of the Matryoshka set, which nest one inside the next: Ruby has 1 color, Taupe 6. */
const MATRYOSHKA_SUIT_IDS = new ReadonlySet([
  "beatnik",
  "geas",
  "plum",
  "ruby",
  "taupe",
  "yam",
]);

/** The position of each color in "colors.json", such as 0 for Red and 1 for Yellow. */
function getColorIndex(name: string): number {
  return [...COLORS_MAP.keys()].indexOf(name);
}

/**
 * Sorts the dual-color suits by their colors, so that the suits that share a color sit together,
 * such as the suits with Red first.
 */
function compareDualColors(a: SuitPart, b: SuitPart): number {
  const [a1 = 0, a2 = 0] = a.suit.clueColors.map(({ name }) =>
    getColorIndex(name),
  );
  const [b1 = 0, b2 = 0] = b.suit.clueColors.map(({ name }) =>
    getColorIndex(name),
  );
  return a1 === b1 ? a2 - b2 : a1 - b1;
}

/** The suit without its dark version, so that a deck has each suit once. */
function getBaseId(id: string): string {
  return id.split(RECIPE_SUIT_FLAG_SEPARATOR)[0] ?? id;
}

/** Whether a suit of a deck is a normal suit, such as Red, and not its dark version. */
function isNormal(suit: RecipeSuit): boolean {
  return NORMAL_SUITS.has(getRecipeSuitKey(suit));
}

/** The keys of the deck's suits, in order, such as "r" and "ra.dark". */
export function getDeckSuitIds(choice: Choice): readonly string[] {
  return choice.suits.map(getRecipeSuitKey);
}

/** The keys of the suits of the deck that are not normal, which the player picked. */
export function getChosenSuitIds(choice: Choice): readonly string[] {
  return choice.suits.filter((suit) => !isNormal(suit)).map(getRecipeSuitKey);
}

/** How many suits the deck lacks, since there are not enough normal suits to fill it. */
export function getMissingSuits(choice: Choice): number {
  return choice.numSuits - choice.suits.length;
}

/** Why the deck of a choice is not a variant yet, or `undefined` when it is. */
export function getIncompleteReason(choice: Choice): string | undefined {
  if (choice.expert !== undefined) {
    if (
      choice.expert.suits.some((suit) =>
        suit.cards.every((card) => card.copies === 0),
      )
    ) {
      return "Each suit needs at least one card.";
    }
    const cards = choice.expert.suits
      .flatMap((suit) => suit.cards)
      .reduce((total, card) => total + card.copies, 0);
    if (cards <= MIN_CARDS_DEALT) {
      return `The deck needs more than ${MIN_CARDS_DEALT} cards.`;
    }
    if (cards > MAX_DECK_SIZE) {
      return `The deck cannot exceed ${MAX_DECK_SIZE} cards.`;
    }
    return getRulesProblem(choice);
  }
  const missing = getMissingSuits(choice);
  if (missing <= 0) {
    return undefined;
  }
  const more =
    missing === 1 ? "one more special suit" : `${missing} more special suits`;
  return `A deck has at most ${MAX_NORMAL_SUITS} normal suits. Pick ${more} to fill this deck.`;
}

/** The flags of a suit of the deck, which are empty when the deck does not have the suit. */
export function getSuitFlags(choice: Choice, id: string): readonly SuitFlag[] {
  return (
    choice.suits.find((suit) => getRecipeSuitKey(suit) === id)?.flags ?? []
  );
}

export function hasSuitFlag(
  choice: Choice,
  id: string,
  flag: SuitFlag,
): boolean {
  return getSuitFlags(choice, id).includes(flag);
}

/** The keys of the suits of the deck with a flag, such as the reversed suits. */
export function getFlaggedSuitIds(
  choice: Choice,
  flag: SuitFlag,
): ReadonlySet<string> {
  return new Set(
    choice.suits
      .filter((suit) => suit.flags.includes(flag))
      .map(getRecipeSuitKey),
  );
}

/** Turns a flag of a suit of the deck on or off. The flags stay in the order of a recipe. */
export function setSuitFlag(
  choice: Choice,
  id: string,
  flag: SuitFlag,
  on: boolean,
): Choice {
  return {
    ...choice,
    suits: choice.suits.map((suit) =>
      getRecipeSuitKey(suit) === id
        ? {
            ...suit,
            flags: suitFlagSchema.options.filter((other) =>
              other === flag ? on : suit.flags.includes(other),
            ),
          }
        : suit,
    ),
  };
}

/** The recipe of a choice, such as "r-y-g-b-ra_1pi". */
export function getRecipe(choice: Choice): string {
  return formatRecipe({
    suits: choice.suits,
    expert:
      choice.expert === undefined
        ? undefined
        : normalizeExpertRules(choice.expert),
    ranks: [
      ...choice.specialRanks,
      ...choice.criticalRanks.map((rank) => ({
        rank,
        code: RECIPE_CRITICAL_RANK,
      })),
      ...(choice.scarceOnes
        ? [
            {
              rank: 1,
              code: RECIPE_SCARCE_RANK,
            },
          ]
        : []),
      ...choice.abundantRanks.map((rank) => ({
        rank,
        code: RECIPE_ABUNDANT_RANK,
      })),
    ],
    flags: [...choice.flags],
  });
}

/** The choice that a recipe makes. It throws on a recipe that the server cannot read. */
export function getChoice(recipe: string): Choice {
  const { suits, ranks, flags, expert } = parseRecipe(recipe);
  function ranksOf(code: string): readonly number[] {
    return ranks
      .filter((modifier) => modifier.code === code)
      .map(({ rank }) => rank);
  }
  return {
    numSuits: suits.length,
    expert: expert === undefined ? undefined : normalizeExpertRules(expert),
    suits,
    specialRanks: ranks.filter(
      ({ code }) =>
        code !== RECIPE_CRITICAL_RANK
        && code !== RECIPE_ABUNDANT_RANK
        && code !== RECIPE_SCARCE_RANK,
    ),
    criticalRanks: ranksOf(RECIPE_CRITICAL_RANK),
    scarceOnes: ranksOf(RECIPE_SCARCE_RANK).length > 0,
    abundantRanks: ranksOf(RECIPE_ABUNDANT_RANK),
    flags: new Set(flags),
  };
}

/** The most suits that the deck of a choice can have. A Sudoku stack has one rank for each suit. */
export function getMaxSuits(choice: Choice): number {
  return choice.flags.has("sudoku") ? MAX_RANK : MAX_SUITS;
}

/** Why a suit cannot be added without exceeding the limit or repeating a base suit. */
export function getNoRoomReason(
  choice: Choice,
  id: string,
): string | undefined {
  const present = choice.suits.find((suit) => suit.id === getBaseId(id));
  if (present !== undefined) {
    return getRecipeSuitKey(present) === id
      ? undefined
      : "Remove the other version of this suit first.";
  }
  return choice.suits.length < getMaxSuits(choice)
    ? undefined
    : `This deck has the maximum of ${getMaxSuits(choice)} suits. Remove one first.`;
}
/** Adds or removes exactly the selected suit, without automatically replacing other suits. */
export function toggleSuit(choice: Choice, id: string): Choice {
  const present = choice.suits.some((suit) => getRecipeSuitKey(suit) === id);
  if (!present && getNoRoomReason(choice, id) !== undefined) {return choice;}
  const suits = present
    ? choice.suits.filter((suit) => getRecipeSuitKey(suit) !== id)
    : [...choice.suits, getKeyRecipeSuit(id)];
  return {
    ...choice,
    suits,
    numSuits: suits.length,
  };
}

/** The version of a suit that the deck has and the player picked, such as "ra.dark" for "ra". */
export function getChosenVersion(
  choice: Choice,
  id: string,
): string | undefined {
  const base = getBaseId(id);
  return getDeckSuitIds(choice).find((other) => getBaseId(other) === base);
}

/** The ID of the dark version of a suit, or of the light version of a dark suit, if it has one. */
export function getOtherVersion(id: string): string | undefined {
  const other = isDarkSuitKey(id)
    ? getLightSuitKey(id)
    : `${id}${DARK_SUIT_KEY_SUFFIX}`;
  return getSuitsById().has(other) ? other : undefined;
}

/**
 * Swaps a suit of the deck for its dark version, or back. It stays reversed or inverted if it was.
 * A suit without another version stays as it is. Each version goes to its own place in the deck
 * (see `insertSuit`), so Dark Red goes with the special suits, and Red with the normal ones.
 */
export function toggleDark(choice: Choice, id: string): Choice {
  const other = getOtherVersion(id);
  const suit = choice.suits.find(
    (deckSuit) => getRecipeSuitKey(deckSuit) === id,
  );
  return other === undefined || suit === undefined
    ? choice
    : {
        ...choice,
        suits: choice.suits.map((entry) =>
          entry === suit ? getKeyRecipeSuit(other, suit.flags) : entry,
        ),
      };
}

/** The name of a suit as a game shows it, such as "Ice" for the suit "Ice EA". */
export function getSuitName(id: string): string {
  return getSuitsById().get(id)?.displayName ?? id;
}

export function moveSuit(
  choice: Choice,
  id: string,
  direction: -1 | 1,
): Choice {
  return moveSuitTo(choice, id, getDeckSuitIds(choice).indexOf(id) + direction);
}

/** Moves a suit to a deck position, keeping the other suits in their order. */
export function moveSuitTo(
  choice: Choice,
  id: string,
  destination: number,
): Choice {
  const index = getDeckSuitIds(choice).indexOf(id);
  if (index === -1 || destination < 0 || destination >= choice.suits.length) {
    return choice;
  }
  const suits = [...choice.suits];
  const [suit] = suits.splice(index, 1);
  if (suit === undefined) {
    return choice;
  }
  suits.splice(destination, 0, suit);
  return {
    ...choice,
    suits,
  };
}

export function toggleSuitFlag(
  choice: Choice,
  id: string,
  flag: SuitFlag,
): Choice {
  return setSuitFlag(choice, id, flag, !hasSuitFlag(choice, id, flag));
}

/** The rule of the lowest special rank, if there is one. */
function getFirstSpecialRule(
  specialRanks: readonly RankModifier[],
): string | undefined {
  return specialRanks.toSorted((x, y) => x.rank - y.rank)[0]?.code;
}

/**
 * Gives a rank a special rule, in place of the rule that it had, or takes its rule away when `code`
 * is `undefined`.
 */
export function setRankRule(
  choice: Choice,
  rank: number,
  code: string | undefined,
): Choice {
  const others = choice.specialRanks.filter((special) => special.rank !== rank);
  return {
    ...choice,
    // A recipe lists the special ranks from the lowest rank up.
    specialRanks:
      code === undefined
        ? others
        : [
            ...others,
            {
              rank,
              code,
            },
          ].toSorted((a, b) => a.rank - b.rank),
  };
}

/**
 * The ranks of each stack of a deck. A Sudoku stack has one rank for each suit. The server decides
 * this stack size, so the builder has to know it.
 */
export function getStackRanks(choice: Choice): readonly BasicRank[] {
  return choice.flags.has("sudoku")
    ? DEFAULT_CARD_RANKS.filter((rank) => rank <= choice.numSuits)
    : DEFAULT_CARD_RANKS;
}

const rulesVariants = new WeakMap<Choice, Variant>();

/**
 * A variant that has the deck and the rules of a choice, so that the engine can count its cards and
 * tell which clues touch them. The server decides some of its rules, such as its rank clues, so the
 * builder works them out as the server does.
 */
export function getRulesVariant(choice: Choice): Variant {
  let variant = rulesVariants.get(choice);
  if (variant === undefined) {
    const { flags } = choice;
    const stackRanks = getStackRanks(choice);
    const recipe = getRecipe(choice);
    variant = createVariant(COLORS_MAP, SUITS_MAP, {
      id: DEFAULT_VARIANT_ID,
      expert: choice.expert,
      recipe,
      name: recipe,
      suits: getRecipeSuitNames(choice.suits),
      // A variant without color clues has no clue colors.
      clueColors: flags.has("cm") ? [] : choice.expert?.clueColors,
      clueRanks:
        flags.has("nm") || flags.has("syn")
          ? []
          : (choice.expert?.clueRanks ?? getClueRanks(choice)),
      stackSize: stackRanks.at(-1),
      specialRanks: getSpecialRanks(choice, stackRanks),
      criticalRanks: stackRanks.filter((rank) =>
        choice.criticalRanks.includes(rank),
      ),
      scarceOnes: choice.scarceOnes || undefined,
      abundantRanks: stackRanks.filter((rank) =>
        choice.abundantRanks.includes(rank),
      ),
      colorCluesTouchNothing: flags.has("cb") || undefined,
      rankCluesTouchNothing: flags.has("nb") || undefined,
      oddsAndEvens: flags.has("oe") || undefined,
      synesthesia: flags.has("syn") || undefined,
      funnels: flags.has("funnels") || undefined,
      chimneys: flags.has("chimneys") || undefined,
      upOrDown: flags.has("updown") || undefined,
      sudoku: flags.has("sudoku") || undefined,
    });
    rulesVariants.set(choice, variant);
  }
  return variant;
}

export function toggleAbundantRank(choice: Choice, rank: number): Choice {
  return {
    ...choice,
    abundantRanks: toggleRank(choice.abundantRanks, rank),
  };
}

export function toggleCriticalRank(choice: Choice, rank: number): Choice {
  return {
    ...choice,
    criticalRanks: toggleRank(choice.criticalRanks, rank),
  };
}

/** Adds the rank to the sorted ranks, or removes it if they have it. */
function toggleRank(ranks: readonly number[], rank: number): readonly number[] {
  return ranks.includes(rank)
    ? ranks.filter((other) => other !== rank)
    : [...ranks, rank].toSorted((a, b) => a - b);
}

export function toggleScarceOnes(choice: Choice): Choice {
  return {
    ...choice,
    scarceOnes: !choice.scarceOnes,
  };
}

/** The special rank rule of a rank, if it has one. */
export function getSpecialRule(
  choice: Choice,
  rank: number,
): SpecialRankRule | undefined {
  const code = choice.specialRanks.find(
    (special) => special.rank === rank,
  )?.code;
  return code === undefined ? undefined : getSpecialRankRule(code);
}

/** The special rank rule that has this code. */
export function getSpecialRankRule(code: string): SpecialRankRule | undefined {
  return getParts().specialRanks.find((rule) => rule.code === code);
}

/** The special ranks of a deck, as a variant lists them. */
function getSpecialRanks(
  choice: Choice,
  stackRanks: readonly BasicRank[],
): ReadonlyArray<z.infer<typeof catalogSpecialRankSchema>> {
  const specialRanks: Array<z.infer<typeof catalogSpecialRankSchema>> = [];
  for (const rank of stackRanks) {
    const rule = getSpecialRule(choice, rank);
    if (rule === undefined) {
      continue;
    }
    const { suit } = rule;
    specialRanks.push(
      suit === undefined
        ? {
            rank,
            deceptive: true,
          }
        : {
            rank,
            allClueColors: suit.allClueColors || undefined,
            allClueRanks: suit.allClueRanks || undefined,
            noClueColors: suit.noClueColors || undefined,
            noClueRanks: suit.noClueRanks || undefined,
          },
    );
  }
  return specialRanks;
}

/** The rank clues of a deck, as the server lists them. */
function getClueRanks(choice: Choice): readonly ClueRank[] {
  if (choice.flags.has("nm") || choice.flags.has("syn")) {
    return [];
  }
  if (choice.flags.has("oe")) {
    return [ODD_RANK_CLUE, EVEN_RANK_CLUE];
  }
  return getStackRanks(choice).filter(
    (rank) => getSpecialRule(choice, rank)?.removesRankClue !== true,
  );
}

export function countSuits(numSuits: number): string {
  return `${numSuits} ${pluralize(numSuits, "suit")}`;
}

/** The tooltip of a rule. Other selections are never changed automatically. */
export function getFlagTooltip(_choice: Choice, flag: RecipeFlag): string {
  return FLAGS[flag].description;
}
export function toggleFlag(choice: Choice, flag: RecipeFlag): Choice {
  return {
    ...choice,
    flags: choice.flags.has(flag)
      ? without(choice.flags, flag)
      : new Set(choice.flags).add(flag),
  };
}

function without<T>(set: ReadonlySet<T>, item: T): ReadonlySet<T> {
  const next = new Set(set);
  next.delete(item);
  return next;
}

/**
 * The suit that a recipe is about, for its color in a menu: the suit of its lowest special rank,
 * such as Pink for Pink-Ones, or else its last special suit, such as Black for Black.
 */
export function getRecipeSuit(recipe: string): Suit | undefined {
  const choice = getChoice(recipe);
  const id =
    getFirstSpecialRule(choice.specialRanks) ?? getChosenSuitIds(choice).at(-1);
  return id === undefined ? undefined : getSuitsById().get(id);
}

/**
 * The suits of a recipe's deck, including the normal suits, in order, for their colors in a menu.
 */
export function getRecipeDeckSuits(recipe: string): readonly Suit[] {
  return getChoice(recipe).suits.flatMap((suit) => {
    const deckSuit = getSuitsById().get(getRecipeSuitKey(suit));
    return deckSuit === undefined ? [] : [deckSuit];
  });
}

/**
 * A variant that has the deck of a choice, for drawing its cards. It leaves out the choice's rules,
 * since the server decides them.
 */
export function getDeckVariant(choice: Choice, name: string): Variant {
  if (choice.expert !== undefined) {return {
    ...getRulesVariant(choice),
    name,
  };}
  // The variant has no ID until the server creates it. Nothing reads the ID of this one.
  return createSuitsVariant(
    choice.suits,
    name,
    DEFAULT_VARIANT_ID,
    getRecipe(choice),
  );
}
/** Expand the normal rules once. Appearance changes never run this conversion again. */
export function enterExpertMode(choice: Choice): Choice {
  if (choice.expert !== undefined) {
    return choice;
  }
  const variant = getRulesVariant(choice);
  return {
    ...choice,
    expert: normalizeExpertRules({
      clueColors: variant.clueColors.map((color) => color.name).toSorted(),
      clueRanks: variant.clueRanks.toSorted((a, b) => a - b),
      suits: variant.suits.map((suit, index) => ({
        cards: (suit.reversed
          ? DEFAULT_CARD_RANKS.toReversed()
          : DEFAULT_CARD_RANKS
        ).map((rank) => ({
          rank,
          copies: getNumCopiesOfCard(suit, rank, variant),
          inverted:
            suit.inverted
            || variant.specialRanks.some(
              (special) => special.rank === rank && special.inverted,
            ),
          clueColors: variant.clueColors
            .filter((color) =>
              doesCardMatchClueColor(variant, color, suit, rank),
            )
            .map((color) => color.name)
            .toSorted(),
          clueRanks: variant.clueRanks.filter((clue) =>
            doesCardMatchClueRank(
              variant,
              clue,
              index as SuitIndex,
              suit,
              rank,
            ),
          ),
        })),
      })),
    }),
  };
}

/** Edit a card without changing its rank or the other cards. */
export function setExpertCard(
  choice: Choice,
  suitIndex: number,
  rank: number,
  update: Partial<ExpertCard>,
): Choice {
  const { expert } = choice;
  if (
    expert === undefined
    || (update.copies === 0
      && expert.suits[suitIndex]?.cards.some(
        (card) => card.rank !== rank && card.copies > 0,
      ) !== true)
  ) {
    return choice;
  }
  return {
    ...choice,
    expert: normalizeExpertRules({
      ...expert,
      suits: expert.suits.map((suit, index) =>
        index === suitIndex
          ? {
              cards: suit.cards.map((card) =>
                card.rank === rank
                  ? {
                      ...card,
                      ...update,
                    }
                  : card,
              ),
            }
          : suit,
      ),
    }),
  };
}

export function moveExpertSuit(
  choice: Choice,
  index: number,
  direction: -1 | 1,
): Choice {
  return moveExpertSuitTo(choice, index, index + direction);
}

/** Move the suit and its card rules to the same deck slot. */
export function moveExpertSuitTo(
  choice: Choice,
  index: number,
  destination: number,
): Choice {
  const { expert } = choice;
  if (
    expert === undefined
    || index < 0
    || index >= choice.suits.length
    || destination < 0
    || destination >= choice.suits.length
  ) {
    return choice;
  }
  function moved<T>(items: readonly T[]): readonly T[] {
    const result = [...items];
    const [item] = result.splice(index, 1);
    if (item !== undefined) {
      result.splice(destination, 0, item);
    }
    return result;
  }
  return {
    ...choice,
    suits: moved(choice.suits),
    expert: {
      ...expert,
      suits: moved(expert.suits),
    },
  };
}

export function removeExpertSuit(choice: Choice, index: number): Choice {
  if (choice.expert === undefined || choice.suits.length <= 1) {
    return choice;
  }
  return {
    ...choice,
    numSuits: choice.suits.length - 1,
    suits: choice.suits.filter((_suit, i) => i !== index),
    expert: normalizeExpertRules({
      ...choice.expert,
      suits: choice.expert.suits.filter((_suit, i) => i !== index),
    }),
  };
}

/** The base identity is shared by light, dark, reversed, and inverted appearances. */
export function isExpertAppearanceUsed(
  choice: Choice,
  id: string,
  except?: number,
): boolean {
  const base = getKeyRecipeSuit(id).id;
  return choice.suits.some(
    (suit, index) => index !== except && suit.id === base,
  );
}

export function setExpertAppearance(
  choice: Choice,
  index: number,
  id: string,
): Choice {
  if (isExpertAppearanceUsed(choice, id, index)) {
    return choice;
  }
  return {
    ...choice,
    suits: choice.suits.map((suit, i) =>
      i === index ? getKeyRecipeSuit(id) : suit,
    ),
  };
}

export function addExpertSuit(choice: Choice, id: string): Choice {
  if (
    choice.expert === undefined
    || choice.suits.length >= MAX_SUITS
    || isExpertAppearanceUsed(choice, id)
  ) {
    return choice;
  }
  const next = {
    ...choice,
    expert: undefined,
    numSuits: choice.suits.length + 1,
    suits: [...choice.suits, getKeyRecipeSuit(id)],
  };
  const expanded = enterExpertMode(next).expert;
  const added = expanded?.suits.at(-1);
  if (expanded === undefined || added === undefined) {
    return choice;
  }
  return {
    ...next,
    expert: normalizeExpertRules({
      clueColors: [
        ...new Set([...choice.expert.clueColors, ...expanded.clueColors]),
      ].toSorted(),
      clueRanks: [
        ...new Set([...choice.expert.clueRanks, ...expanded.clueRanks]),
      ].toSorted((a, b) => a - b),
      suits: [...choice.expert.suits, added],
    }),
  };
}

export function moveExpertRank(
  choice: Choice,
  suitIndex: number,
  index: number,
  direction: -1 | 1,
): Choice {
  return moveExpertRankTo(choice, suitIndex, index, index + direction);
}

/** Move the entire rank rule, including counts and clue mappings, to its new play position. */
export function moveExpertRankTo(
  choice: Choice,
  suitIndex: number,
  index: number,
  destination: number,
): Choice {
  const { expert } = choice;
  const suit = expert?.suits[suitIndex];
  if (
    expert === undefined
    || suit === undefined
    || index < 0
    || index >= suit.cards.length
    || destination < 0
    || destination >= suit.cards.length
  ) {
    return choice;
  }
  const cards = [...suit.cards];
  const [card] = cards.splice(index, 1);
  if (card === undefined) {
    return choice;
  }
  cards.splice(destination, 0, card);
  return {
    ...choice,
    expert: {
      ...expert,
      suits: expert.suits.map((other, i) =>
        i === suitIndex ? { cards } : other,
      ),
    },
  };
}

function difference<T>(a: readonly T[], b: readonly T[]): number {
  return (
    a.filter((item) => !b.includes(item)).length
    + b.filter((item) => !a.includes(item)).length
  );
}

/** Compare effective card rules, including the available clues and required play order. */
function expertDistance(target: ExpertRules, choice: Choice): number {
  const candidate = enterExpertMode(choice).expert;
  if (candidate === undefined) {
    return Infinity;
  }
  let distance =
    difference(target.clueColors, candidate.clueColors)
    + difference(target.clueRanks, candidate.clueRanks);
  for (const [index, suit] of target.suits.entries()) {
    const other = candidate.suits[index];
    if (other === undefined) {
      return Infinity;
    }
    const order = other.cards
      .filter((card) => card.copies > 0)
      .map((card) => card.rank);
    for (const [position, card] of suit.cards
      .filter((item) => item.copies > 0)
      .entries()) {
      if (card.rank !== order[position]) {
        distance++;
      }
    }
    for (const card of suit.cards) {
      const match = other.cards.find((item) => item.rank === card.rank);
      if (match === undefined) {
        continue;
      }
      distance +=
        Math.abs(card.copies - match.copies)
        + Number(card.inverted !== match.inverted)
        + Number(
          (card.givesClue ?? card.rank === MAX_RANK)
            !== (match.givesClue ?? match.rank === MAX_RANK),
        )
        + difference(card.clueColors, match.clueColors)
        + difference(card.clueRanks, match.clueRanks);
    }
  }
  return distance;
}

/** Prefer the existing normal choices on ties, then improve each normal control in menu order. */
export function getNormalChoice(choice: Choice): {
  choice: Choice;
  losesRules: boolean;
} {
  const target = choice.expert;
  let best = {
    ...choice,
    expert: undefined,
  };
  if (target === undefined) {
    return {
      choice: best,
      losesRules: false,
    };
  }
  const targetRules = target;
  let distance = expertDistance(targetRules, best);
  for (;;) {
    const candidates: Choice[] = [];
    for (const suit of best.suits) {
      const id = getRecipeSuitKey(suit);
      candidates.push(
        toggleSuitFlag(best, id, "inv"),
        toggleSuitFlag(best, id, "rev"),
      );
    }
    for (const rank of DEFAULT_CARD_RANKS) {
      for (const code of [
        undefined,
        ...getParts().specialRanks.map((rule) => rule.code),
      ]) {
        candidates.push(setRankRule(best, rank, code));
      }
      candidates.push(
        toggleCriticalRank(best, rank),
        toggleAbundantRank(best, rank),
      );
    }
    candidates.push(toggleScarceOnes(best));
    const next = candidates
      .map((candidate) => ({
        choice: candidate,
        distance: expertDistance(targetRules, candidate),
      }))
      .filter(
        (candidate) => getIncompleteReason(candidate.choice) === undefined,
      )
      .toSorted((a, b) => a.distance - b.distance)[0];
    if (next === undefined || next.distance >= distance) {
      break;
    }
    best = {
      ...next.choice,
      expert: undefined,
    };
    ({ distance } = next);
  }
  return {
    choice: best,
    losesRules: distance !== 0,
  };
}
