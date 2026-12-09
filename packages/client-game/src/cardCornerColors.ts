import type { Color, Rank, Suit, Variant } from "@hanabi-live/game";
import {
  COLORS_MAP,
  doesCardMatchClueColor,
  getRecipeDeck,
} from "@hanabi-live/game";

const COLOR_ORDER = [...COLORS_MAP.keys()] as const;
const NO_COLOR_CORNERS = [
  {
    name: "No color clues",
    abbreviation: "",
    fill: "#ffffff",
    fillColorblind: "#ffffff",
  },
] as const satisfies readonly Color[];
const baseVariants = new WeakMap<Variant, Variant>();

/**
 * Keep the suit's usual corner slices unless this rank has different expert color matches. A custom
 * set can contain one or many colors. White corners mark cards with no color clues.
 */
export function getCardCornerColors(
  variant: Variant,
  suit: Suit,
  rank: Rank | undefined,
): readonly Color[] {
  const usualCorners = suit.clueColors.length > 1 ? suit.clueColors : [];
  const card =
    rank === undefined
      ? undefined
      : variant.expert?.suits[variant.suits.indexOf(suit)]?.cards.find(
          (other) => other.rank === rank,
        );
  if (card === undefined || rank === undefined) {
    return usualCorners;
  }
  if (card.clueColors.length === 0) {
    return NO_COLOR_CORNERS;
  }
  function colorNamed(name: string): Color {
    const color =
      suit.clueColors.find((other) => other.name === name)
      ?? variant.clueColors.find((other) => other.name === name)
      ?? COLORS_MAP.get(name);
    if (color === undefined) {
      throw new Error(`Unknown card clue color: ${name}`);
    }
    return color;
  }
  // The normal base deck keeps Prism and Rainbow matching independent of edited clue palettes.
  let baseVariant = baseVariants.get(variant);
  if (baseVariant === undefined) {
    baseVariant = getRecipeDeck(variant.recipe);
    baseVariants.set(variant, baseVariant);
  }
  const baseSuit = baseVariant.suits[variant.suits.indexOf(suit)];
  if (baseSuit === undefined) {
    return usualCorners;
  }
  const baseColors = baseVariant.clueColors
    .filter((color) =>
      doesCardMatchClueColor(baseVariant, color, baseSuit, rank),
    )
    .map((color) => color.name);
  if (
    baseColors.length === card.clueColors.length
    && baseColors.every((name) => card.clueColors.includes(name))
  ) {
    return usualCorners;
  }
  const colors = card.clueColors.map(colorNamed);
  colors.sort(
    (a, b) => COLOR_ORDER.indexOf(a.name) - COLOR_ORDER.indexOf(b.name),
  );
  return colors;
}
