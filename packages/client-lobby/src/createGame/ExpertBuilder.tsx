import { getCardBackgroundCss } from "@hanabi-live/client-core/cardArt/suitGradient.ts";
import { useAppSelector } from "@hanabi-live/client-core/store.ts";
import { tooltipRef } from "@hanabi-live/client-core/tooltipRef.ts";
import { useWindowSize } from "@hanabi-live/client-core/useWindowSize.ts";
import { CardFace } from "@hanabi-live/client-game/newUi/Card.tsx";
import type { ExpertCard, SuitIndex } from "@hanabi-live/game";
import {
  COLORS_MAP,
  DEFAULT_CARD_RANKS,
  MAX_DECK_SIZE,
  MAX_RANK,
  MAX_SUITS,
} from "@hanabi-live/game";
import { useId, useState } from "react";
import type { BuilderDragPreview } from "./BuilderSuitDeck.tsx";
import {
  BuilderDragCard,
  ExpertSuitDeck,
  getBuilderPreviewOffset,
} from "./BuilderSuitDeck.tsx";
import type { Choice } from "./variantBuilder.ts";
import {
  addExpertSuit,
  getDeckSuitIds,
  getDeckVariant,
  getIncompleteReason,
  getParts,
  isExpertAppearanceUsed,
  moveExpertRank,
  moveExpertRankTo,
  moveExpertSuit,
  moveExpertSuitTo,
  removeExpertSuit,
  setExpertAppearance,
  setExpertCard,
} from "./variantBuilder.ts";

const BUTTON =
  "tw:inline-flex tw:h-[28px] tw:box-border tw:cursor-pointer tw:items-center tw:justify-center tw:rounded-md tw:border tw:border-solid tw:border-border tw:bg-surface tw:px-2 tw:py-1 tw:text-text tw:enabled:hover:border-green tw:disabled:cursor-not-allowed tw:disabled:opacity-40";
const PILL = `${BUTTON} tw:inline-flex tw:shrink-0 tw:items-center tw:gap-[0.4em] tw:rounded-full tw:whitespace-nowrap tw:text-[0.9em] tw:leading-normal`;
const CARD_WIDTH = 112;
const MOBILE_EDITOR_MAX_WIDTH = 600;

/** A selected suit's full card rules, with appearance kept separate from gameplay. */
export function ExpertBuilder({
  choice,
  choose,
  nameField,
}: {
  readonly choice: Choice;
  readonly choose: (choice: Choice) => void;
  readonly nameField: React.ReactNode;
}): React.JSX.Element | null {
  const checkboxId = useId();
  const windowSize = useWindowSize();
  const [suitCardWidth, setSuitCardWidth] = useState<number>();
  const mobile = windowSize.width <= MOBILE_EDITOR_MAX_WIDTH;
  const cardWidth = mobile ? (suitCardWidth ?? CARD_WIDTH) : CARD_WIDTH;
  const colorblindMode = useAppSelector(
    (state) => state.session.settings.colorblindMode,
  );
  const reducedMotion = useAppSelector(
    (state) => state.session.settings.reducedMotion,
  );
  const [selectedId, setSelectedId] = useState<string>();
  const [picker, setPicker] = useState<"add" | "appearance">();
  const [rankPreview, setRankPreview] = useState<BuilderDragPreview>();
  const { expert } = choice;
  if (expert === undefined) {
    return null;
  }
  const ids = getDeckSuitIds(choice);
  const selectedIndex = selectedId === undefined ? -1 : ids.indexOf(selectedId);
  const index = Math.max(0, selectedIndex);
  const variant = getDeckVariant(choice, "Expert preview");
  const suit = variant.suits[index];
  const rules = expert.suits[index];
  const currentId = ids[index];
  if (suit === undefined || rules === undefined || currentId === undefined) {
    return null;
  }
  const total = expert.suits
    .flatMap((item) => item.cards)
    .reduce((sum, card) => sum + card.copies, 0);

  const suitPicker =
    picker === undefined ? undefined : (
      <SuitPicker
        choice={choice}
        except={picker === "appearance" ? index : undefined}
        onClose={() => {
          setPicker(undefined);
        }}
        onPick={(id) => {
          choose(
            picker === "add"
              ? addExpertSuit(choice, id)
              : setExpertAppearance(choice, index, id),
          );
          setSelectedId(id);
          setPicker(undefined);
        }}
      />
    );

  return (
    <div
      className="tw:flex tw:min-w-0 tw:flex-col tw:gap-3"
      data-expert-builder
    >
      <ExpertSuitDeck
        ids={ids}
        onCardWidthChange={setSuitCardWidth}
        onDrop={(id, destination) => {
          setSelectedId(currentId);
          choose(moveExpertSuitTo(choice, ids.indexOf(id), destination));
        }}
        onSelect={(id) => {
          setSelectedId(id);
          setPicker(undefined);
          setRankPreview(undefined);
        }}
        selectedId={currentId}
        variant={variant}
      >
        <button
          aria-expanded={picker === "add"}
          aria-label="Add a suit"
          className={`${BUTTON} tw:flex tw:items-center tw:justify-center tw:border-dashed tw:text-[2em] tw:leading-none`}
          disabled={choice.suits.length >= MAX_SUITS}
          onClick={() => {
            setPicker(picker === "add" ? undefined : "add");
          }}
          style={{
            width: "var(--builder-deck-card-width)",
            height: "var(--builder-deck-card-height)",
          }}
          type="button"
        >
          +
        </button>
      </ExpertSuitDeck>
      <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-[0.15em]">
        {nameField}
      </div>
      {picker === "add" && suitPicker}
      <section
        aria-label={`Expert rules for ${suit.displayName}`}
        className="tw:scroll-mt-20 tw:flex tw:min-w-0 tw:flex-col tw:gap-3 tw:rounded-lg tw:border tw:border-solid tw:border-border tw:bg-surface-sunken tw:p-3"
        data-expert-rules
      >
        <div
          className="tw:flex tw:flex-wrap tw:items-center tw:gap-2"
          data-expert-button-row
        >
          <ColorPill
            background={getCardBackgroundCss(suit)}
            expanded={picker === "appearance"}
            label={suit.displayName}
            name={`Change appearance of ${suit.displayName}`}
            onClick={() => {
              setPicker(picker === "appearance" ? undefined : "appearance");
            }}
            tooltip="Changes only the suit's name and appearance. Card counts, play order, inversion, and clue matches stay the same."
          />
          <div className="tw:flex tw:items-center tw:gap-2">
            {([-1, 1] as const).map((direction) => (
              <button
                aria-label={`Move suit ${direction === -1 ? "left" : "right"}`}
                className={BUTTON}
                disabled={
                  index + direction < 0
                  || index + direction >= choice.suits.length
                }
                key={direction}
                onClick={() => {
                  setSelectedId(currentId);
                  choose(moveExpertSuit(choice, index, direction));
                }}
                type="button"
              >
                {direction === -1 ? "\u{2190}" : "\u{2192}"}
              </button>
            ))}
            <button
              className={BUTTON}
              disabled={choice.suits.length === 1}
              onClick={() => {
                choose(removeExpertSuit(choice, index));
                setSelectedId(ids[Math.max(0, index - 1)]);
              }}
              type="button"
            >
              Remove
            </button>
          </div>
        </div>
        {picker === "appearance" && suitPicker}
        <p className="tw:m-0 tw:text-sm tw:text-text-label">
          Cards play in this order. Cards with zero copies are skipped.
        </p>
        <div
          className="tw:flex tw:min-w-0 tw:flex-col tw:gap-3"
          data-builder-drag-list
          data-expert-ranks
        >
          {rules.cards.map((card, position) => (
            <div
              className="tw:flex tw:min-w-0 tw:items-start tw:gap-2 tw:rounded-md tw:border tw:border-solid tw:border-border tw:p-2"
              data-expert-rank={card.rank}
              key={card.rank}
            >
              <div
                className={`tw:grid tw:shrink-0 tw:gap-2 ${mobile ? "tw:grid-cols-1 tw:justify-items-center" : "tw:grid-cols-[auto_auto] tw:grid-rows-[auto_1fr_auto] tw:items-start"}`}
                data-expert-rank-preview
              >
                <button
                  aria-label={`Move rank ${card.rank} earlier`}
                  className={`${BUTTON} ${mobile ? "" : "tw:col-start-1 tw:row-start-1"}`}
                  disabled={position === 0}
                  onClick={() => {
                    choose(moveExpertRank(choice, index, position, -1));
                  }}
                  type="button"
                >
                  {"\u{2191}"}
                </button>
                <div
                  className={`tw:flex tw:shrink-0 ${mobile ? "" : "tw:col-start-2 tw:row-span-3 tw:row-start-1"}`}
                  style={{ opacity: card.copies === 0 ? 0.35 : 1 }}
                >
                  <BuilderDragCard
                    cardWidth={cardWidth}
                    dropTarget={rankPreview?.target === position}
                    index={position}
                    name={`Drag rank ${card.rank} to change play order`}
                    onDrop={(destination) => {
                      choose(
                        moveExpertRankTo(choice, index, position, destination),
                      );
                    }}
                    onPreview={setRankPreview}
                    previewOffset={getBuilderPreviewOffset(
                      rankPreview,
                      position,
                    )}
                  >
                    <CardFace
                      colorblindMode={colorblindMode}
                      rank={card.rank}
                      reducedMotion={reducedMotion}
                      suitIndex={index as SuitIndex}
                      variant={variant}
                      width={cardWidth}
                    />
                  </BuilderDragCard>
                </div>
                <button
                  aria-label={`Move rank ${card.rank} later`}
                  className={`${BUTTON} ${mobile ? "" : "tw:col-start-1 tw:row-start-3"}`}
                  disabled={position === rules.cards.length - 1}
                  onClick={() => {
                    choose(moveExpertRank(choice, index, position, 1));
                  }}
                  type="button"
                >
                  {"\u{2193}"}
                </button>
              </div>
              <div
                className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-2"
                data-expert-rank-controls
              >
                <div
                  className={`tw:flex tw:flex-wrap tw:items-center ${mobile ? "tw:gap-2" : "tw:gap-x-6 tw:gap-y-2"}`}
                >
                  <div
                    aria-label={`Copies of rank ${card.rank}`}
                    className="tw:flex tw:items-center tw:justify-center tw:gap-2"
                    data-expert-button-row
                  >
                    <button
                      aria-label={`Remove a copy of rank ${card.rank}`}
                      className={BUTTON}
                      disabled={
                        card.copies === 0
                        || (card.copies === 1
                          && rules.cards.every(
                            (other) =>
                              other.rank === card.rank || other.copies === 0,
                          ))
                      }
                      onClick={() => {
                        choose(
                          setExpertCard(choice, index, card.rank, {
                            copies: card.copies - 1,
                          }),
                        );
                      }}
                      type="button"
                    >
                      &minus;
                    </button>
                    <output className="tw:min-w-5 tw:text-center">
                      {card.copies}
                    </output>
                    <button
                      aria-label={`Add a copy of rank ${card.rank}`}
                      className={BUTTON}
                      disabled={total >= MAX_DECK_SIZE}
                      onClick={() => {
                        choose(
                          setExpertCard(choice, index, card.rank, {
                            copies: card.copies + 1,
                          }),
                        );
                      }}
                      type="button"
                    >
                      +
                    </button>
                  </div>
                  <div className="tw:relative tw:inline-flex tw:h-[28px] tw:shrink-0 tw:items-center tw:text-sm">
                    <input
                      checked={card.inverted}
                      className="tw:absolute tw:m-0"
                      id={`${checkboxId}-${card.rank}`}
                      onChange={(event) => {
                        choose(
                          setExpertCard(choice, index, card.rank, {
                            inverted: event.target.checked,
                          }),
                        );
                      }}
                      type="checkbox"
                    />
                    <label
                      className="tw:m-0 tw:whitespace-nowrap tw:leading-[1.8em]"
                      htmlFor={`${checkboxId}-${card.rank}`}
                    >
                      Inverted
                    </label>
                  </div>
                  <div className="tw:relative tw:inline-flex tw:h-[28px] tw:shrink-0 tw:items-center tw:text-sm">
                    <input
                      checked={card.givesClue ?? card.rank === MAX_RANK}
                      className="tw:absolute tw:m-0"
                      id={`${checkboxId}-${card.rank}-clue`}
                      onChange={(event) => {
                        const defaultGivesClue = card.rank === MAX_RANK;
                        choose(
                          setExpertCard(choice, index, card.rank, {
                            givesClue:
                              event.target.checked === defaultGivesClue
                                ? undefined
                                : event.target.checked,
                          }),
                        );
                      }}
                      type="checkbox"
                    />
                    <label
                      className="tw:m-0 tw:whitespace-nowrap tw:leading-[1.8em]"
                      htmlFor={`${checkboxId}-${card.rank}-clue`}
                      ref={tooltipRef(
                        "Gives back a hint when this card is played successfully. A + in the name toggles the default: off for ranks 1-4, on for rank 5.",
                      )}
                    >
                      Gives a hint
                    </label>
                  </div>
                </div>
                <ColorClues
                  card={card}
                  options={[...COLORS_MAP.keys()]}
                  update={(values) => {
                    choose(
                      setExpertCard(choice, index, card.rank, {
                        clueColors: values,
                      }),
                    );
                  }}
                />
                <div className="tw:flex tw:flex-col tw:gap-1">
                  <span className="tw:text-xs tw:text-text-label">
                    Rank clue
                  </span>
                  <div
                    aria-label={`Rank clues that touch rank ${card.rank}`}
                    className="tw:flex tw:w-fit tw:max-w-full tw:overflow-hidden tw:rounded-md tw:border tw:border-solid tw:border-border"
                    data-expert-button-row
                    role="group"
                  >
                    {DEFAULT_CARD_RANKS.map((rank) => (
                      <button
                        aria-label={`Rank ${rank} clue touches rank ${card.rank}`}
                        aria-pressed={card.clueRanks.includes(rank)}
                        className={`tw:h-[28px] tw:w-[28px] tw:min-w-0 tw:flex-1 tw:cursor-pointer tw:border-0 tw:border-r tw:border-solid tw:border-border tw:px-0 tw:py-0 tw:font-semibold tw:last:border-r-0 ${card.clueRanks.includes(rank) ? "tw:bg-green tw:text-text-on-accent" : "tw:bg-surface tw:text-text tw:hover:bg-surface-sunken"}`}
                        key={rank}
                        onClick={() => {
                          const clueRanks = card.clueRanks.includes(rank)
                            ? card.clueRanks.filter((value) => value !== rank)
                            : [...card.clueRanks, rank].toSorted(
                                (a, b) => a - b,
                              );
                          choose(
                            setExpertCard(choice, index, card.rank, {
                              clueRanks,
                            }),
                          );
                        }}
                        type="button"
                      >
                        {rank}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
      {getIncompleteReason(choice) !== undefined && (
        <p className="tw:m-0 tw:text-red" role="alert">
          {getIncompleteReason(choice)}
        </p>
      )}
    </div>
  );
}

/** One pill style for suit appearances and the color clues that touch a card. */
function ColorPill({
  background,
  disabled = false,
  expanded,
  label,
  name,
  onClick,
  remove = false,
  tooltip,
}: {
  readonly background: string | undefined;
  readonly disabled?: boolean;
  readonly expanded?: boolean;
  readonly label: string;
  readonly name?: string;
  readonly onClick: () => void;
  readonly remove?: boolean;
  readonly tooltip?: string;
}): React.JSX.Element {
  return (
    <button
      aria-expanded={expanded}
      aria-label={name}
      className={PILL}
      disabled={disabled}
      onClick={onClick}
      ref={tooltipRef(tooltip)}
      type="button"
    >
      <span
        aria-hidden
        className="tw:size-[0.8em] tw:shrink-0 tw:rounded-full tw:border tw:border-solid tw:border-black/40"
        style={{ background }}
      />
      {label}
      {remove && <span aria-hidden>&times;</span>}
    </button>
  );
}

function SuitPicker({
  choice,
  except,
  onPick,
  onClose,
}: {
  readonly choice: Choice;
  readonly except: number | undefined;
  readonly onPick: (id: string) => void;
  readonly onClose: () => void;
}): React.JSX.Element {
  return (
    <div
      aria-label={
        except === undefined ? "Add a suit" : "Select suit appearance"
      }
      className="tw:flex tw:flex-col tw:gap-3 tw:rounded-md tw:border tw:border-solid tw:border-border tw:bg-surface tw:p-3"
      onKeyDown={(event) => {
        if (event.key !== "Escape") {
          return;
        }

        event.stopPropagation();
        onClose();
      }}
      role="dialog"
    >
      <div className="tw:flex tw:items-center tw:justify-between">
        <strong>Suits</strong>
        <button
          aria-label="Close suit picker"
          className={BUTTON}
          onClick={onClose}
          type="button"
        >
          &times;
        </button>
      </div>
      {(
        [
          ["Normal", "normal"],
          ["Special", "special"],
          ["Ambiguous", "ambiguous"],
          ["Dual-color", "dualColor"],
          ["Ambiguous dual-color", "ambiguousDualColor"],
          ["Matryoshka", "matryoshka"],
        ] as const
      ).map(([label, group]) => {
        const parts = getParts().suits.filter((part) => part.group === group);
        if (parts.length === 0) {
          return null;
        }
        return (
          <div
            className="tw:flex tw:flex-wrap tw:items-center tw:gap-2"
            key={group}
          >
            <span className="tw:w-full tw:text-sm tw:text-text-label">
              {label}
            </span>
            {parts.map(({ id, suit }) => (
              <ColorPill
                background={getCardBackgroundCss(suit)}
                disabled={isExpertAppearanceUsed(choice, id, except)}
                key={id}
                label={suit.displayName}
                onClick={() => {
                  onPick(id);
                }}
                tooltip={
                  isExpertAppearanceUsed(choice, id, except)
                    ? "This suit's appearance is already in the deck."
                    : undefined
                }
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function ColorClues({
  card,
  options,
  update,
}: {
  readonly card: ExpertCard;
  readonly options: readonly string[];
  readonly update: (values: readonly string[]) => void;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:gap-1"
      data-expert-button-row
    >
      <span className="tw:w-full tw:text-xs tw:text-text-label">
        Color clue
      </span>
      {card.clueColors.map((value) => (
        <ColorPill
          background={COLORS_MAP.get(value)?.fill}
          key={value}
          label={value}
          name={`Remove color clue ${value} from rank ${card.rank}`}
          onClick={() => {
            update(card.clueColors.filter((item) => item !== value));
          }}
          remove
        />
      ))}
      {card.clueColors.length === 0 && (
        <span className="tw:text-xs tw:text-text-label">None</span>
      )}
      <button
        aria-expanded={open}
        aria-label={`Add a color clue to rank ${card.rank}`}
        className={`${BUTTON} tw:rounded-full tw:text-xs`}
        onClick={() => {
          setOpen(!open);
        }}
        type="button"
      >
        +
      </button>
      {open && (
        <div
          aria-label={`Select color clues for rank ${card.rank}`}
          className="tw:flex tw:w-full tw:flex-wrap tw:gap-1 tw:rounded-md tw:bg-surface tw:p-1"
          onKeyDown={(event) => {
            if (event.key !== "Escape") {
              return;
            }

            setOpen(false);
            event.stopPropagation();
          }}
          role="dialog"
        >
          {options.map((value) => (
            <ColorPill
              background={COLORS_MAP.get(value)?.fill}
              disabled={card.clueColors.includes(value)}
              key={value}
              label={value}
              onClick={() => {
                update([...card.clueColors, value]);
              }}
            />
          ))}
          {options.length === 0 && (
            <span className="tw:text-xs">No color clues are available.</span>
          )}
          <button
            aria-label="Close clue picker"
            className={`${BUTTON} tw:text-xs`}
            onClick={() => {
              setOpen(false);
            }}
            type="button"
          >
            &times;
          </button>
        </div>
      )}
    </div>
  );
}
