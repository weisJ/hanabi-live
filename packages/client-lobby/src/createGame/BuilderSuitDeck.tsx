import {
  CARD_CORNER_PER_WIDTH,
  CARD_HEIGHT_PER_WIDTH,
} from "@hanabi-live/client-core/cardArt/constants.ts";
import { Pip } from "@hanabi-live/client-core/cardArt/Pip.tsx";
import { getCardBackgroundCss } from "@hanabi-live/client-core/cardArt/suitGradient.ts";
import { pauseHoverTooltips } from "@hanabi-live/client-core/Tooltip.ts";
import { tooltipRefHtml } from "@hanabi-live/client-core/tooltipRef.ts";
import { escapeHtml } from "@hanabi-live/client-core/utils.ts";
import type { SuitIndex, Variant } from "@hanabi-live/game";
import { VALID_SUIT_INDEXES } from "@hanabi-live/game";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** The smallest card width that still leaves a useful drag target on phones, in CSS pixels. */
const MIN_DECK_CARD_WIDTH = 36;
export const DECK_GAP = 4;
const DECK_DRAG_DISTANCE = 6;

export interface BuilderDragPreview {
  readonly source: number;
  readonly target: number;
  readonly slots: readonly DOMRect[];
}

export function useDeckLayout(): {
  readonly cardWidth: number;
  readonly figureRef: React.RefObject<HTMLElement | null>;
} {
  const slots = VALID_SUIT_INDEXES.length;
  const figureRef = useRef<HTMLElement>(null);
  const [cardWidth, setCardWidth] = useState(MIN_DECK_CARD_WIDTH);
  useLayoutEffect(() => {
    const figure = figureRef.current!;
    function fit() {
      const room =
        Math.floor(figure.getBoundingClientRect().width)
        - DECK_GAP * (slots - 1);
      setCardWidth(Math.max(MIN_DECK_CARD_WIDTH, Math.floor(room / slots)));
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(figure);
    return () => {
      observer.disconnect();
    };
  }, [slots]);
  return {
    cardWidth,
    figureRef,
  };
}

/** The same suit face in the normal and expert editors. */
export function SuitFace({
  cardWidth,
  suitIndex,
  variant,
}: {
  readonly cardWidth: number;
  readonly suitIndex: SuitIndex;
  readonly variant: Variant;
}): React.JSX.Element | null {
  const suit = variant.suits[suitIndex];
  if (suit === undefined) {
    return null;
  }
  return (
    <div
      className="tw:flex tw:items-center tw:justify-center tw:shadow-[0_1px_3px_rgb(0_0_0/0.35)] tw:ring-1 tw:ring-black/30"
      style={{
        width: cardWidth,
        height: cardWidth * CARD_HEIGHT_PER_WIDTH,
        borderRadius: cardWidth * CARD_CORNER_PER_WIDTH,
        background: getCardBackgroundCss(suit),
      }}
    >
      <Pip
        fill="white"
        shadow
        size={cardWidth * 1.2}
        suit={suit}
        variant={variant}
      />
    </div>
  );
}

export function getBuilderPreviewOffset(
  preview: BuilderDragPreview | undefined,
  index: number,
): { readonly x: number; readonly y: number } | undefined {
  if (preview === undefined) {
    return undefined;
  }
  let destinationIndex = index;
  if (index !== preview.source) {
    if (index > preview.source && index <= preview.target) {
      destinationIndex--;
    } else if (index < preview.source && index >= preview.target) {
      destinationIndex++;
    }
  }
  const slot = preview.slots[index];
  const destination = preview.slots[destinationIndex];
  return slot === undefined || destination === undefined
    ? undefined
    : {
        x: destination.x - slot.x,
        y: destination.y - slot.y,
      };
}

/** A fixed slot and a pointer-driven card. Both editors use the same drag targets and preview. */
export function BuilderDragCard({
  index,
  name,
  cardWidth,
  onActivate,
  onDrop,
  onPreview,
  previewOffset,
  dropTarget,
  selected,
  hasPopup,
  children,
  buttonRef,
  onDragStart,
  descriptionHtml,
}: {
  readonly index: number;
  readonly name: string;
  readonly cardWidth: number;
  readonly onActivate?: () => void;
  readonly onDrop: (destination: number) => void;
  readonly onPreview: (preview: BuilderDragPreview | undefined) => void;
  readonly previewOffset?:
    { readonly x: number; readonly y: number } | undefined;
  readonly dropTarget: boolean;
  readonly selected?: boolean;
  readonly hasPopup?: boolean;
  readonly children: React.ReactNode;
  readonly buttonRef?: React.RefObject<HTMLButtonElement | null>;
  readonly onDragStart?: () => void;
  readonly descriptionHtml?: string;
}): React.JSX.Element {
  const pointer = useRef<
    | {
        id: number;
        x: number;
        y: number;
        dragging: boolean;
        target: number | undefined;
      }
    | undefined
  >(undefined);
  const suppressClick = useRef(false);
  const resumeHover = useRef<(() => void) | undefined>(undefined);
  const [offset, setOffset] = useState<{ x: number; y: number }>();
  useEffect(
    () => () => {
      resumeHover.current?.();
    },
    [],
  );
  function endDrag() {
    pointer.current = undefined;
    setOffset(undefined);
    onPreview(undefined);
    resumeHover.current?.();
    resumeHover.current = undefined;
  }
  return (
    <span
      className="tw:relative tw:inline-flex"
      data-builder-drag-slot
      ref={tooltipRefHtml(descriptionHtml, { tapOpens: false })}
    >
      {dropTarget && (
        <span
          aria-hidden
          className="tw:pointer-events-none tw:absolute tw:inset-0 tw:border-2 tw:border-dashed tw:border-green tw:bg-green/10"
          data-deck-placeholder
          style={{ borderRadius: cardWidth * CARD_CORNER_PER_WIDTH }}
        />
      )}
      <button
        aria-haspopup={hasPopup === true ? "dialog" : undefined}
        aria-label={name}
        aria-pressed={selected}
        className={`tw:relative tw:touch-none tw:select-none tw:border-none tw:bg-transparent tw:p-0 tw:leading-none ${offset === undefined ? "tw:cursor-grab tw:hover:-translate-y-[2px]" : "tw:z-10 tw:cursor-grabbing tw:opacity-80"}`}
        data-deck-index={index}
        onClick={(event) => {
          if (suppressClick.current && event.detail !== 0) {
            suppressClick.current = false;
            return;
          }
          onActivate?.();
        }}
        onLostPointerCapture={endDrag}
        onPointerCancel={endDrag}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) {
            return;
          }
          suppressClick.current = false;
          pointer.current = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            dragging: false,
            target: undefined,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const press = pointer.current;
          if (press === undefined || press.id !== event.pointerId) {
            return;
          }
          const x = event.clientX - press.x;
          const y = event.clientY - press.y;
          if (!press.dragging && Math.hypot(x, y) < DECK_DRAG_DISTANCE) {
            return;
          }
          if (!press.dragging) {
            press.dragging = true;
            suppressClick.current = true;
            onDragStart?.();
            resumeHover.current = pauseHoverTooltips();
          }
          setOffset({
            x,
            y,
          });
          const slots = event.currentTarget
            .closest("[data-builder-drag-list]")!
            .querySelectorAll<HTMLElement>("[data-builder-drag-slot]");
          const boxes = [...slots].map((slot) => slot.getBoundingClientRect());
          press.target = boxes.findIndex(
            (box) =>
              event.clientX >= box.left - DECK_GAP / 2
              && event.clientX <= box.right + DECK_GAP / 2
              && event.clientY >= box.top
              && event.clientY <= box.bottom,
          );
          if (press.target === -1) {
            press.target = undefined;
          }
          onPreview({
            source: index,
            target: press.target ?? index,
            slots: boxes,
          });
        }}
        onPointerUp={(event) => {
          const press = pointer.current;
          if (press === undefined || press.id !== event.pointerId) {
            return;
          }
          endDrag();
          if (press.dragging && press.target !== undefined) {
            onDrop(press.target);
          }
        }}
        ref={buttonRef}
        style={{
          borderRadius: cardWidth * CARD_CORNER_PER_WIDTH,
          transform: `translate(${(offset ?? previewOffset)?.x ?? 0}px, ${(offset ?? previewOffset)?.y ?? 0}px)`,
        }}
        type="button"
      >
        {children}
        {selected === true && (
          <span
            aria-hidden
            className="tw:pointer-events-none tw:absolute tw:inset-0 tw:rounded-[inherit] tw:ring-2 tw:ring-green tw:ring-inset"
            data-builder-selected
          />
        )}
      </button>
    </span>
  );
}

/** Expert suit selection uses the normal editor's suit cards and drag behavior. */
export function ExpertSuitDeck({
  variant,
  ids,
  selectedId,
  onSelect,
  onDrop,
  children,
  onCardWidthChange,
}: {
  readonly variant: Variant;
  readonly ids: readonly string[];
  readonly selectedId: string | undefined;
  readonly onSelect: (id: string) => void;
  readonly onDrop: (id: string, destination: number) => void;
  readonly children?: React.ReactNode;
  readonly onCardWidthChange?: (width: number) => void;
}): React.JSX.Element {
  const { cardWidth, figureRef } = useDeckLayout();
  useLayoutEffect(() => {
    onCardWidthChange?.(cardWidth);
  }, [cardWidth, onCardWidthChange]);
  const [preview, setPreview] = useState<BuilderDragPreview>();
  return (
    <figure
      aria-label="Expert suits"
      className="tw:m-0 tw:w-full"
      ref={figureRef}
      style={
        {
          "--builder-deck-card-width": `${cardWidth}px`,
          "--builder-deck-card-height": `${cardWidth * CARD_HEIGHT_PER_WIDTH}px`,
        } as React.CSSProperties
      }
    >
      <div
        className="tw:flex tw:flex-wrap tw:items-start"
        data-builder-drag-list
        style={{ gap: DECK_GAP }}
      >
        {VALID_SUIT_INDEXES.slice(0, variant.suits.length).map((suitIndex) => {
          const id = ids[suitIndex];
          const suit = variant.suits[suitIndex];
          if (id === undefined || suit === undefined) {
            return null;
          }
          return (
            <BuilderDragCard
              cardWidth={cardWidth}
              descriptionHtml={`<strong>${escapeHtml(suit.displayName)}</strong>`}
              dropTarget={preview?.target === suitIndex}
              index={suitIndex}
              key={id}
              name={`Edit ${suit.displayName}`}
              onActivate={() => {
                onSelect(id);
              }}
              onDrop={(destination) => {
                onDrop(id, destination);
              }}
              onPreview={setPreview}
              previewOffset={getBuilderPreviewOffset(preview, suitIndex)}
              selected={id === selectedId}
            >
              <SuitFace
                cardWidth={cardWidth}
                suitIndex={suitIndex}
                variant={variant}
              />
            </BuilderDragCard>
          );
        })}
        {children}
      </div>
    </figure>
  );
}
