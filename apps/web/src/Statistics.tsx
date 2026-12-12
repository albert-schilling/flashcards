import type { TCard } from "@flashcards/cards";
import { ArrowLeft } from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useId, useMemo, useRef, useState, type Key, type ReactNode, type RefObject } from "react";
import { rowHeightOf } from "./CardList";
import { PageHeading } from "./PageHeading";
import { useText } from "./language.context";
import { statistics, type TTagStatistics } from "./review.statistics";
import type { TReview } from "./storage";

function percentRight(reviews: number, right: number): number | undefined {
  return reviews === 0 ? undefined : Math.round((100 * right) / reviews);
}

function share(reviews: number, right: number): string {
  const percent = percentRight(reviews, right);
  return percent === undefined ? "–" : `${percent}%`;
}

function ShareCell(props: { reviews: number; right: number }) {
  const percent = percentRight(props.reviews, props.right);
  return (
    <td>
      <div className="share-cell">
        <span>{share(props.reviews, props.right)}</span>
        {/* The width is inline, because a component-local custom property fails the token check. */}
        <span className="mini-bar" aria-hidden="true">
          <span style={{ width: `${percent ?? 0}%` }} />
        </span>
      </div>
    </td>
  );
}

type TVisibleRows<TRow> = {
  boxRef: RefObject<HTMLDivElement | null>;
  visible: { row: TRow; index: number; key: Key }[];
  before: number;
  after: number;
};

/** The rows a table renders in its scroll box: those in view and three on each side, windowed with TanStack Virtual at the fixed --table-row-height and never measured. `before` and `after` are the pixel heights of the rows left out above and below. The sticky header row covers the top of the box, so the range computed from the box's full height holds every row in view. */
function useVisibleRows<TRow>(rows: TRow[], keyOf: (row: TRow) => string): TVisibleRows<TRow> {
  const boxRef = useRef<HTMLDivElement>(null);
  const [rowHeight] = useState(() => rowHeightOf("--table-row-height"));
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => boxRef.current,
    estimateSize: () => rowHeight,
    overscan: 3,
    getItemKey: (index) => keyOf(rows[index]),
  });
  const items = virtualizer.getVirtualItems();
  const first = items[0]?.index ?? 0;
  const next = (items.at(-1)?.index ?? -1) + 1;
  return {
    boxRef,
    visible: items.map((item) => ({ row: rows[item.index], index: item.index, key: item.key })),
    before: first * rowHeight,
    after: (rows.length - next) * rowHeight,
  };
}

/** Stands in for the rows not rendered, so the scroll height and columns stay right; hidden from assistive technology, and renders nothing at height 0. */
function SpacerRow(props: { height: number; columns: number }) {
  if (props.height === 0) return null;
  return (
    <tr className="spacer-row" aria-hidden="true" style={{ height: props.height }}>
      <td colSpan={props.columns} />
    </tr>
  );
}

/** The table scrolls sideways when the panel is narrower and down inside its box once its rows are taller; the header row stays at the top. `rowCount` counts every body row, rendered or not. */
function TablePanel(props: {
  title: string;
  rowCount: number;
  boxRef: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="panel table-panel">
      <h2 id={id}>{props.title}</h2>
      <div className="table-scroll" ref={props.boxRef}>
        <table aria-labelledby={id} aria-rowcount={props.rowCount + 1}>
          {props.children}
        </table>
      </div>
    </section>
  );
}

function TagTable({ name, rows }: { name: string; rows: TTagStatistics[] }) {
  const text = useText();
  const { boxRef, visible, before, after } = useVisibleRows(rows, (row) => row.tag);
  return (
    <TablePanel title={name} rowCount={rows.length} boxRef={boxRef}>
      <thead>
        <tr aria-rowindex={1}>
          <th>{text.tag}</th>
          <th>{text.cards}</th>
          <th>{text.reviews}</th>
          <th>{text.shareRight}</th>
        </tr>
      </thead>
      <tbody>
        <SpacerRow height={before} columns={4} />
        {visible.map(({ row, index, key }) => (
          <tr key={key} aria-rowindex={index + 2}>
            <th scope="row">{row.tag}</th>
            <td>{row.cards}</td>
            <td>{row.reviews}</td>
            <ShareCell reviews={row.reviews} right={row.right} />
          </tr>
        ))}
        <SpacerRow height={after} columns={4} />
      </tbody>
    </TablePanel>
  );
}

export function Statistics(props: { cards: TCard[]; reviews: TReview[]; onBack: () => void }) {
  const text = useText();
  const { overall, cards, domain, topic } = useMemo(
    () => statistics(props.cards, props.reviews),
    [props.cards, props.reviews],
  );
  const cardRows = useVisibleRows(cards, (row) => row.card.id);
  return (
    <>
      <button className="button ghost back-button" onClick={props.onBack}>
        <ArrowLeft size={18} aria-hidden="true" />
        {text.back}
      </button>
      <PageHeading
        eyebrow={text.learningHistory}
        title={text.statistics}
        intro={text.statisticsIntro}
      />
      <section className="stat-overview" aria-label={text.statisticsOverview}>
        <div>
          <strong>{overall.cards}</strong>
          <span>{text.cards}</span>
        </div>
        <div>
          <strong>{overall.reviews}</strong>
          <span>{text.reviews}</span>
        </div>
        <div>
          <strong>{share(overall.reviews, overall.right)}</strong>
          <span>{text.shareRight}</span>
        </div>
      </section>
      <div className="table-sections">
        <TablePanel title={text.cards} rowCount={cards.length} boxRef={cardRows.boxRef}>
          <thead>
            <tr aria-rowindex={1}>
              <th>{text.card}</th>
              <th>{text.reviews}</th>
              <th>{text.shareRight}</th>
              <th>{text.lastReviewed}</th>
            </tr>
          </thead>
          <tbody>
            <SpacerRow height={cardRows.before} columns={4} />
            {cardRows.visible.map(({ row, index, key }) => (
              <tr key={key} aria-rowindex={index + 2}>
                <th scope="row">{row.card.id}</th>
                <td>{row.reviews}</td>
                <ShareCell reviews={row.reviews} right={row.right} />
                <td>{row.lastReviewedAt ? text.date(new Date(row.lastReviewedAt)) : text.never}</td>
              </tr>
            ))}
            <SpacerRow height={cardRows.after} columns={4} />
          </tbody>
        </TablePanel>
        <TagTable name={text.domainTags} rows={domain} />
        <TagTable name={text.topicTags} rows={topic} />
      </div>
    </>
  );
}
