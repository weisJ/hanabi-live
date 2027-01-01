import { CURATED_VARIANT_GROUPS } from "@hanabi-live/data";
import { getNameRecipe, getRecipeName } from "@hanabi-live/game";
import { expect, test } from "vitest";
import { RULE_ICONS } from "./CuratedVariants.tsx";
import { getRecipeDescription, getRecipeDeckSuits } from "./variantBuilder.ts";

const CURATED_VARIANT_RECIPES: readonly string[] =
  CURATED_VARIANT_GROUPS.flatMap(({ recipes }) => recipes);

test("the client names every curated variant, which is listed once", () => {
  for (const recipe of CURATED_VARIANT_RECIPES) {
    expect(() => getRecipeName(recipe), recipe).not.toThrow();
  }
  expect(new Set(CURATED_VARIANT_RECIPES).size).toBe(
    CURATED_VARIANT_RECIPES.length,
  );
});

test("each rule of the menu has an icon, and each icon has a rule", () => {
  const rules = CURATED_VARIANT_GROUPS.find(({ label }) => label === "Rules");
  expect([...RULE_ICONS.keys()].toSorted()).toEqual(rules?.recipes.toSorted());
});

test("the tooltip of each curated variant says what the variant adds", () => {
  for (const { label, recipes } of CURATED_VARIANT_GROUPS) {
    if (label === undefined) {
      continue;
    }
    for (const recipe of recipes) {
      expect(getRecipeDescription(recipe), recipe).not.toHaveLength(0);
    }
  }
});

test("the tooltip of a special rank names the rank", () => {
  expect(getRecipeDescription("r-y-g-b-p_1pi")).toEqual([
    "The 1s are touched like Pink cards. Every rank clue touches them. There is no 1 clue.",
  ]);
});

test("the tooltip of a variant with one special suit does not repeat its name", () => {
  expect(getRecipeDescription("r-y-g-b-om")).toEqual([
    "Every color clue touches its cards. Every rank clue touches its cards.",
  ]);
});

test("the curated five-suit Dual-Color deck puts Cardinal last", () => {
  const recipe = "peach-lime-cyan-indigo-cardinal";
  expect(CURATED_VARIANT_RECIPES).toContain(recipe);
  expect(getRecipeName(recipe)).toBe("Dual-Color");
  const suits = getRecipeDeckSuits(recipe);
  expect(suits).toHaveLength(5);
  for (const [index, suit] of suits.entries()) {
    const next = suits[(index + 1) % suits.length]!;
    const shared = suit.clueColors.filter(({ name }) =>
      next.clueColors.some((color) => color.name === name),
    );
    expect(shared, `${suit.name} and ${next.name}`).toHaveLength(1);
  }
  expect(getNameRecipe("Dual-Color")).toBe(recipe);
  expect(getNameRecipe(getRecipeName("peach-cardinal-lime-cyan-indigo"))).toBe(
    "peach-cardinal-lime-cyan-indigo",
  );
});

test("curates every special suit in both sizes, in consecutive groups", () => {
  const specialSuitsIndex = CURATED_VARIANT_GROUPS.findIndex(
    ({ label }) => label === "Special suits",
  );
  expect(specialSuitsIndex).toBeGreaterThanOrEqual(0);
  const five = CURATED_VARIANT_GROUPS[specialSuitsIndex]!;
  const six = CURATED_VARIANT_GROUPS[specialSuitsIndex + 1]!;
  expect(six.label).toBe("Special suits (6 suits)");
  expect(six.showSuitColor).toBe(true);
  expect(five.recipes).toContain("r-y-g-b-bk");
  expect(five.recipes).toContain("r-y-g-b-ra");
  expect(six.recipes).toEqual(
    five.recipes.map((recipe) => recipe.replace(/^r-y-g-b-/u, "r-y-g-b-p-")),
  );
  expect(getRecipeName("r-y-g-b-p-ra")).toBe("Rainbow (6 Suits)");
});
