import { ZCard } from "@flashcards/cards";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { App } from "./App";
import { cardFromForm, formFromCard, type TEditableCard } from "./card.editor.helper";
import { uploaded } from "./test/app.helpers";
import { cloze, multipleChoice, numeric, trueFalse } from "./test/cards.fixtures";
import { described, openCreate, renderCardsPage } from "./test/cards.page.helpers";
import { expectSaved, fieldValue, fill, openEdit } from "./test/editor.helpers";

/** A true_false, a numeric and a cloze Card a, each with an English and a German explanation; parsed, so their keys are in the order an uploaded Card has. */
const explainedCards = [trueFalse("a", 1), numeric("a", 1, "m"), cloze("a", 1)].map(
  (card) =>
    ZCard.parse({
      ...card,
      en: { ...card.en, explanation: "The reason." },
      translations: { de: { explanation: "Der Grund." } },
    }) as TEditableCard,
);
const typeCases = explainedCards.map((card) => ({ type: card.type, card }));

it.each(["true_false", "numeric", "cloze"])(
  "a %s Card's Explanation and Explanation (German) say they are optional",
  (type) => {
    renderCardsPage([]);
    const editor = openCreate();

    fireEvent.change(editor.getByLabelText("Type"), { target: { value: type } });

    expect(described(editor.getByLabelText("Explanation"))).toEqual(["Optional."]);
    expect(described(editor.getByLabelText("Explanation (German)"))).toEqual([
      "Optional. Without it, the English text shows.",
    ]);
  },
);

it("a multiple_choice Card's Explanation has no optional hint and fails when blank", () => {
  const form = formFromCard(multipleChoice("a", 1));
  const result = cardFromForm({ ...form, en: { ...form.en, explanation: " " } }, { takenIds: [] });

  expect(result).toEqual({ errors: { "en.explanation": "empty" } });
  renderCardsPage([]);
  const editor = openCreate();
  fireEvent.change(editor.getByLabelText("Type"), { target: { value: "multiple_choice" } });
  expect(described(editor.getByLabelText("Explanation"))).toEqual([]);
});

it.each(typeCases)(
  "saving an unchanged $type Card keeps both explanations and its version",
  ({ card }) => {
    expect(cardFromForm(formFromCard(card), { takenIds: [], editing: card })).toEqual({ card });
  },
);

it.each(typeCases)(
  "a $type Card with a blank Explanation and Explanation (German) leaves both out",
  ({ card }) => {
    const form = formFromCard(card);
    const result = cardFromForm(
      {
        ...form,
        en: { ...form.en, explanation: " " },
        de: { ...form.de, explanation: "" },
      },
      { takenIds: [] },
    );

    if (!("card" in result)) throw new Error(`No Card: ${JSON.stringify(result.errors)}`);
    expect(result.card.en).not.toHaveProperty("explanation");
    expect(result.card).not.toHaveProperty("translations");
  },
);

it.each(typeCases)(
  "Edit on a $type Card shows its explanations; changing only the explanation raises the version",
  async ({ card }) => {
    render(<App />);
    await uploaded(card);
    const dialog = openEdit("a");
    expect(fieldValue(dialog, "Explanation")).toBe("The reason.");
    expect(fieldValue(dialog, "Explanation (German)")).toBe("Der Grund.");

    fill(dialog, "Explanation", "A better reason.");
    fireEvent.click(dialog.getByRole("button", { name: "Save changes" }));

    await expectSaved();
    const preview = within(await screen.findByRole("dialog", { name: "Card preview" }));
    expect(preview.getByText("a · version 2")).toBeTruthy();
    expect(preview.getByText("A better reason.")).toBeTruthy();
  },
);
