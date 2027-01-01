import { describe, expect, test } from "bun:test";
import { eRange } from "complete-common";
import { COLORS_MAP, getVariantByRecipe, SUITS_MAP } from "../gameData.ts";
import { MAX_CLUES } from "../generated/protocol.ts";
import { parseRecipe } from "../recipe.ts";
import { getDefaultVariant } from "../recipeDeck.ts";
import { getNameRecipe } from "../recipeName.ts";
import { discard, play } from "../testActions.ts";
import { createVariant } from "../variantsInit.ts";
import { getNewClueTokensAfterAction } from "./clueTokens.ts";

const DISCARD_ACTION = discard(0, 0, 0, 1);
const DEFAULT_VARIANT = getDefaultVariant();
const THROW_IT_IN_A_HOLE_VARIANT = getVariantByRecipe("r-y-g-b-p-t_hole");

describe("gain", () => {
  test.each([
    ["Expert r[||1+,5+]", 1, false, 1],
    ["Expert r[||1+,5+]", 5, true, 0],
    ["Expert r[|51234]", 5, false, 1],
    ["Expert r[|51234]", 4, true, 0],
  ] as const)(
    "uses expert hint rules for %s rank %i",
    (name, rank, complete, expected) => {
      const recipe = getNameRecipe(name);
      if (recipe === undefined) {
        throw new Error("Missing expert recipe.");
      }
      const variant = createVariant(
        COLORS_MAP,
        SUITS_MAP,
        {
          name,
          suits: ["Red"],
          expert: parseRecipe(recipe).expert,
        },
        DEFAULT_VARIANT.id,
        recipe,
      );
      expect(
        getNewClueTokensAfterAction(play(0, 0, 0, rank), 0, variant, complete),
      ).toBe(expected);
      expect(
        getNewClueTokensAfterAction(
          play(0, 0, 0, rank),
          MAX_CLUES,
          variant,
          complete,
        ),
      ).toBe(MAX_CLUES);
    },
  );

  test.each([...eRange(MAX_CLUES)])(
    "adds a clue when there are %i clues",
    (n) => {
      const clueTokens = getNewClueTokensAfterAction(
        DISCARD_ACTION,
        n,
        DEFAULT_VARIANT,
      );
      expect(clueTokens).toBe(n + 1);
    },
  );

  test("does not add clues when maxed out", () => {
    const clueTokens = getNewClueTokensAfterAction(
      DISCARD_ACTION,
      MAX_CLUES,
      DEFAULT_VARIANT,
    );
    expect(clueTokens).toBe(MAX_CLUES);
  });

  test("does not add a clue when a stack is not finished", () => {
    const playAction = play(0, 0, 0, 5);
    const clueTokens = getNewClueTokensAfterAction(
      playAction,
      0,
      DEFAULT_VARIANT,
    );
    expect(clueTokens).toBe(0);
  });

  test("adds a clue when a stack is finished", () => {
    const playAction = play(0, 0, 0, 5);
    const startingClueTokens = 0;
    const clueTokens = getNewClueTokensAfterAction(
      playAction,
      0,
      DEFAULT_VARIANT,
      true,
    );
    expect(clueTokens).toBe(startingClueTokens + 1);
  });

  test("does not add a clue when a stack is finished in Throw It in a Hole variants", () => {
    const playAction = play(0, 0, 0, 5);
    const startingClueTokens = 0;
    const clueTokens = getNewClueTokensAfterAction(
      playAction,
      startingClueTokens,
      THROW_IT_IN_A_HOLE_VARIANT,
      true,
    );
    expect(clueTokens).toBe(startingClueTokens);
  });
});
