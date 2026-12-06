import type { TCard } from "@flashcards/cards";
import { fireEvent, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { cloze, german, numeric, trueFalse } from "./test/cards.fixtures";
import { renderCardsPage, rowButton } from "./test/cards.page.helpers";
import { checkNumber, clickOption, expectFeedback, reveal, studyCard } from "./test/study.helpers";

function explained<T extends TCard>(card: T, explanation: string): T {
  return { ...card, en: { ...card.en, explanation } };
}

it.each([
  { click: "True", word: "Right.", right: true },
  { click: "False", word: "Wrong.", right: false },
])("a true_false explanation is inside the $word feedback", async (c) => {
  const article = await studyCard(explained(trueFalse("t", 1), "Because it is."));

  clickOption(article, c.click);

  const feedback = expectFeedback(article, c.word, c.right);
  expect(feedback.querySelector("span")?.textContent).toBe("Because it is.");
});

it.each([
  { typed: "5", word: "Right.", right: true },
  { typed: "9", word: "Wrong.", right: false },
])("a numeric explanation is inside the $word feedback", async (c) => {
  const article = await studyCard(explained(numeric("n", 1), "Two plus three."));

  checkNumber(article, c.typed);

  const feedback = expectFeedback(article, c.word, c.right);
  expect(feedback.querySelector("span")?.textContent).toBe("Two plus three.");
});

it("a revealed cloze shows its explanation below the filled text", async () => {
  const article = await studyCard(explained(cloze("c", 1), "Gaps are words."));

  reveal(article);

  const answer = article.querySelector(".revealed-answer")!;
  expect(answer.querySelector("p + .explanation")?.textContent).toBe("Gaps are words.");
});

it.each([
  {
    case: "true_false",
    card: trueFalse("t", 1),
    answer: (article: HTMLElement) => clickOption(article, "True"),
  },
  {
    case: "numeric",
    card: numeric("n", 1),
    answer: (article: HTMLElement) => checkNumber(article, "5"),
  },
])("a $case Card without an explanation shows no explanation in its feedback", async (c) => {
  const article = await studyCard(c.card);

  c.answer(article);

  expect(within(article).getByRole("status").querySelector("span")).toBeNull();
});

it("a revealed cloze without an explanation shows only the filled text", async () => {
  const article = await studyCard(cloze("c", 1));

  reveal(article);

  expect(article.querySelector(".explanation")).toBeNull();
});

it.each([
  {
    case: "with a German explanation",
    de: { explanation: "Weil es so ist." },
    shown: "Weil es so ist.",
  },
  { case: "without a German explanation", de: {}, shown: "Because it is." },
])("in German, a true_false Card $case shows $shown", async (c) => {
  const card = german(explained(trueFalse("t", 1), "Because it is."), {
    statement: "t ist wahr.",
    ...c.de,
  });
  const article = await studyCard(card, "de");

  clickOption(article, "Wahr");

  expect(within(article).getByRole("status").querySelector("span")?.textContent).toBe(c.shown);
});

it("in German, a revealed cloze shows its German explanation", async () => {
  const card = german(explained(cloze("c", 1), "Gaps are words."), {
    text: "c hat eine {{Lücke}}.",
    explanation: "Lücken sind Wörter.",
  });
  const article = await studyCard(card, "de");

  reveal(article);

  expect(article.querySelector(".explanation")?.textContent).toBe("Lücken sind Wörter.");
});

/** The text of each of the preview's answer lines, empty ones too. */
function previewAnswer(card: TCard): string[] {
  renderCardsPage([card]);
  fireEvent.click(rowButton(card.id));
  const preview = screen.getByRole("dialog", { name: "Card preview" });
  return Array.from(preview.querySelectorAll(".preview-answer p"), (line) => line.textContent!);
}

const previewCases = [
  { type: "true_false", card: trueFalse("a", 1), answer: "True" },
  { type: "numeric", card: numeric("a", 1, "m"), answer: "5 m" },
  { type: "cloze", card: cloze("a", 1), answer: "a has a gap." },
];

it.each(previewCases)(
  "a $type preview lists its explanation as an extra answer line",
  ({ card, answer }) => {
    expect(previewAnswer(explained(card, "The reason."))).toEqual([answer, "The reason."]);
  },
);

it.each(previewCases)(
  "a $type preview without an explanation has only the answer line",
  ({ card, answer }) => {
    expect(previewAnswer(card)).toEqual([answer]);
  },
);
