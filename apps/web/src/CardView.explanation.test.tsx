import type { TCard } from "@flashcards/cards";
import { fireEvent, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import type { TLanguage } from "./language.context";
import { cloze, explained, german, numeric, trueFalse } from "./test/cards.fixtures";
import { renderCardsPage, rowButton, shownTexts } from "./test/cards.page.helpers";
import { checkNumber, clickOption, expectFeedback, reveal, studyCard } from "./test/study.helpers";

/** Answers the Card right in this language and returns its answer: the verdict's correct answer, or the revealed cloze text. */
function answerRight(article: HTMLElement, card: TCard, language: TLanguage): Element {
  const word = language === "de" ? "Richtig." : "Right.";
  switch (card.type) {
    case "true_false":
      clickOption(article, language === "de" ? "Wahr" : "True");
      return expectFeedback(article, word, true).querySelector("p")!;
    case "numeric":
      checkNumber(article, "5");
      return expectFeedback(article, word, true).querySelector("p")!;
    default:
      reveal(article);
      return article.querySelector(".revealed-answer p")!;
  }
}

/** The text right after the answer, or null when nothing follows it. */
function afterAnswer(answer: Element | null): string | null {
  return answer?.nextElementSibling?.textContent ?? null;
}

it.each([
  { click: "True", word: "Right.", right: true },
  { click: "False", word: "Wrong.", right: false },
])(
  "a true_false Card's explanation shows only once answered, under the answer in the $word feedback",
  async (c) => {
    const article = await studyCard(explained(trueFalse("tf", 1), "Bagging averages trees."));
    expect(within(article).queryByText("Bagging averages trees.")).toBeNull();

    clickOption(article, c.click);

    const feedback = expectFeedback(article, c.word, c.right);
    expect(afterAnswer(feedback.querySelector("p"))).toBe("Bagging averages trees.");
  },
);

it.each([
  { typed: "5", word: "Right.", right: true },
  { typed: "6", word: "Wrong.", right: false },
])(
  "a numeric Card's explanation shows only once checked, under the answer in the $word feedback for $typed",
  async (c) => {
    const article = await studyCard(explained(numeric("n", 1, "m"), "Five metres, as measured."));
    expect(within(article).queryByText("Five metres, as measured.")).toBeNull();

    checkNumber(article, c.typed);

    const feedback = expectFeedback(article, c.word, c.right);
    expect(feedback.querySelector("p")?.textContent).toBe("Answer: 5 m");
    expect(afterAnswer(feedback.querySelector("p"))).toBe("Five metres, as measured.");
  },
);

it("a cloze Card's explanation shows only once revealed, below the filled text in the explanation style", async () => {
  const article = await studyCard(explained(cloze("c", 1), "A gap tests recall."));
  expect(within(article).queryByText("A gap tests recall.")).toBeNull();

  reveal(article);

  expect(article.querySelector(".revealed-answer p")?.textContent).toBe("c has a gap.");
  // A span, not a p: a p in the revealed answer has the large answer style.
  expect(article.querySelector(".revealed-answer > p + span.explanation")?.textContent).toBe(
    "A gap tests recall.",
  );
});

it.each([
  {
    case: "true_false, German explanation",
    card: german(explained(trueFalse("tf", 1), "It is true."), { explanation: "Es stimmt." }),
    shown: "Es stimmt.",
  },
  {
    case: "true_false, no German explanation",
    card: german(explained(trueFalse("tf", 1), "It is true."), { statement: "tf ist wahr." }),
    shown: "It is true.",
  },
  {
    case: "numeric, German explanation",
    card: german(explained(numeric("n", 1), "Five, exactly."), { explanation: "Genau fünf." }),
    shown: "Genau fünf.",
  },
  {
    case: "numeric, no German explanation",
    card: german(explained(numeric("n", 1), "Five, exactly."), { question: "Wie viel ist n?" }),
    shown: "Five, exactly.",
  },
  {
    case: "cloze, German explanation",
    card: german(explained(cloze("c", 1), "A gap tests recall."), {
      explanation: "Eine Lücke prüft das Erinnern.",
    }),
    shown: "Eine Lücke prüft das Erinnern.",
  },
  {
    case: "cloze, no German explanation",
    card: german(explained(cloze("c", 1), "A gap tests recall."), {
      text: "c hat eine {{Lücke}}.",
    }),
    shown: "A gap tests recall.",
  },
])("in German, the Card shows the explanation $shown ($case)", async ({ card, shown }) => {
  const article = await studyCard(card, "de");

  expect(afterAnswer(answerRight(article, card, "de"))).toBe(shown);
});

it.each([
  { language: "en", card: trueFalse("tf", 1) },
  { language: "de", card: trueFalse("tf", 1) },
  { language: "en", card: numeric("n", 1) },
  { language: "de", card: numeric("n", 1) },
  { language: "en", card: cloze("c", 1) },
  { language: "de", card: cloze("c", 1) },
] as { language: TLanguage; card: TCard }[])(
  "a $card.type Card without an explanation shows nothing after its answer in $language",
  async ({ language, card }) => {
    const article = await studyCard(card, language);

    const answer = answerRight(article, card, language);

    expect(answer).toBeTruthy();
    expect(answer.nextElementSibling).toBeNull();
    expect(article.querySelector(".explanation")).toBeNull();
  },
);

it.each([
  {
    language: "en",
    card: explained(trueFalse("a", 1), "It is true."),
    answer: ["True", "It is true."],
  },
  {
    language: "en",
    card: explained(numeric("a", 1, "m"), "Five metres."),
    answer: ["5 m", "Five metres."],
  },
  {
    language: "en",
    card: explained(cloze("a", 1), "A gap tests recall."),
    answer: ["a has a gap.", "A gap tests recall."],
  },
  {
    language: "de",
    card: german(explained(trueFalse("a", 1), "It is true."), { explanation: "Es stimmt." }),
    answer: ["Wahr", "Es stimmt."],
  },
  {
    language: "de",
    card: german(explained(numeric("a", 1, "m"), "Five metres."), { explanation: "Fünf Meter." }),
    answer: ["5 m", "Fünf Meter."],
  },
  {
    language: "de",
    card: german(explained(cloze("a", 1), "A gap tests recall."), {
      explanation: "Eine Lücke prüft das Erinnern.",
    }),
    answer: ["a has a gap.", "Eine Lücke prüft das Erinnern."],
  },
  {
    language: "de",
    card: german(explained(trueFalse("a", 1), "It is true."), { statement: "a ist wahr." }),
    answer: ["Wahr", "It is true."],
  },
] as { language: TLanguage; card: TCard; answer: string[] }[])(
  "a $card.type preview in $language lists the explanation $answer.1 as the last answer line",
  ({ language, card, answer }) => {
    renderCardsPage([card], language);

    fireEvent.click(rowButton("a"));
    const texts = shownTexts(screen.getByRole("dialog"));

    const label = language === "de" ? "Antwort" : "Answer";
    expect(texts.slice(texts.indexOf(label) + 1, texts.indexOf("Machine Learning"))).toEqual(
      answer,
    );
  },
);
