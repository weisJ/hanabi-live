import { describe, expect, test } from "bun:test";
import { TEST_VARIANTS } from "../test/testVariants.ts";
import { parseRecipe } from "./recipe.ts";
import { getNameRecipe, getRecipeName } from "./recipeName.ts";

describe("getRecipeName", () => {
  test.each([
    ["Expert r[R]", "Expert r"],
    ["Expert[||1+,5+] r-y-g", "Expert[||1+,5+] r-y-g"],
    ["Expert[|14325] r-y-g_starved", "Expert[|14325] r-y-g_starved"],
    ["Expert[||1:-:12] r-y-g", "Expert[||1:-:12] r-y-g"],
    ["Expert[||1:-:12] r", "Expert r[||1:-:12]"],
    ["Expert r[||1+,5+]", "Expert r[||1+,5+]"],
    ["Expert r[||3x1!+]", "Expert r[||3x1!+]"],
    [
      "Expert r-y-g-b-p-ra[BP||1:,2:YG,3:GB,5:RP]",
      "Expert r-y-g-b-p-ra[||1:,2:YG,3:GB,4:BP,5:RP]",
    ],
    [
      "Expert r-y-g-b-p-ra[BP||1:,2:YG,3:GB]",
      "Expert r-y-g-b-p-ra[BP||1:,2:YG,3:GB]",
    ],
    ["Expert r-y[|14325]-g-b-p-ra", "Expert r-y[|14325]-g-b-p-ra"],
    [
      "Expert r[R||3x1,4!,5x2!]-y[YB||4:RYB:1234]-b[B||1!]",
      "Expert r[||3x1,4!,5x2!]-y[YB||4:RYB:1234]-b[||1!]",
    ],
    ["Expert r[-]", "Expert r[-]"],
    ["Expert r[||1x0,5x0]", "Expert r[||1x0,5x0]"],
    ["Expert or[]", "Expert or[]"],
    ["Expert r.rev", "Expert r.rev"],
    ["Expert r[||3:-:]", "Expert r[||3:-:]"],
    ["Expert r[BrPiBl]", "Expert r[BlPiBr]"],
  ])("reads expert code %s", (name, canonical) => {
    const recipe = getNameRecipe(name);
    expect(recipe).toBeDefined();
    if (recipe === undefined) {
      throw new Error("Missing expert recipe.");
    }
    expect(getRecipeName(recipe)).toBe(canonical);
    expect(getNameRecipe(canonical)).toBe(recipe);
  });

  test("shares repeated expert clue settings across suits", () => {
    const settings = "||1:-:12,2:-:23,3:-:34,4:-:45,5:-:15";
    const expanded = `Expert ${["r", "y", "g", "b", "p"].map((suit) => `${suit}[${settings}]`).join("-")}`;
    const shared = `Expert[${settings}] r-y-g-b-p`;
    const recipe = getNameRecipe(expanded);
    expect(recipe).toBeDefined();
    if (recipe === undefined) {
      throw new Error("Missing expert recipe.");
    }
    expect(getRecipeName(recipe)).toBe(shared);
    expect(getNameRecipe(shared)).toBe(recipe);
  });

  test("suit settings replace a shared rank override", () => {
    const shared = getNameRecipe("Expert[||1:-:12,2:-:23] r[||1:-:15]-y-g");
    expect(shared).toBe(
      getNameRecipe(
        "Expert r[||1:-:15,2:-:23]-y[||1:-:12,2:-:23]-g[||1:-:12,2:-:23]",
      ),
    );
    expect(shared).toBeDefined();
  });

  test("shared clues keep each suit's colors and allow local color and rank settings", () => {
    const shared = getNameRecipe("Expert[||1:-:12] r-y[R||1:-:15]-g");
    const expanded = getNameRecipe(
      "Expert r[||1:-:12]-y[R||1:-:15]-g[||1:-:12]",
    );
    expect(shared).toBeDefined();
    expect(shared).toBe(expanded);
    if (shared === undefined) {
      throw new Error("Missing expert recipe.");
    }
    expect(getNameRecipe(getRecipeName(shared))).toBe(shared);
    expect(
      parseRecipe(shared).expert?.suits.map(
        (suit) => suit.cards[0]?.clueColors,
      ),
    ).toEqual([["Red"], ["Red"], ["Green"]]);
  });

  test.each([
    "Expert[R] r-y-g",
    "Expert[-] r-y-g",
    "Expert[|51234|1+:-:12] r-y-g_starved",
    "Expert[||1:RY:12,3x1!] r-y[||1:-:15]-g",
    "Expert[||1+] r[||1]-y-g",
    "Expert[] or-r.rev",
  ])("round trips shared settings %s", (name) => {
    const recipe = getNameRecipe(name);
    expect(recipe).toBeDefined();
    if (recipe === undefined) {
      throw new Error("Missing expert recipe.");
    }
    expect(getNameRecipe(getRecipeName(recipe))).toBe(recipe);
  });

  test("uses plus to toggle hint recovery from the rank default", () => {
    const recipe = getNameRecipe("Expert r[||1+,5+]");
    if (recipe === undefined) {
      throw new Error("Missing expert recipe.");
    }
    const cards = parseRecipe(recipe).expert?.suits[0]?.cards;
    expect(cards?.[0]?.givesClue).toBe(true);
    expect(cards?.[4]?.givesClue).toBe(false);
    expect(cards?.[1]?.givesClue).toBeUndefined();
  });

  test("keeps every card setting in an expert name", () => {
    const recipe = getNameRecipe(
      "Expert r[||3x1,4!,5x2!]-y[YB||4:RYB:1234]-b[||1!]",
    );
    if (recipe === undefined) {
      throw new Error("Missing expert recipe.");
    }
    const { expert } = parseRecipe(recipe);
    expect(expert?.suits[0]?.cards.map(({ copies }) => copies)).toEqual([
      3, 2, 1, 2, 2,
    ]);
    expect(
      expert?.suits[0]?.cards
        .filter(({ inverted }) => inverted)
        .map(({ rank }) => rank),
    ).toEqual([4, 5]);
    expect(expert?.suits[1]?.cards[3]).toEqual({
      rank: 4,
      copies: 2,
      inverted: false,
      clueColors: ["Blue", "Red", "Yellow"],
      clueRanks: [1, 2, 3, 4],
    });
    expect(expert?.suits[2]?.cards[0]?.inverted).toBe(true);
  });

  test("derives available clues from positive-copy cards and retains zero-copy mappings", () => {
    const recipe = getNameRecipe("Expert r[-||1x0:BlPi:15,2:-:,3:-:,4:-:,5x0]");
    if (recipe === undefined) {
      throw new Error("Missing expert recipe.");
    }
    const parsed = parseRecipe(recipe);
    expect(parsed.expert?.clueColors).toEqual([]);
    expect(parsed.expert?.clueRanks).toEqual([]);
    expect(parsed.expert?.suits[0]?.cards[0]?.clueColors).toEqual([
      "Black",
      "Pink",
    ]);
    expect(getNameRecipe(getRecipeName(recipe))).toBe(recipe);
  });

  test.each([
    "Expert[|||] r-y-g",
    "Expert[||1:-:12,1:-:15] r-y-g",
    "Expert[|11245] r[|12345]-y-g",
    "Expert[||1:Q] r[||1:-:12]-y[||1:-:12]-g[||1:-:12]",
    "Expert[||1:-:11] r[||1:-:12]-y-g",
    "Expert[||1:-:12]r-y-g",
    "Expert r[|11245]",
    "Expert r[|1234]",
    "Expert r[|12346]",
    "Expert r[||3x-1]",
    "Expert r[||1x03]",
    "Expert r[||3!,3x1]",
    "Expert r[Q]",
    "Expert r[RR]",
    "Expert r[||1x0,2x0,3x0,4x0,5x0]",
    "Expert r[|||]",
  ])("rejects malformed expert code %s", (name) => {
    expect(getNameRecipe(name)).toBeUndefined();
  });

  test("names each test variant as the server does", () => {
    const wrong = TEST_VARIANTS.filter(
      ({ name, recipe }) => getRecipeName(recipe) !== name,
    ).map(({ name, recipe }) => [recipe, name, getRecipeName(recipe)]);
    expect(wrong).toEqual([]);
  });

  test("gives ordered recipes distinct names that parse back exactly", () => {
    const recipes = [
      "r-y-g-b-p",
      "y-r-g-b-p",
      "p-b-g-y-r",
      "r-y-g-b-bk-ra",
      "bk-ra-r-y-g-b",
      "r-y-g-b-ra-bk",
      "ruby-yam-geas",
      "yam-ruby-geas",
      "r-y-g-p-jade-pr",
      "r-y-g-b-jade-pr",
      "pr-y-g-b-r-jade",
      "r-y-g-b-ra.dark.rev.inv_1pi_4crit_starved",
      "ra.dark.rev.inv-r-y-g-b_1pi_4crit_starved",
      "r-y-g-b-p_cb_cm",
      "r-y-g-b-p_cm",
    ];
    const names = recipes.map(getRecipeName);
    expect(new Set(names).size).toBe(recipes.length);
    expect(getRecipeName("y-r-g-b-p")).toBe("No Variant [y-r-g-b-p]");
    for (const recipe of recipes) {
      expect(getNameRecipe(getRecipeName(recipe))).toBe(recipe);
    }
    expect(getNameRecipe("3 Suits [r-y-r]")).toBeUndefined();
    expect(getNameRecipe("Red & Red (2 Suits)")).toBeUndefined();
    expect(getNameRecipe("Black [y-r-g-b-p]")).toBeUndefined();
    expect(getNameRecipe("No Variant [r-y-g-b-p]")).toBeUndefined();
    expect(getNameRecipe("No Variant [y-r-g-b-x]")).toBeUndefined();
    expect(getNameRecipe("No Variant [y-r-g-b-p] trailing")).toBeUndefined();
  });

  test("names a reversed suit of a suit set by itself", () => {
    expect(getRecipeName("ruby-yam-geas")).toBe("Matryoshka (3 Suits)");
    expect(getRecipeName("ruby-yam-geas.rev")).toBe(
      "Ruby & Yam & Geas Reversed (3 Suits)",
    );
  });

  test("names a dark suit of a suit set by itself", () => {
    expect(getRecipeName("peach-lime-cyan-indigo-cardinal-pi.dark")).toBe(
      "Dual-Color & Dark Pink (6 Suits)",
    );
    expect(
      getRecipeName(
        "peach-pi.dark-cardinal.dark-lime.dark-cyan.dark-indigo.dark",
      ),
    ).toBe(
      "Peach & Dark Pink & Dark Cardinal & Dark Lime & Dark Cyan & Dark Indigo (6 Suits)",
    );
  });

  test("names a dark normal suit", () => {
    expect(getRecipeName("r-y-bk-g.dark-b.dark")).toBe(
      "Black & Dark Green & Dark Blue",
    );
    expect(getRecipeName("bk-r.dark-y.dark")).toBe(
      "Black & Dark Red & Dark Yellow (3 Suits)",
    );
  });

  test("names an inverted suit", () => {
    expect(getRecipeName("r-y-g-b-p.inv")).toBe("Purple Inverted");
    expect(getRecipeName("r-y-g-b-ra.dark.rev.inv")).toBe(
      "Dark Rainbow Reversed Inverted",
    );
    expect(getRecipeName("ruby-yam-geas.inv")).toBe(
      "Ruby & Yam & Geas Inverted (3 Suits)",
    );
  });
});

describe("getNameRecipe", () => {
  test("gives a recipe that has the name of each test variant", () => {
    const wrong = TEST_VARIANTS.filter(({ name }) => {
      const recipe = getNameRecipe(name);
      return recipe === undefined || getRecipeName(recipe) !== name;
    }).map(({ name }) => [name, getNameRecipe(name)]);
    expect(wrong).toEqual([]);
  });

  test("reads a custom name in any case and order", () => {
    expect(getNameRecipe("rainbow & black (6 suits)")).toBe("r-y-g-b-ra-bk");
    expect(
      getNameRecipe("Up or Down & Clue Starved & Pink-Ones & Critical Fours"),
    ).toBe("r-y-g-b-p_1pi_4crit_starved_updown");
    expect(getNameRecipe("Totally Blind & Purple Reversed")).toBe(
      "r-y-g-b-p.rev_cb_nb",
    );
    expect(getNameRecipe("Purple Inverted")).toBe("r-y-g-b-p.inv");
    expect(getNameRecipe("Dark Rainbow Reversed Inverted")).toBe(
      "r-y-g-b-ra.dark.rev.inv",
    );
    expect(getNameRecipe("Black & Dark Green & Dark Blue")).toBe(
      "r-y-bk-g.dark-b.dark",
    );
    expect(getNameRecipe("Matryoshka (4 Suits)")).toBe("ruby-yam-geas-beatnik");
    expect(getNameRecipe("No Variant")).toBe("r-y-g-b-p");
  });

  test("reads the normal suits that a name names", () => {
    expect(
      getNameRecipe("Red & Yellow & Green & Purple & Jade & Prism (6 Suits)"),
    ).toBe("r-y-g-p-jade-pr");
    expect(getNameRecipe("Jade & Prism (6 Suits)")).toBe("r-y-g-b-jade-pr");
  });

  test("fills the deck with normal suits of colors that no named suit shares", () => {
    expect(getNameRecipe("Tomato & Mahogany & Emerald & Olive")).toBe(
      "y-tomato-mahogany-emerald-olive",
    );
  });

  test("keeps a normal suit whose color only one named suit has", () => {
    // Without Red, Tomato would share its color with no other suit.
    expect(getNameRecipe("Synesthesia & Tomato")).toBe("r-y-g-b-tomato_syn");
    expect(getNameRecipe("Tomato & Prism")).toBe("r-y-g-tomato-pr");
  });

  test("refuses text that is not a name", () => {
    expect(getNameRecipe("Nothing")).toBeUndefined();
    expect(getNameRecipe("Red")).toBeUndefined();
    expect(getNameRecipe("Rainbow (9 Suits)")).toBeUndefined();
  });
});
