import type { TCard } from "@flashcards/cards";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { App } from "./App";
import { download, uploaded } from "./test/app.helpers";
import { cloze, explained, german, numeric, trueFalse } from "./test/cards.fixtures";
import { described } from "./test/cards.page.helpers";
import {
  expectSaved,
  fieldValue,
  fill,
  openEdit,
  openEditor,
  pickCardType,
} from "./test/editor.helpers";

/** Card types whose explanation is optional, each with a Card that has none. */
const types = [
  { type: "true_false", card: trueFalse("tf", 1) },
  { type: "numeric", card: numeric("n", 1, "m") },
  { type: "cloze", card: cloze("c", 1) },
] as const;

/** The Card with an English and a German explanation. */
function withExplanations(card: (typeof types)[number]["card"]): TCard {
  return german(explained(card, "The English reason."), { explanation: "Der deutsche Grund." });
}

async function saveChanges(dialog: ReturnType<typeof openEdit>) {
  fireEvent.click(dialog.getByRole("button", { name: "Save changes" }));
  await expectSaved();
  return within(await screen.findByRole("dialog", { name: "Card preview" }));
}

/** Closes the preview and returns the Cards in Download Cards. */
async function downloadedCards(): Promise<TCard[]> {
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  return JSON.parse(await (await download("Download Cards")).text()).cards;
}

it.each([
  ...types.map(({ type }) => ({ type, hint: ["Optional."] })),
  { type: "multiple_choice", hint: [] },
])("the editor's Explanation of a $type Card has the hint $hint", ({ type, hint }) => {
  render(<App />);
  const dialog = openEditor();

  pickCardType(dialog, type);

  expect(described(dialog.getByLabelText("Explanation"))).toEqual(hint);
  expect(described(dialog.getByLabelText("Explanation (German)"))).toEqual([
    "Optional. Without it, the English text shows.",
  ]);
});

it.each(types)(
  "Edit on a $type Card shows its explanations; Save changes with nothing changed keeps them and the version",
  async ({ card }) => {
    render(<App />);
    const original = withExplanations(card);
    await uploaded(original);
    const dialog = openEdit(card.id);

    expect(fieldValue(dialog, "Explanation")).toBe("The English reason.");
    expect(fieldValue(dialog, "Explanation (German)")).toBe("Der deutsche Grund.");
    const preview = await saveChanges(dialog);

    expect(preview.getByText(`${card.id} · version 1`)).toBeTruthy();
    expect(await downloadedCards()).toEqual([original]);
  },
);

it.each(types)(
  "Edit on a $type Card that changes only its Explanation raises the version, and the preview and Download Cards show the new one",
  async ({ card }) => {
    render(<App />);
    const original = withExplanations(card);
    await uploaded(original);
    const dialog = openEdit(card.id);

    fill(dialog, "Explanation", "A better reason.");
    const preview = await saveChanges(dialog);

    expect(preview.getByText(`${card.id} · version 2`)).toBeTruthy();
    expect(preview.getByText("A better reason.")).toBeTruthy();
    expect(await downloadedCards()).toEqual([
      { ...original, version: 2, en: { ...original.en, explanation: "A better reason." } },
    ]);
  },
);

it.each(types)(
  "Edit on a $type Card that blanks the Explanation and empties the German one saves it without either",
  async ({ card }) => {
    render(<App />);
    await uploaded(withExplanations(card));
    const dialog = openEdit(card.id);

    fill(dialog, "Explanation", "  ");
    fill(dialog, "Explanation (German)", "");
    const preview = await saveChanges(dialog);

    expect(preview.getByText(`${card.id} · version 2`)).toBeTruthy();
    expect(preview.queryByText("The English reason.")).toBeNull();
    expect(await downloadedCards()).toEqual([{ ...card, version: 2 }]);
  },
);
