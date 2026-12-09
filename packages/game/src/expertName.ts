// The compact, reversible settings code of an expert variant.

import { normalizeExpertRules } from "./expertRules.ts";
import {
  clueRankSchema,
  DEFAULT_CARD_RANKS,
  EXPERT_COLOR_CODES,
  expertRulesSchema,
  MAX_DECK_SIZE,
  MAX_RANK,
} from "./generated/protocol.ts";
import type { ExpertCard, ExpertRules, Recipe } from "./recipe.ts";
import { formatRecipe, formatRecipeSuit, parseRecipe } from "./recipe.ts";
import { getDefaultVariant, getRecipeDeck } from "./recipeDeck.ts";
import {
  doesCardMatchClueColor,
  doesCardMatchClueRank,
} from "./rules/clues.ts";
import { getNumCopiesOfCard } from "./rules/deck.ts";
import type { SuitIndex } from "./types/SuitIndex.ts";

function colorCode(colors: readonly string[]): string {
  if (
    colors.some((color) => EXPERT_COLOR_CODES.every(([name]) => name !== color))
  ) {
    throw new Error("An expert card names an unknown color.");
  }
  return EXPERT_COLOR_CODES.filter(([name]) => colors.includes(name))
    .map(([, code]) => code)
    .join("");
}

function readColors(text: string): readonly string[] {
  const colors: string[] = [];
  let rest = text;
  while (rest !== "") {
    const remaining = rest;
    const match = EXPERT_COLOR_CODES.find(([, code]) =>
      remaining.startsWith(code),
    );
    // Two-letter codes must be read before their one-letter prefixes.
    const longer = EXPERT_COLOR_CODES.find(
      ([, code]) => code.length > 1 && remaining.startsWith(code),
    );
    const entry = longer ?? match;
    if (entry === undefined) {
      throw new Error("Invalid expert color code.");
    }
    colors.push(entry[0]);
    rest = rest.slice(entry[1].length);
  }
  if (new Set(colors).size !== colors.length) {
    throw new Error("Expert color codes must be unique.");
  }
  colors.sort();
  return colors;
}

function sortedColors(colors: readonly string[]): readonly string[] {
  const sorted = [...colors];
  sorted.sort();
  return sorted;
}

function orderedRanks(
  reversed: boolean,
): ReadonlyArray<(typeof DEFAULT_CARD_RANKS)[number]> {
  const ranks = [...DEFAULT_CARD_RANKS];
  if (reversed) {
    ranks.reverse();
  }
  return ranks;
}

function sharedColors(
  shared: string,
  fallback: readonly string[],
): readonly string[] {
  if (shared === "") {
    return fallback;
  }
  return shared === "-" ? [] : readColors(shared);
}

let standardVariant: ReturnType<typeof getDefaultVariant> | undefined;

/** A missing suit block keeps the suit's normal rules in the normal base deck. */
function baseRules(recipe: Recipe): ExpertRules {
  const variant = getRecipeDeck(
    formatRecipe({
      ...recipe,
      expert: undefined,
      ranks: [],
      flags: [],
    }),
  );
  return expertRulesSchema.parse({
    clueColors: sortedColors(variant.clueColors.map((color) => color.name)),
    clueRanks: variant.clueRanks,
    suits: variant.suits.map((suit, index) => ({
      cards: orderedRanks(suit.reversed).map((rank) => ({
        rank,
        copies: getNumCopiesOfCard(suit, rank, variant),
        inverted: suit.inverted,
        clueColors: sortedColors(
          variant.clueColors
            .filter((color) =>
              doesCardMatchClueColor(variant, color, suit, rank),
            )
            .map((color) => color.name),
        ),
        clueRanks: variant.clueRanks.filter((clue) =>
          doesCardMatchClueRank(variant, clue, index as SuitIndex, suit, rank),
        ),
      })),
    })),
  });
}

function standardCopies(rank: ExpertCard["rank"]): number {
  standardVariant ??= getDefaultVariant();
  const variant = standardVariant;
  const suit = variant.suits[0];
  if (suit === undefined) {
    throw new Error("The default variant has no suits.");
  }
  return getNumCopiesOfCard(suit, rank, variant);
}

function sameCard(first: ExpertCard, second: ExpertCard): boolean {
  return (
    first.rank === second.rank
    && first.copies === second.copies
    && first.inverted === second.inverted
    && (first.givesClue ?? first.rank === MAX_RANK)
      === (second.givesClue ?? second.rank === MAX_RANK)
    && colorCode(first.clueColors) === colorCode(second.clueColors)
    && first.clueRanks.join("") === second.clueRanks.join("")
  );
}

const CARD_OVERRIDE =
  /^(?<rank>[1-5])(?:x(?<copies>0|[1-9]\d*))?(?<inverted>!)?(?<clue>\+)?(?::(?<colors>-|[A-Za-z]*)(?::(?<ranks>[1-5]*))?)?$/u;

/** A shared block and a suit block use the same fields. A suit replaces a whole rank entry. */
function splitSettings(fields: string) {
  const [colors = "", order = "", overrides = "", ...extra] = fields.split("|");
  if (extra.length > 0) {
    throw new Error("Too many expert suit fields.");
  }
  if (colors !== "" && colors !== "-") {
    readColors(colors);
  }
  if (
    order !== ""
    && (order.length !== DEFAULT_CARD_RANKS.length
      || DEFAULT_CARD_RANKS.some((rank) => !order.includes(String(rank))))
  ) {
    throw new Error("Invalid expert play order.");
  }
  const cards = overrides === "" ? [] : overrides.split(",");
  if (new Set(cards.map((card) => card[0])).size !== cards.length) {
    throw new Error("Repeated expert card override.");
  }
  for (const card of cards) {
    const match = CARD_OVERRIDE.exec(card)?.groups;
    if (match === undefined) {
      throw new Error("Invalid expert card override.");
    }
    const { copies, colors: clueColors, ranks: clueRanks } = match;
    if (Number(copies ?? 0) > MAX_DECK_SIZE) {
      throw new Error("Invalid expert card override.");
    }
    if (clueColors !== undefined && clueColors !== "-") {
      readColors(clueColors);
    }
    if (
      clueRanks !== undefined
      && new Set(clueRanks).size !== clueRanks.length
    ) {
      throw new Error("Expert rank clues must not repeat.");
    }
  }
  return {
    colors,
    order,
    cards,
  };
}

function settingsCode(
  colors: string,
  order: string,
  cards: readonly string[],
): string {
  const fields = [colors, order, cards.join(",")];
  while (fields.at(-1) === "") {
    fields.pop();
  }
  return fields.join("|");
}

/** Use one shared block when it makes the name shorter. */
function shareSettings(suits: readonly string[], suffix: string): string {
  const plain = `Expert ${suits.join("-")}${suffix}`;
  if (suits.length < 2) {
    return plain;
  }
  const parts = suits.map((suit) => {
    const index = suit.indexOf("[");
    return {
      name: index === -1 ? suit : suit.slice(0, index),
      ...splitSettings(index === -1 ? "" : suit.slice(index + 1, -1)),
    };
  });
  const first = parts[0];
  if (first === undefined) {
    return plain;
  }
  const colors = parts.every((part) => part.colors === first.colors)
    ? first.colors
    : "";
  const order = parts.every((part) => part.order === first.order)
    ? first.order
    : "";
  const cards = first.cards.filter((card) =>
    parts.every((part) => part.cards.includes(card)),
  );
  const shared = settingsCode(colors, order, cards);
  if (shared === "") {
    return plain;
  }
  const local = parts.map((part) => {
    const code = settingsCode(
      part.colors === colors ? "" : part.colors,
      part.order === order ? "" : part.order,
      part.cards.filter((card) => !cards.includes(card)),
    );
    return part.name + (code === "" ? "" : `[${code}]`);
  });
  const compact = `Expert[${shared}] ${local.join("-")}${suffix}`;
  return compact.length < plain.length ? compact : plain;
}

function mergeSettings(
  shared: string | undefined,
  local: string | undefined,
): string | undefined {
  if (shared === undefined) {
    return local;
  }
  const base = splitSettings(shared);
  const suit = splitSettings(local ?? "");
  const cards = new Map(base.cards.map((card) => [card[0], card]));
  for (const card of suit.cards) {
    cards.set(card[0], card);
  }
  return settingsCode(
    suit.colors === "" ? base.colors : suit.colors,
    suit.order === "" ? base.order : suit.order,
    [...cards.values()],
  );
}

export function getExpertName(recipe: Recipe): string {
  const { expert } = recipe;
  if (expert === undefined) {
    throw new Error("An expert name needs expert rules.");
  }
  const normal = baseRules(recipe);
  const suits = recipe.suits.map((base, index) => {
    const actual = expert.suits[index];
    const defaults = normal.suits[index];
    if (actual === undefined || defaults === undefined) {
      throw new Error("Missing expert suit rules.");
    }
    const baseName = formatRecipeSuit(base);
    if (
      actual.cards.every((card, i) => {
        const other = defaults.cards[i];
        return other !== undefined && sameCard(card, other);
      })
    ) {
      return baseName;
    }
    const order = actual.cards.map((card) => card.rank).join("");
    const orderCode = order === DEFAULT_CARD_RANKS.join("") ? "" : order;
    const candidates = new Set([
      "",
      ...actual.cards
        .filter((card, cardIndex) =>
          actual.cards.some(
            (other, otherIndex) =>
              otherIndex !== cardIndex
              && colorCode(other.clueColors) === colorCode(card.clueColors),
          ),
        )
        .map((card) =>
          card.clueColors.length === 0 ? "-" : colorCode(card.clueColors),
        ),
    ]);
    const blocks = [...candidates].map((shared) => {
      const orderedCards = [...actual.cards];
      orderedCards.sort((a, b) => a.rank - b.rank);
      const overrides = orderedCards
        .map((card) => {
          const defaultCard = defaults.cards.find(
            (other) => other.rank === card.rank,
          );
          if (defaultCard === undefined) {
            throw new Error("Missing normal suit card.");
          }
          const inherited = sharedColors(shared, defaultCard.clueColors);
          const inheritColors =
            colorCode(inherited) === colorCode(card.clueColors);
          const inheritRank =
            card.clueRanks.length === 1 && card.clueRanks[0] === card.rank;
          const copies =
            card.copies === standardCopies(card.rank) ? "" : `x${card.copies}`;
          const clues =
            inheritColors && inheritRank
              ? ""
              : `:${inheritColors ? "-" : colorCode(card.clueColors)}${inheritRank ? "" : `:${card.clueRanks.join("")}`}`;
          const defaultGivesClue = card.rank === MAX_RANK;
          const clue =
            (card.givesClue ?? defaultGivesClue) === defaultGivesClue
              ? ""
              : "+";
          const fields = `${copies}${card.inverted ? "!" : ""}${clue}${clues}`;
          return fields === "" ? undefined : `${card.rank}${fields}`;
        })
        .filter((card) => card !== undefined)
        .join(",");
      return `[${shared}${orderCode === "" && overrides === "" ? "" : `|${orderCode}`}${overrides === "" ? "" : `|${overrides}`}]`;
    });
    blocks.sort((a, b) => {
      if (a.length !== b.length) {
        return a.length - b.length;
      }
      if (a === b) {
        return 0;
      }
      return a < b ? -1 : 1;
    });
    return baseName + (blocks[0] ?? "[]");
  });
  const suffix = formatRecipe({
    ...recipe,
    expert: undefined,
  })
    .split("_")
    .slice(1)
    .join("_");
  return shareSettings(suits, suffix === "" ? "" : `_${suffix}`);
}

/** Parses only the explicit expert code; ordinary names use the normal name parser. */
export function getExpertNameRecipe(name: string): string | undefined {
  const header = /^Expert(?:\[(?<shared>[^[\]]*)\])? (?<deck>.+)$/u.exec(
    name,
  )?.groups;
  const { deck, shared: sharedSettings } = header ?? {};
  if (deck === undefined) {
    return undefined;
  }
  try {
    const text = deck;
    if (sharedSettings !== undefined) {
      splitSettings(sharedSettings);
    }
    const tokens = text.match(
      /[a-z]+(?:\.[a-z]+)*(?:\[[^[\]]*\])?|_[0-9a-z]+|-/gu,
    );
    if (tokens === null || tokens.join("") !== text) {
      return undefined;
    }
    const baseParts: string[] = [];
    const settings: Array<string | undefined> = [];
    for (const token of tokens) {
      if (token === "-" || token.startsWith("_")) {
        baseParts.push(token);
        continue;
      }
      const split = token.indexOf("[");
      baseParts.push(split === -1 ? token : token.slice(0, split));
      settings.push(split === -1 ? undefined : token.slice(split + 1, -1));
    }
    const recipe = parseRecipe(baseParts.join(""));
    const normal = baseRules(recipe);
    const expert = expertRulesSchema.parse({
      ...normal,
      suits: normal.suits.map((base, index) => {
        const fields = mergeSettings(sharedSettings, settings[index]);
        if (fields === undefined) {
          return base;
        }
        const {
          colors: shared,
          order,
          cards: overrides,
        } = splitSettings(fields);
        const cards = DEFAULT_CARD_RANKS.map((rank) => {
          const normalCard = base.cards.find((card) => card.rank === rank);
          if (normalCard === undefined) {
            throw new Error("Missing normal suit card.");
          }
          return {
            rank,
            copies: standardCopies(rank),
            inverted: false,
            clueColors: sharedColors(shared, normalCard.clueColors),
            clueRanks: [rank],
          };
        });
        const changed = new Set<number>();
        for (const override of overrides) {
          const match = CARD_OVERRIDE.exec(override)?.groups;
          if (match === undefined) {
            throw new Error("Invalid expert card override.");
          }
          const {
            rank,
            copies,
            inverted,
            clue,
            colors: clueColors,
            ranks: clueRanks,
          } = match;
          const card = cards.find((other) => other.rank === Number(rank));
          if (card === undefined || changed.has(card.rank)) {
            throw new Error("Duplicate or unknown expert rank.");
          }
          changed.add(card.rank);
          if (copies !== undefined) {
            card.copies = Number(copies);
          }
          card.inverted = inverted !== undefined;
          if (clue !== undefined) {
            Object.assign(card, { givesClue: card.rank !== MAX_RANK });
          }
          if (clueColors !== undefined && clueColors !== "-") {
            card.clueColors = readColors(clueColors);
          }
          if (clueRanks !== undefined) {
            card.clueRanks = Array.from(clueRanks, (value) =>
              clueRankSchema.parse(Number(value)),
            );
          }
        }
        const playOrder =
          order === "" ? DEFAULT_CARD_RANKS : Array.from(order, Number);
        if (
          playOrder.length !== DEFAULT_CARD_RANKS.length
          || new Set(playOrder).size !== DEFAULT_CARD_RANKS.length
        ) {
          throw new Error("Invalid expert play order.");
        }
        return {
          cards: playOrder.map((rank) => {
            const card = cards.find((other) => other.rank === rank);
            if (card === undefined) {
              throw new Error("Unknown expert play rank.");
            }
            return card;
          }),
        };
      }),
    });
    const result = formatRecipe({
      ...recipe,
      expert: normalizeExpertRules(expert),
    });
    parseRecipe(result);
    return result;
  } catch {
    return undefined;
  }
}
