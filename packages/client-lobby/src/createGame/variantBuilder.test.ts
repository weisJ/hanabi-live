import { CURATED_VARIANT_GROUPS } from "@hanabi-live/data";
import { getSuit } from "@hanabi-live/game";
import { describe, expect, test } from "vitest";
// eslint-disable-next-line import-x/no-relative-packages -- The game library has no catalog.
import { TEST_VARIANT_RECIPES } from "../../../game/test/testVariants.ts";
import { setTestVariantNames } from "../test/variantNames.ts";
import {
  canBeCritical,
  dropUselessRules,
  getAbundantBlockReason,
  getChangeBlockReason,
  getCriticalRankBlockReason,
  getFlagBlockReason,
  getReverseBlockReason,
  getScarceBlockReason,
  getSpecialRankBlockReason,
  getSuitBlockReason,
  getSuitToggleBlockReason,
  getUselessInvertReason,
  getUselessReverseReason,
} from "./variantBlockReasons.ts";
import type { Choice } from "./variantBuilder.ts";
import {
  addExpertSuit,
  enterExpertMode,
  getChoice,
  getFlagTooltip,
  getNoRoomReason,
  getNormalChoice,
  getParts,
  getRecipe,
  isExpertAppearanceUsed,
  moveExpertRankTo,
  moveExpertSuit,
  moveExpertSuitTo,
  moveSuit,
  moveSuitTo,
  setExpertAppearance,
  setExpertCard,
  setRankRule,
  toggleCriticalRank,
  toggleDark,
  toggleFlag,
  toggleSuit,
  toggleSuitFlag,
} from "./variantBuilder.ts";
import { getSuitDescription } from "./variantDescriptions.ts";
// The server sends the names of the variants.
setTestVariantNames();

const FIVE_SUITS = getChoice("r-y-g-b-p");

function build(...steps: ReadonlyArray<(c: Choice) => Choice>): Choice {
  let current = FIVE_SUITS;
  for (const step of steps) {
    current = step(current);
  }
  return current;
}

function rule(code: string) {
  const found = getParts().specialRanks.find((p) => p.code === code);
  if (found === undefined) {
    throw new Error(`No special rank "${code}".`);
  }
  return found;
}

function suitPart(id: string) {
  const found = getParts().suits.find((p) => p.id === id);
  if (found === undefined) {
    throw new Error(`No suit "${id}".`);
  }
  return found;
}

describe("variant builder", () => {
  test("writes back each recipe that it reads", () => {
    const recipes = [
      ...TEST_VARIANT_RECIPES,
      ...CURATED_VARIANT_GROUPS.flatMap(({ recipes: group }) => group),
      // The server gives a table the most canonical recipe of its game, which can leave out Red.
      "y-g-tomato-mahogany-carrot",
      // A deck in an order that the builder does not make.
      "tomato-p-r-mahogany.rev",
    ];
    const missed = recipes.filter(
      (recipe) => getRecipe(getChoice(recipe)) !== recipe,
    );
    expect(missed).toEqual([]);
  });

  test("keeps explicit suit choices in their selected order", () => {
    const choice = toggleSuit(FIVE_SUITS, "ra");
    expect(getRecipe(choice)).toBe("r-y-g-b-p-ra");
    expect(getRecipe(toggleSuit(choice, "y"))).toBe("r-g-b-p-ra");
    expect(getRecipe(moveSuit(FIVE_SUITS, "y", -1))).toBe("y-r-g-b-p");
    const reordered = moveSuit(FIVE_SUITS, "y", -1);
    expect(getRecipe(toggleDark(reordered, "y"))).toBe("y.dark-r-g-b-p");
    expect(toggleSuit(FIVE_SUITS, "r.dark")).toEqual(FIVE_SUITS);
    expect(
      getSuitToggleBlockReason(getChoice("r"), suitPart("r")),
    ).toBeDefined();
  });

  test("moves a suit across several positions without changing its flags", () => {
    const choice = getChoice("r.rev-y-g.inv-b-p_5crit");
    const moved = moveSuitTo(choice, "r", 3);
    expect(getRecipe(moved)).toBe("y-g.inv-b-r.rev-p_5crit");
    expect(getRecipe(moveSuitTo(moved, "r", 0))).toBe(getRecipe(choice));
    expect(moveSuitTo(choice, "missing", 0)).toBe(choice);
    expect(moveSuitTo(choice, "r", -1)).toBe(choice);
    expect(moveSuitTo(choice, "r", choice.suits.length)).toBe(choice);
  });

  test("keeps equivalent rules until the player changes them", () => {
    const choice = getChoice("r-y-g-b-or.inv_5crit_cb_cm_extracard_lesscard");
    expect(dropUselessRules(choice)).toEqual(choice);
    expect(toggleFlag(FIVE_SUITS, "lesscard").flags.has("lesscard")).toBe(true);
    const blind = getChoice("r-y-g-b-p_cb");
    expect(getRecipe(toggleFlag(blind, "cm"))).toBe("r-y-g-b-p_cb_cm");
    expect(getUselessInvertReason(choice, "or")).toBeUndefined();
  });

  test("gives several ranks a special rule", () => {
    const choice = build(
      (c) => setRankRule(c, 5, "br"),
      (c) => setRankRule(c, 1, "pi"),
    );
    expect(getRecipe(choice)).toBe("r-y-g-b-p_1pi_5br");

    // A rank has one rule, but a rule can be on several ranks.
    expect(getRecipe(setRankRule(choice, 5, "ra"))).toBe("r-y-g-b-p_1pi_5ra");
    expect(getRecipe(setRankRule(choice, 2, "pi"))).toBe(
      "r-y-g-b-p_1pi_2pi_5br",
    );

    expect(getRecipe(setRankRule(choice, 5, undefined))).toBe("r-y-g-b-p_1pi");
  });

  test("knows when a critical rank changes the deck", () => {
    expect(canBeCritical(FIVE_SUITS, 5)).toBe(false);
    expect(canBeCritical(FIVE_SUITS, 4)).toBe(true);
    expect(canBeCritical(toggleSuitFlag(FIVE_SUITS, "p", "rev"), 5)).toBe(true);
    expect(canBeCritical(toggleFlag(FIVE_SUITS, "sudoku"), 5)).toBe(true);
    expect(canBeCritical(toggleFlag(FIVE_SUITS, "updown"), 1)).toBe(false);
  });

  test("makes several ranks critical, from the lowest up", () => {
    const choice = build(
      (c) => toggleCriticalRank(c, 4),
      (c) => toggleCriticalRank(c, 2),
    );
    expect(getRecipe(choice)).toBe("r-y-g-b-p_2crit_4crit");
    expect(getChoice(getRecipe(choice))).toEqual(choice);
    expect(getRecipe(toggleCriticalRank(choice, 4))).toBe("r-y-g-b-p_2crit");
  });

  test("offers every suit and rule", () => {
    const parts = getParts();
    expect(parts.suits.map(({ id }) => id)).toContain("gold");
    expect(parts.specialRanks.map(({ code }) => code)).toContain("de");
    expect(
      [
        ...parts.allClueFlags,
        ...parts.colorClueFlags,
        ...parts.rankClueFlags,
        ...parts.playFlags,
        ...parts.handFlags,
      ].map(({ name }) => name),
    ).toContain("Cow and Pig");
  });

  test("shows the second suit of each dual-color pair apart", () => {
    const names = getParts()
      .suits.filter(({ group }) => group === "ambiguousDualColor")
      .map(({ suit }) => suit.name);
    expect(names).toEqual(["Tangerine", "Violet", "Jungle"]);
  });

  test("groups the rules about clues by clue type", () => {
    const {
      allClueFlags,
      colorClueFlags,
      rankClueFlags,
      playFlags,
      handFlags,
    } = getParts();
    expect(allClueFlags.map(({ flag }) => flag)).toEqual([
      "emptyclues",
      "starved",
      "alt",
      "cowpig",
      "duck",
    ]);
    expect(colorClueFlags.map(({ flag }) => flag)).toEqual(["cb", "cm"]);
    expect(rankClueFlags.map(({ flag }) => flag)).toEqual([
      "nb",
      "nm",
      "oe",
      "syn",
      "funnels",
      "chimneys",
    ]);
    expect(playFlags.map(({ flag }) => flag)).toEqual([
      "allornothing",
      "deckplays",
      "updown",
      "hole",
      "sudoku",
    ]);
    expect(handFlags.map(({ flag }) => flag)).toEqual([
      "extracard",
      "lesscard",
    ]);
  });

  test("describes each suit from its rules", () => {
    expect(getSuitDescription(getSuit("Rainbow"))).toBe(
      "Every color clue touches its cards.",
    );
    expect(getSuitDescription(getSuit("Black"))).toBe(
      "Black clues touch its cards. It has one card of each rank, so every card is critical.",
    );
    expect(getSuitDescription(getSuit("Tangerine"))).toBe(
      "Red and Yellow clues all touch its cards, and each of them touches other suits too. One color clue does not tell which suit a card is, but two can. Peach and Yam take the same clues. With two of these suits in a game, no color clue tells their cards apart.",
    );
    expect(getSuitDescription(getSuit("Tomato"))).toBe(
      "Red clues touch its cards, and the cards of other red suits, such as Red, Mahogany, and Carrot. With two red suits in a game, a Red clue cannot tell them apart, so the players must find the suit another way.",
    );
  });
  test("adds and removes suits without filling or replacing slots", () => {
    const choice = build(
      (c) => toggleSuit(c, "p"),
      (c) => toggleSuit(c, "ra"),
    );
    expect(getRecipe(choice)).toBe("r-y-g-b-ra");
    expect(getRecipe(toggleSuit(choice, "ra"))).toBe("r-y-g-b");
    expect(getRecipe(toggleSuit(choice, "bk"))).toBe("r-y-g-b-ra-bk");
    const reordered = getChoice("y-r-g-b-p");
    expect(getRecipe(moveSuit(reordered, "y", -1))).toBe("y-r-g-b-p");
    expect(getRecipe(moveSuit(reordered, "p", 1))).toBe("y-r-g-b-p");
    expect(getNoRoomReason(getChoice("r-y-g-b-p-t-ra-bk"), "wh")).toContain(
      "maximum",
    );
    expect(
      getParts()
        .suits.filter(({ group }) => group === "normal")
        .map(({ id }) => id),
    ).toEqual(["r", "y", "g", "b", "p", "t"]);
  });

  test("allows redundant modifiers without normalizing the selected recipe", () => {
    for (const recipe of [
      "r-y-g-b-or.inv_5crit",
      "r-y-g-b-p_cb_cm",
      "r-y-g-b-p_emptyclues_nb_oe",
      "r-y-g-b-p_cowpig_duck",
      "r-y-g-b-p_1scarce_1abundant",
      "r-y-g-b-br.rev",
      "r-y-g-b-p.rev_updown",
    ]) {
      const choice = getChoice(recipe);
      expect(getRecipe(dropUselessRules(choice))).toBe(recipe);
      expect(getChangeBlockReason(FIVE_SUITS, choice), recipe).toBeUndefined();
    }
    expect(
      getUselessReverseReason(getChoice("r-y-g-b-br"), "br"),
    ).toBeUndefined();
    expect(getCriticalRankBlockReason(FIVE_SUITS, 5)).toBeUndefined();
    expect(
      getAbundantBlockReason(getChoice("r-y-g-b-p_2crit"), 2),
    ).toBeUndefined();
    expect(
      getScarceBlockReason(getChoice("r-y-g-b-p_1abundant")),
    ).toBeUndefined();
    expect(
      getSuitBlockReason(getChoice("r-y-g-b-p_cm"), getSuit("Rainbow")),
    ).toBeUndefined();
    expect(
      getSpecialRankBlockReason(getChoice("r-y-g-b-p_nm"), 1, rule("pi")),
    ).toBeUndefined();
    expect(getFlagTooltip(getChoice("r-y-g-b-p_cb"), "cm")).not.toContain(
      "Turns off",
    );
  });

  test("blocks unplayable changes without replacing existing selections", () => {
    for (const [recipe, problem] of [
      ["r-y-g-b-p_cm_nm", "no clues"],
      ["r-y-g-b-p_alt_nm", "Alternating Clues"],
      ["r-y-g-b-p.rev_sudoku", "Sudoku cannot"],
      ["r-y-g-b-p_updown_sudoku", "Sudoku cannot"],
      ["r-y-g-b-p-ra_sudoku", "at most"],
      ["r-y-g-b-p_oe_funnels", "Funnels and Chimneys"],
      ["r-y-g-b-p_1pi_chimneys", "Funnels and Chimneys"],
      ["r_1crit_2crit_3crit_4crit", "too few"],
    ] as const) {
      const choice = getChoice(recipe);
      expect(getChangeBlockReason(FIVE_SUITS, choice), recipe).toContain(
        problem,
      );
      expect(getRecipe(choice)).toBe(recipe);
    }
    const reversed = getChoice("r-y-g-b-p.rev");
    expect(getFlagBlockReason(reversed, "sudoku")).toContain("Sudoku cannot");
    expect(getRecipe(toggleFlag(reversed, "updown"))).toBe(
      "r-y-g-b-p.rev_updown",
    );
    const extraCard = getChoice("r-y-g-b-p_extracard");
    expect(getRecipe(toggleFlag(extraCard, "lesscard"))).toBe(
      "r-y-g-b-p_extracard_lesscard",
    );
    expect(
      getReverseBlockReason(getChoice("r-y-g-b-p_updown")),
    ).toBeUndefined();
  });
});

describe("expert builder", () => {
  test("keeps the last card type of each suit", () => {
    let choice = enterExpertMode(FIVE_SUITS);
    for (const rank of [1, 2, 3, 4]) {
      choice = setExpertCard(choice, 0, rank, { copies: 0 });
    }
    expect(setExpertCard(choice, 0, 5, { copies: 0 })).toBe(choice);
  });

  test("derives available clues without losing zero-copy card mappings", () => {
    let choice = enterExpertMode(FIVE_SUITS);
    for (const rank of [2, 3, 4, 5]) {
      choice = setExpertCard(choice, 0, rank, { clueColors: [] });
    }
    const absent = setExpertCard(choice, 0, 1, { copies: 0 });
    expect(absent.expert?.clueColors).not.toContain("Red");
    expect(absent.expert?.suits[0]?.cards[0]?.clueColors).toEqual(["Red"]);
    const restored = setExpertCard(absent, 0, 1, { copies: 1 });
    expect(restored.expert?.clueColors).toContain("Red");
  });

  test("carries rank settings over and returns to the same normal recipe", () => {
    const original = getChoice("r-y-g-b-p_1pi_3crit_2abundant");
    const expanded = enterExpertMode(original);
    expect(getNormalChoice(expanded).losesRules).toBe(false);
    expect(getRecipe(getNormalChoice(expanded).choice)).toBe(
      getRecipe(original),
    );
    expect(getChoice(getRecipe(expanded)).expert).toEqual(expanded.expert);
  });
  test("keeps card rules when changing appearance and blocks repeated base appearances", () => {
    const original = enterExpertMode(FIVE_SUITS);
    const changed = setExpertCard(original, 0, 1, {
      copies: 0,
      clueColors: [],
      clueRanks: [],
      inverted: true,
    });
    const renamed = setExpertAppearance(changed, 0, "ra");
    expect(renamed.expert).toEqual(changed.expert);
    expect(isExpertAppearanceUsed(renamed, "ra.dark")).toBe(true);
    expect(setExpertAppearance(renamed, 1, "ra.dark")).toEqual(renamed);
    expect(getNormalChoice(changed).losesRules).toBe(true);
  });
  test("moves rules with their suit and prepopulates only a newly added suit", () => {
    const original = enterExpertMode(FIVE_SUITS);
    const changed = setExpertCard(original, 0, 1, { copies: 0 });
    const moved = moveExpertSuit(changed, 0, 1);
    expect(moved.suits[1]?.id).toBe("r");
    expect(moved.expert?.suits[1]).toEqual(changed.expert?.suits[0]);
    const added = addExpertSuit(changed, "ra");
    expect(added.expert?.suits.slice(0, -1)).toEqual(changed.expert?.suits);
    expect(added.expert?.suits.at(-1)?.cards[0]?.clueColors).toHaveLength(5);
  });
});

describe("expert drag destinations", () => {
  test("moves a suit across several slots with its complete rules", () => {
    const choice = setExpertCard(enterExpertMode(FIVE_SUITS), 0, 1, {
      copies: 0,
      inverted: true,
      clueColors: [],
      clueRanks: [5],
    });
    const moved = moveExpertSuitTo(choice, 0, 3);
    expect(moved.suits.map((suit) => suit.id)).toEqual([
      "y",
      "g",
      "b",
      "r",
      "p",
    ]);
    expect(moved.expert?.suits[3]).toEqual(choice.expert?.suits[0]);
    expect(getChoice(getRecipe(moved)).expert).toEqual(moved.expert);
  });
  test("moves a rank across several slots without changing any card rule", () => {
    const choice = setExpertCard(enterExpertMode(FIVE_SUITS), 0, 1, {
      copies: 0,
      inverted: true,
      clueColors: [],
      clueRanks: [5],
    });
    const moved = moveExpertRankTo(choice, 0, 0, 3);
    expect(moved.expert?.suits[0]?.cards.map((card) => card.rank)).toEqual([
      2, 3, 4, 1, 5,
    ]);
    expect(moved.expert?.suits[0]?.cards[3]).toEqual(
      choice.expert?.suits[0]?.cards[0],
    );
    expect(moved.expert?.suits.slice(1)).toEqual(choice.expert?.suits.slice(1));
  });
});
