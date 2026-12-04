import { ArrowRight, ChartColumn, Plus, RotateCcw, Upload } from "lucide-react";
import type { TCard } from "@flashcards/cards";
import { EmptyState } from "./EmptyState";
import { useText } from "./language.context";
import { PageHeading } from "./PageHeading";
import { TagFilter } from "./TagFilter";
import type { TTagFilter } from "./tag.filter.helper";

/** Upload Deck and the link call onCards, which opens the Cards page and its Files panel; Create Card calls onCreate, which opens it with the Card editor. */
export function Home(props: {
  cardCount: number;
  size: number;
  onSize: (size: number) => void;
  cards: TCard[];
  tagFilter: TTagFilter;
  onTagFilter: (filter: TTagFilter) => void;
  canStart: boolean;
  onStart: () => void;
  onStatistics: () => void;
  onCards: () => void;
  onCreate: () => void;
}) {
  const text = useText();

  return (
    <>
      <PageHeading eyebrow={text.welcomeBack} title="Flashcards" intro={text.homeIntro} />
      {props.cardCount === 0 ? (
        <section className="panel home-empty">
          <EmptyState />
          <div className="empty-actions">
            <button className="button primary" onClick={props.onCards}>
              <Upload size={18} aria-hidden="true" />
              {text.uploadDeck}
            </button>
            <button className="button secondary" onClick={props.onCreate}>
              <Plus size={18} aria-hidden="true" />
              {text.createCard}
            </button>
          </div>
        </section>
      ) : (
        <div className="home-focus">
          <section className="panel">
            <div className="section-heading">
              <span className="section-icon">
                <RotateCcw size={20} aria-hidden="true" />
              </span>
              <div>
                <p className="eyebrow">{text.studyToday}</p>
                <h2>{text.startASession}</h2>
              </div>
            </div>
            <div className="form-grid">
              <TagFilter
                cards={props.cards}
                filter={props.tagFilter}
                onFilter={props.onTagFilter}
              />
              <label className="field">
                {text.cards}
                <input
                  className="control"
                  type="number"
                  value={props.size}
                  onChange={(event) => props.onSize(event.target.valueAsNumber)}
                />
              </label>
            </div>
            <button
              className="button primary large full"
              disabled={!props.canStart}
              onClick={props.onStart}
            >
              {text.startSession}
              <ArrowRight size={19} aria-hidden="true" />
            </button>
            <button className="button secondary full" onClick={props.onStatistics}>
              <ChartColumn size={18} aria-hidden="true" />
              {text.statistics}
            </button>
          </section>
          <button className="home-library-link" onClick={props.onCards}>
            <span>
              <strong>{text.cardCount(props.cardCount)}</strong>
              <small>{text.manageLibrary}</small>
            </span>
            <ArrowRight size={20} aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
