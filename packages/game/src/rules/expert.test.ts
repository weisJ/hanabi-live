import { describe, expect, test } from "bun:test";
import { assertDefined } from "complete-common";
import { StackDirection } from "../enums/StackDirection.ts";
import { normalizeExpertRules } from "../expertRules.ts";
import { COLORS_MAP, SUITS_MAP } from "../gameData.ts";
import {
  DEFAULT_CARD_RANKS,
  DEFAULT_VARIANT_ID,
} from "../generated/protocol.ts";
import type { ExpertRules } from "../recipe.ts";
import { formatRecipe, parseRecipe } from "../recipe.ts";
import { getInitialCardState } from "../reducers/initialStates/initialCardState.ts";
import type { CardOrder } from "../types/CardOrder.ts";
import type { SuitIndex } from "../types/SuitIndex.ts";
import { createVariant } from "../variantsInit.ts";
import { doesCardMatchClueColor, doesCardMatchClueRank } from "./clues.ts";
import { getCardCounts, getNumCopiesOfCard } from "./deck.ts";
import {
  getNextPlayableRanksAfter,
  getStackDirectionAfterPlay,
} from "./playStacks.ts";
import { getMaxScorePerStack } from "./stats.ts";
import { isCardInverted } from "./variants/variantIdentity.ts";

const expert: ExpertRules = {
  clueColors: ["Red", "Yellow"],
  clueRanks: [1, 2, 3, 4, 5],
  suits: [
    {
      cards: [3, 1, 2, 5, 4].map((rank) => ({
        rank: DEFAULT_CARD_RANKS.find((value) => value === rank) ?? 1,
        copies: rank === 2 ? 0 : 3,
        inverted: rank === 3,
        clueColors: rank === 1 ? ["Yellow"] : [],
        clueRanks: rank === 1 ? [5] : [],
      })),
    },
  ],
};
const variant = createVariant(
  COLORS_MAP,
  SUITS_MAP,
  {
    name: "Expert test",
    suits: ["Red"],
    expert,
    clueColors: expert.clueColors,
    clueRanks: expert.clueRanks,
  },
  DEFAULT_VARIANT_ID,
  "test",
);
const suitIndex = 0 as SuitIndex;

describe("expert card rules", () => {
  test("derives available clues only from cards with copies", () => {
    const configured = {
      ...expert,
      suits: expert.suits.map((entry) => ({
        cards: entry.cards.map((card) =>
          card.rank === 2
            ? {
                ...card,
                clueColors: ["Red"],
                clueRanks: [1] as const,
              }
            : card,
        ),
      })),
    };
    function make(copies: number, recipe = "test") {
      return createVariant(
        COLORS_MAP,
        SUITS_MAP,
        {
          name: "Derived clues",
          suits: ["Red"],
          expert: {
            ...configured,
            suits: configured.suits.map((entry) => ({
              cards: entry.cards.map((card) =>
                card.rank === 2
                  ? {
                      ...card,
                      copies,
                    }
                  : card,
              ),
            })),
          },
          clueColors: [],
          clueRanks: [],
        },
        DEFAULT_VARIANT_ID,
        recipe,
      );
    }
    expect(make(0).clueColors.map((color) => color.name)).toEqual(["Yellow"]);
    expect(make(0).clueRanks).toEqual([5]);
    expect(make(1).clueColors.map((color) => color.name)).toEqual([
      "Red",
      "Yellow",
    ]);
    expect(make(1).clueRanks).toEqual([1, 5]);
    expect(make(1, "r_cm").clueColors).toEqual([]);
    expect(make(1, "r_nm").clueRanks).toEqual([]);
  });

  test("round trips the complete ordered recipe, including explicit empty clues", () => {
    const recipe = formatRecipe({
      suits: [
        {
          id: "r",
          flags: [],
        },
      ],
      ranks: [],
      flags: [],
      expert,
    });
    expect(parseRecipe(recipe).expert).toEqual(normalizeExpertRules(expert));
    expect(formatRecipe(parseRecipe(recipe))).toBe(recipe);
  });
  test("uses card mappings instead of the appearance's rules", () => {
    const suit = variant.suits[0];
    assertDefined(suit, "The test suit exists.");
    const red = COLORS_MAP.get("Red");
    const yellow = COLORS_MAP.get("Yellow");
    assertDefined(red, "Red exists.");
    assertDefined(yellow, "Yellow exists.");
    expect(getNumCopiesOfCard(suit, 2, variant)).toBe(0);
    expect(doesCardMatchClueColor(variant, red, suit, 1)).toBe(false);
    expect(doesCardMatchClueColor(variant, yellow, suit, 1)).toBe(true);
    expect(doesCardMatchClueRank(variant, 5, suitIndex, suit, 1)).toBe(true);
    expect(doesCardMatchClueRank(variant, 3, suitIndex, suit, 3)).toBe(false);
    expect(isCardInverted(variant, suitIndex, 3)).toBe(true);
    expect(variant.maxScore).toBe(4);
  });
  test("counts only the attainable prefix of the custom order", () => {
    const counts = getCardCounts(variant);
    expect(
      getMaxScorePerStack(
        [],
        [StackDirection.Up],
        [undefined],
        variant,
        counts,
      ),
    ).toEqual([4]);
    const discarded = [0, 1, 2].map((order) => ({
      ...getInitialCardState(order as CardOrder, variant, 2),
      location: "discard" as const,
      suitIndex,
      rank: 5 as const,
    }));
    expect(
      getMaxScorePerStack(
        discarded,
        [StackDirection.Up],
        [undefined],
        variant,
        counts,
      ),
    ).toEqual([2]);
  });
  test("plays in the chosen order, skips zero copies, and finishes at the final rank", () => {
    function next(rank: 1 | 3 | 4 | 5 | undefined) {
      return getNextPlayableRanksAfter(
        suitIndex,
        rank,
        StackDirection.Up,
        [undefined],
        variant,
      );
    }
    expect(next(undefined)).toEqual([3]);
    expect(next(3)).toEqual([1]);
    expect(next(1)).toEqual([5]);
    expect(next(5)).toEqual([4]);
    expect(next(4)).toEqual([]);
    expect(
      getStackDirectionAfterPlay(
        StackDirection.Up,
        4,
        undefined,
        variant,
        suitIndex,
      ),
    ).toBe(StackDirection.Finished);
  });
});
