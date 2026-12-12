import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { Statistics } from "./Statistics";
import { qa, tagged } from "./test/cards.fixtures";
import { rows } from "./test/statistics.helpers";

/** The number zero-padded to four digits, so IDs and tags sort in number order. */
function padded(n: number): string {
  return String(n).padStart(4, "0");
}

/** card-0001 to card-1000, each with a Domain tag and a Topic tag of its own, so each table has 1,000 rows. */
const thousand = Array.from({ length: 1000 }, (_, i) =>
  tagged(qa(`card-${padded(i + 1)}`, 1), [`domain-${padded(i + 1)}`], [`topic-${padded(i + 1)}`]),
);

/** The names prefix-from to prefix-to, as in the first column of a table. */
function names(prefix: string, from: number, to: number): string[] {
  return Array.from({ length: to - from + 1 }, (_, i) => `${prefix}-${padded(from + i)}`);
}

/** The pixel height of one table row in the tests: --table-row-height, 3.5rem. */
const ROW_HEIGHT = 56;

const HEADERS = {
  Cards: ["Card", "Reviews", "Share right", "Last reviewed"],
  "Domain tags": ["Tag", "Cards", "Reviews", "Share right"],
  "Topic tags": ["Tag", "Cards", "Reviews", "Share right"],
};

function renderStatistics() {
  render(<Statistics cards={thousand} reviews={[]} onBack={() => {}} />);
}

/** The first cell of each body row the table with this name renders. */
function rendered(name: string): string[] {
  return rows(name)
    .slice(1)
    .map((cells) => cells[0]!);
}

/** The heights of the rows hidden from assistive technology that stand in for the rows left out, top first. */
function spacerHeights(name: string): string[] {
  const table = screen.getByRole("table", { name });
  return Array.from(table.querySelectorAll<HTMLElement>('tr[aria-hidden="true"]'), (row) => {
    // The height may sit on the row or on its one cell.
    return row.style.height || row.querySelector<HTMLElement>("td")!.style.height;
  });
}

/** Scrolls the scroll box of the table with this name to this many pixels from its top, as the browser does. */
function scrollTableTo(name: string, top: number) {
  const box = screen.getByRole("table", { name }).parentElement!;
  box.scrollTop = top;
  fireEvent.scroll(box);
}

it.each([
  { name: "Cards", prefix: "card" },
  { name: "Domain tags", prefix: "domain" },
  { name: "Topic tags", prefix: "topic" },
] as const)(
  "the $name table with 1,000 rows renders only the header and the rows in view and three more: $prefix-0001 to $prefix-0012",
  ({ name, prefix }) => {
    renderStatistics();

    expect(rows(name)[0]).toEqual(HEADERS[name]);
    expect(rendered(name)).toEqual(names(prefix, 1, 12));
    expect(rendered(name).length).toBeLessThan(1000);
    // No spacer above the first row; the one below holds the height of the 988 rows left out.
    expect(spacerHeights(name)).toEqual([`${988 * ROW_HEIGHT}px`]);
  },
);

it("the Cards table scrolled to row 500 renders the rows there, keeps its header and knows each row's place", () => {
  renderStatistics();

  scrollTableTo("Cards", 500 * ROW_HEIGHT);

  expect(rows("Cards")[0]).toEqual(HEADERS.Cards);
  expect(rendered("Cards")).toEqual(names("card", 498, 512));
  expect(rendered("Cards")).not.toContain("card-0001");
  // The rows above card-0498 and below card-0512, at the fixed row height.
  expect(spacerHeights("Cards")).toEqual([`${497 * ROW_HEIGHT}px`, `${488 * ROW_HEIGHT}px`]);
  const table = screen.getByRole("table", { name: "Cards" });
  expect(table.getAttribute("aria-rowcount")).toBe("1001");
  const header = within(table).getAllByRole("row")[0]!;
  expect(header.getAttribute("aria-rowindex")).toBe("1");
  const row = within(table).getByRole("rowheader", { name: "card-0501" }).closest("tr")!;
  expect(row.getAttribute("aria-rowindex")).toBe("502");
});

it("the Domain tags table scrolled to row 500 knows each row's place, and its spacers span every column", () => {
  renderStatistics();

  scrollTableTo("Domain tags", 500 * ROW_HEIGHT);

  const table = screen.getByRole("table", { name: "Domain tags" });
  expect(table.getAttribute("aria-rowcount")).toBe("1001");
  expect(within(table).getAllByRole("row")[0]!.getAttribute("aria-rowindex")).toBe("1");
  const row = within(table).getByRole("rowheader", { name: "domain-0501" }).closest("tr")!;
  expect(row.getAttribute("aria-rowindex")).toBe("502");
  const spacerCells = table.querySelectorAll<HTMLTableCellElement>('tr[aria-hidden="true"] td');
  expect(Array.from(spacerCells, (cell) => cell.colSpan)).toEqual([4, 4]);
});

it("the tables show the new figures when the Review log changes", () => {
  const { rerender } = render(<Statistics cards={thousand} reviews={[]} onBack={() => {}} />);
  const review = {
    cardId: "card-0001",
    cardVersion: 1,
    durationMs: 3000,
    answeredAt: "2026-11-13T10:00:00.000Z",
    right: true,
  };

  rerender(<Statistics cards={thousand} reviews={[review]} onBack={() => {}} />);

  expect(rows("Cards")[1]).toEqual(["card-0001", "1", "100%", "11/13/2026"]);
  expect(rows("Topic tags")[1]).toEqual(["topic-0001", "1", "1", "100%"]);
});

it("the Topic tags table scrolled to the end renders the last rows, up to topic-1000, and not the first", () => {
  renderStatistics();

  scrollTableTo("Topic tags", 1000 * ROW_HEIGHT - 468);

  expect(rows("Topic tags")[0]).toEqual(HEADERS["Topic tags"]);
  expect(rendered("Topic tags")).toEqual(names("topic", 989, 1000));
  expect(rendered("Topic tags")).not.toContain("topic-0001");
  // Only a spacer above: no row is left out below the last.
  expect(spacerHeights("Topic tags")).toEqual([`${988 * ROW_HEIGHT}px`]);
});

it("each table scrolls on its own: scrolling the Cards table leaves the tag tables at their top", () => {
  renderStatistics();

  scrollTableTo("Cards", 500 * ROW_HEIGHT);

  expect(rendered("Domain tags")).toEqual(names("domain", 1, 12));
  expect(rendered("Topic tags")).toEqual(names("topic", 1, 12));
});
