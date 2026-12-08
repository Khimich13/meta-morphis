// Which of a format's most played cards to learn: the format, how many,
// and of which colors and types, with how many cards that makes. On the
// Formats screen. Taken by a button, not as each is tapped, so the
// lesson's list changes once, when the player is done. The choices are
// held by App, so they are still there when the player comes back from
// seeing the cards they take.

import { useEffect, useMemo, useState } from 'react';

import { type Card, formatLabel, loadCards } from '../lib/cards';
import { META_SIZES, type MetaChoice, metaCards, metaListName } from '../lib/metaLists';
import { OPTION_COUNT } from '../lib/questionKinds';
import './MetaFields.css';
import { ColorToggles, OneOf, TypeToggles } from './Toggles';

/** The cards a choice takes, as the card list shows them before they are learned */
export interface MetaPreview {
  /** "Pauper's 50 most played blue creatures" */
  title: string;
  /** The day of the newest decks the format was counted from, if the file says */
  decksTo: string | null;
  cards: Card[];
}

interface MetaFieldsProps {
  /** The formats that have card data */
  formats: string[];
  /** The choices now: at first the list learned last, with no format on the very first visit */
  format: string | null;
  choice: MetaChoice;
  onChange: (format: string | null, choice: MetaChoice) => void;
  onLearn: (format: string, choice: MetaChoice) => void;
  /** Shows the cards the choice takes, without learning them */
  onSee: (preview: MetaPreview) => void;
}

export default function MetaFields({
  formats,
  format: heldFormat,
  choice,
  onChange,
  onLearn,
  onSee,
}: MetaFieldsProps) {
  // A format saved on the device that the app no longer offers shows unchosen
  const format = heldFormat !== null && formats.includes(heldFormat) ? heldFormat : null;
  const setFormat = (chosen: string) => onChange(chosen, choice);
  const setChoice = (changed: MetaChoice) => onChange(format, changed);
  const loaded = useFormatCards(format);
  const taken = useMemo(
    () => (loaded.cards === null ? null : metaCards(loaded.cards, choice)),
    [loaded.cards, choice],
  );
  const count = taken?.length ?? null;
  // A question needs as many cards as it has answers to choose from
  const enough = count !== null && count >= OPTION_COUNT;

  return (
    <div className="meta-fields">
      <OneOf
        legend="Format"
        className="format-toggles"
        values={formats}
        chosen={format}
        onChoose={setFormat}
        show={formatLabel}
      />
      <OneOf
        legend="How many"
        className="size-toggles"
        values={META_SIZES}
        chosen={choice.size}
        onChoose={(size) => setChoice({ ...choice, size })}
        show={(size) => size}
      />
      <ColorToggles
        chosen={choice.colors}
        onChange={(colors) => setChoice({ ...choice, colors })}
      />
      <TypeToggles choice={choice} onChange={(types) => setChoice({ ...choice, ...types })} />

      <p role="status">
        <Found format={format} choice={choice} failed={loaded.failed} count={count} />
      </p>
      {/* Side by side, so the tab still fits a phone's screen without
          scrolling. Seeing them needs only one card; learning them, enough
          for a question. */}
      <div className="meta-actions">
        <button
          className="primary"
          disabled={format === null || !enough}
          onClick={() => {
            if (format !== null) onLearn(format, choice);
          }}
        >
          {enough ? `Learn these ${count} cards` : 'Learn these cards'}
        </button>
        <button
          disabled={format === null || taken === null || taken.length === 0}
          onClick={() => {
            if (format !== null && taken !== null) {
              onSee({ title: metaListName(format, choice), decksTo: loaded.decksTo, cards: taken });
            }
          }}
        >
          See them
        </button>
      </div>
    </div>
  );
}

/**
 * A format's cards, loaded when it is chosen, to count those the choice
 * takes: null while none is chosen, or while they load. With the day of
 * its newest decks, for the card list.
 */
function useFormatCards(format: string | null): {
  cards: Card[] | null;
  decksTo: string | null;
  failed: boolean;
} {
  // Kept with the format they are of: in the render after another is
  // chosen, before its load starts, the last one's would count for it
  const [loaded, setLoaded] = useState<{
    format: string;
    cards: Card[] | null;
    decksTo: string | null;
    failed: boolean;
  } | null>(null);
  useEffect(() => {
    if (format === null) return;
    // Not after another format is chosen, or the screen has closed
    let stale = false;
    loadCards(format)
      .then((file) => {
        if (!stale) setLoaded({ format, cards: file.cards, decksTo: file.decks_to, failed: false });
      })
      .catch(() => {
        if (!stale) setLoaded({ format, cards: null, decksTo: null, failed: true });
      });
    return () => {
      stale = true;
    };
  }, [format]);
  const current = loaded !== null && loaded.format === format ? loaded : null;
  return {
    cards: current?.cards ?? null,
    decksTo: current?.decksTo ?? null,
    failed: current?.failed ?? false,
  };
}

/**
 * What the choice takes: "Pauper's 50 most played blue creatures", or
 * why it can't be learned
 */
function Found({
  format,
  choice,
  failed,
  count,
}: {
  format: string | null;
  choice: MetaChoice;
  failed: boolean;
  /** How many cards the choice takes; null while they load */
  count: number | null;
}) {
  if (format === null) return <>Choose a format.</>;
  if (failed) {
    // The browser's own idea of the connection: false means surely offline
    return navigator.onLine ? (
      <>Couldn't load {formatLabel(format)}. Try again later.</>
    ) : (
      <>{formatLabel(format)} isn't on this device yet. Connect to the internet to download it.</>
    );
  }
  if (count === null) return <>Counting cards…</>;
  const cards = `${count} ${count === 1 ? 'card' : 'cards'}`;
  if (count < OPTION_COUNT) return <>{`${cards}: a lesson needs at least ${OPTION_COUNT}`}</>;
  const name = metaListName(format, choice);
  // The format's file has every card it plays: no more are to be had
  return <>{count < choice.size ? `${name}: only ${count} are played` : name}</>;
}
