import { Pip } from "@hanabi-live/client-core/cardArt/Pip.tsx";
import { getCardBackgroundCss } from "@hanabi-live/client-core/cardArt/suitGradient.ts";
import { tooltipRef } from "@hanabi-live/client-core/tooltipRef.ts";
import type { ExpertCard } from "@hanabi-live/game";
import { MAX_DECK_SIZE, MAX_SUITS } from "@hanabi-live/game";
import { useId, useState } from "react";
import { SuitDot } from "./SuitDot.tsx";
import type { Choice } from "./variantBuilder.ts";
import {
  addExpertSuit,
  getDeckVariant,
  getIncompleteReason,
  getParts,
  isExpertAppearanceUsed,
  moveExpertRank,
  moveExpertSuit,
  removeExpertSuit,
  setExpertAppearance,
  setExpertCard,
} from "./variantBuilder.ts";

const BUTTON =
  "tw:cursor-pointer tw:rounded-md tw:border tw:border-solid tw:border-border tw:bg-surface tw:px-2 tw:py-1 tw:text-text tw:enabled:hover:border-green tw:disabled:cursor-not-allowed tw:disabled:opacity-40";

/** A selected suit's full card rules, with appearance kept separate from gameplay. */
export function ExpertBuilder({
  choice,
  choose,
}: {
  readonly choice: Choice;
  readonly choose: (choice: Choice) => void;
}): React.JSX.Element | null {
  const checkboxId = useId();
  const [selected, setSelected] = useState(0);
  const [picker, setPicker] = useState<"add" | "appearance">();
  const { expert } = choice;
  if (expert === undefined) {
    return null;
  }
  const index = Math.min(selected, choice.suits.length - 1);
  const variant = getDeckVariant(choice, "Expert preview");
  const suit = variant.suits[index];
  const rules = expert.suits[index];
  if (suit === undefined || rules === undefined) {
    return null;
  }
  const total = expert.suits
    .flatMap((item) => item.cards)
    .reduce((sum, card) => sum + card.copies, 0);
  return (
    <div
      className="tw:flex tw:min-w-0 tw:flex-col tw:gap-3"
      data-expert-builder
    >
      <div
        aria-label="Expert suits"
        className="tw:flex tw:flex-wrap tw:items-start tw:gap-2"
      >
        {variant.suits.map((item, i) => (
          <button
            aria-label={`Edit ${item.displayName}`}
            aria-pressed={i === index}
            className={`${BUTTON} tw:flex tw:w-[56px] tw:flex-col tw:items-center tw:gap-1 ${i === index ? "tw:outline-2 tw:outline-green tw:outline-solid" : ""}`}
            key={choice.suits[i]?.id}
            onClick={() => {
              setSelected(i);
              setPicker(undefined);
            }}
            type="button"
          >
            <span
              className="tw:flex tw:h-[64px] tw:w-[40px] tw:items-center tw:justify-center tw:rounded-md"
              style={{ background: getCardBackgroundCss(item) }}
            >
              <Pip
                fill="white"
                shadow
                size={30}
                suit={item}
                variant={variant}
              />
            </span>
            <span className="tw:w-full tw:wrap-break-word tw:text-xs">
              {item.displayName}
            </span>
          </button>
        ))}
        <button
          aria-expanded={picker === "add"}
          aria-label="Add a suit"
          className={`${BUTTON} tw:flex tw:h-[88px] tw:w-[56px] tw:items-center tw:justify-center tw:border-dashed tw:text-3xl`}
          disabled={choice.suits.length >= MAX_SUITS}
          onClick={() => {
            setPicker(picker === "add" ? undefined : "add");
          }}
          type="button"
        >
          +
        </button>
      </div>
      <section
        aria-label={`Expert rules for ${suit.displayName}`}
        className="tw:scroll-mt-20 tw:flex tw:min-w-0 tw:flex-col tw:gap-3 tw:rounded-lg tw:border tw:border-solid tw:border-border tw:bg-surface-sunken tw:p-3"
        data-expert-rules
      >
        <strong>{suit.displayName}</strong>
        <div className="tw:flex tw:flex-wrap tw:gap-2">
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
                choose(moveExpertSuit(choice, index, direction));
                setSelected(index + direction);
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
              setSelected(Math.max(0, index - 1));
            }}
            type="button"
          >
            Remove
          </button>
          <button
            aria-expanded={picker === "appearance"}
            className={BUTTON}
            onClick={() => {
              setPicker(picker === "appearance" ? undefined : "appearance");
            }}
            ref={tooltipRef(
              "Changes only the suit's name and appearance. Card counts, play order, inversion, and clue matches stay the same.",
            )}
            type="button"
          >
            Appearance: {suit.displayName}
          </button>
        </div>
        {picker !== undefined && (
          <SuitPicker
            choice={choice}
            except={picker === "appearance" ? index : undefined}
            onClose={() => {
              setPicker(undefined);
            }}
            onPick={(id) => {
              if (picker === "add") {
                choose(addExpertSuit(choice, id));
                setSelected(choice.suits.length);
              } else {
                choose(setExpertAppearance(choice, index, id));
              }
              setPicker(undefined);
            }}
          />
        )}
        <p className="tw:m-0 tw:text-sm tw:text-text-label">
          Cards play in this order. Cards with zero copies are skipped.
        </p>
        <div className="tw:grid tw:min-w-0 tw:grid-cols-2 tw:gap-3 tw:sm:grid-cols-3 tw:lg:grid-cols-5">
          {rules.cards.map((card, position) => (
            <div
              className="tw:flex tw:min-w-0 tw:flex-col tw:gap-2 tw:rounded-md tw:border tw:border-solid tw:border-border tw:p-2"
              key={card.rank}
            >
              <div className="tw:flex tw:items-center tw:justify-center tw:gap-2">
                <button
                  aria-label={`Move rank ${card.rank} earlier`}
                  className={BUTTON}
                  disabled={position === 0}
                  onClick={() => {
                    choose(moveExpertRank(choice, index, position, -1));
                  }}
                  type="button"
                >
                  &larr;
                </button>
                <button
                  aria-label={`Move rank ${card.rank} later`}
                  className={BUTTON}
                  disabled={position === rules.cards.length - 1}
                  onClick={() => {
                    choose(moveExpertRank(choice, index, position, 1));
                  }}
                  type="button"
                >
                  &rarr;
                </button>
              </div>
              <div
                aria-label={`Rank ${card.rank}`}
                className="tw:relative tw:mx-auto tw:flex tw:h-[88px] tw:w-[64px] tw:items-center tw:justify-center tw:rounded-lg tw:text-[24px] tw:font-bold tw:text-white tw:shadow-md"
                style={{ background: getCardBackgroundCss(suit) }}
              >
                <span className="tw:absolute tw:top-1 tw:left-2">
                  {card.rank}
                </span>
                <Pip
                  fill="white"
                  shadow
                  size={38}
                  suit={suit}
                  variant={variant}
                />
              </div>
              <div
                aria-label={`Copies of rank ${card.rank}`}
                className="tw:flex tw:items-center tw:justify-center tw:gap-2"
              >
                <button
                  aria-label={`Remove a copy of rank ${card.rank}`}
                  className={BUTTON}
                  disabled={card.copies === 0}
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
              <div className="tw:text-xs">
                <input
                  checked={card.inverted}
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
                <label htmlFor={`${checkboxId}-${card.rank}`}>Inverted</label>
              </div>
              <CluePills
                card={card}
                kind="color"
                options={expert.clueColors}
                update={(values) => {
                  choose(
                    setExpertCard(choice, index, card.rank, {
                      clueColors: values,
                    }),
                  );
                }}
              />
              <CluePills
                card={card}
                kind="number"
                options={expert.clueRanks.map(String)}
                update={(values) => {
                  choose(
                    setExpertCard(choice, index, card.rank, {
                      clueRanks: expert.clueRanks.filter((rank) =>
                        values.includes(String(rank)),
                      ),
                    }),
                  );
                }}
              />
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
              <button
                className={`${BUTTON} tw:inline-flex tw:items-center tw:gap-1 tw:rounded-full tw:text-sm`}
                disabled={isExpertAppearanceUsed(choice, id, except)}
                key={id}
                onClick={() => {
                  onPick(id);
                }}
                ref={tooltipRef(
                  isExpertAppearanceUsed(choice, id, except)
                    ? "This suit's appearance is already in the deck."
                    : undefined,
                )}
                type="button"
              >
                <SuitDot size="tw:size-[0.8em]" suit={suit} />
                {suit.displayName}
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function CluePills({
  card,
  kind,
  options,
  update,
}: {
  readonly card: ExpertCard;
  readonly kind: "color" | "number";
  readonly options: readonly string[];
  readonly update: (values: readonly string[]) => void;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const values =
    kind === "color" ? card.clueColors : card.clueRanks.map(String);
  return (
    <div className="tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:gap-1">
      <span className="tw:w-full tw:text-xs tw:text-text-label">
        {kind === "color" ? "Color clues" : "Number clues"}
      </span>
      {values.map((value) => (
        <span
          className="tw:inline-flex tw:max-w-full tw:items-center tw:gap-1 tw:rounded-full tw:border tw:border-solid tw:border-border tw:bg-surface tw:px-2 tw:text-xs"
          key={value}
        >
          <span className="tw:wrap-break-word">{value}</span>
          <button
            aria-label={`Remove ${kind} clue ${value} from rank ${card.rank}`}
            className="tw:cursor-pointer tw:border-0 tw:bg-transparent tw:p-1 tw:text-text"
            onClick={() => {
              update(values.filter((item) => item !== value));
            }}
            type="button"
          >
            &times;
          </button>
        </span>
      ))}
      {values.length === 0 && (
        <span className="tw:text-xs tw:text-text-label">None</span>
      )}
      <button
        aria-expanded={open}
        aria-label={`Add a ${kind} clue to rank ${card.rank}`}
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
          aria-label={`Select ${kind} clues for rank ${card.rank}`}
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
            <button
              aria-pressed={values.includes(value)}
              className={`${BUTTON} tw:text-xs`}
              disabled={values.includes(value)}
              key={value}
              onClick={() => {
                update([...values, value]);
              }}
              type="button"
            >
              {value}
            </button>
          ))}
          {options.length === 0 && (
            <span className="tw:text-xs">
              No clues of this type are available.
            </span>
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
