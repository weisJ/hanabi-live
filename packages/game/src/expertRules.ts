import type { ExpertRules } from "./recipe.ts";

/**
 * Derive available clues from cards that are present without discarding zero-copy card settings.
 */
export function normalizeExpertRules(expert: ExpertRules): ExpertRules {
  const cards = expert.suits
    .flatMap((suit) => suit.cards)
    .filter((card) => card.copies > 0);
  const clueColors = [...new Set(cards.flatMap((card) => card.clueColors))];
  const clueRanks = [...new Set(cards.flatMap((card) => card.clueRanks))];
  clueColors.sort();
  clueRanks.sort((a, b) => a - b);
  return {
    ...expert,
    clueColors,
    clueRanks,
  };
}
