import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ZCard, ZDeck } from "../index.js";

const shared = {
  version: 1,
  tags: { domain: ["Machine Learning"], topic: ["Decision Tree"] },
  sourceIds: [],
  lesson: "lesson-04",
};

const qa = {
  ...shared,
  id: "ml.trees.leaf-mean",
  type: "qa",
  en: { question: "What does a regression leaf predict?", answer: "The mean of its samples." },
  translations: {
    de: {
      question: "Was sagt ein Regressionsblatt vorher?",
      answer: "Den Mittelwert seiner Stichproben.",
    },
  },
};

const multipleChoice = {
  ...shared,
  id: "ml.trees.split-criterion",
  type: "multiple_choice",
  en: {
    question: "Which criterion does a regression tree split on?",
    options: ["Gini impurity", "Mean squared error"],
    explanation: "Regression trees minimise the squared error in each leaf.",
  },
  answerIndex: 1,
  translations: {
    de: {
      question: "Nach welchem Kriterium teilt ein Regressionsbaum?",
      options: ["Gini-Unreinheit", "Mittlerer quadratischer Fehler"],
      explanation: "Regressionsbäume minimieren den quadratischen Fehler in jedem Blatt.",
    },
  },
};

const formula = {
  ...shared,
  id: "math.vectors.norm",
  type: "formula",
  en: { name: "Vector norm", wordFormula: "The square root of a dot a." },
  formula: "‖a‖ = √(a · a)",
  translations: { de: { name: "Vektornorm", wordFormula: "Die Wurzel aus a mal a." } },
};

const cloze = {
  ...shared,
  id: "ml.trees.depth",
  type: "cloze",
  en: { text: "A deeper tree has {{higher}} variance." },
  translations: { de: { text: "Ein tieferer Baum hat {{höhere}} Varianz." } },
};

const trueFalse = {
  ...shared,
  id: "ml.trees.greedy",
  type: "true_false",
  en: { statement: "A tree picks each split greedily." },
  answer: true,
  translations: { de: { statement: "Ein Baum wählt jeden Split gierig." } },
};

const numeric = {
  ...shared,
  id: "ml.trees.gini-half",
  type: "numeric",
  en: { question: "What is the Gini impurity of a 50/50 node?" },
  answer: 0.5,
  allowedError: 0.01,
  translations: { de: { question: "Wie groß ist die Gini-Unreinheit eines 50/50-Knotens?" } },
};

function issuePaths(result: { error?: { issues: { path: PropertyKey[] }[] } }) {
  return result.error?.issues.map((issue) => issue.path) ?? [];
}

describe("ZCard", () => {
  it("accepts German with fields missing", () => {
    const card = { ...multipleChoice, translations: { de: { question: "Welches Kriterium?" } } };

    expect(ZCard.safeParse(card).success).toBe(true);
  });

  it("accepts a Card with no lesson", () => {
    const { lesson: _lesson, ...card } = qa;

    expect(ZCard.safeParse(card).success).toBe(true);
  });

  it.each([
    ["true_false", trueFalse],
    ["numeric", numeric],
    ["cloze", cloze],
  ])("accepts a %s Card with an explanation in both languages, and without one", (_type, card) => {
    const explained = {
      ...card,
      en: { ...card.en, explanation: "Why this is the answer." },
      translations: { de: { ...card.translations.de, explanation: "Warum das die Antwort ist." } },
    };

    expect(ZCard.safeParse(explained).success).toBe(true);
    expect(ZCard.safeParse(card).success).toBe(true);
  });

  it("accepts a Card with no translations", () => {
    const { translations: _translations, ...card } = multipleChoice;

    expect(ZCard.safeParse(card).success).toBe(true);
  });

  it.each([
    ["an unknown type", { ...qa, type: "essay" }, ["type"]],
    ["an empty lesson", { ...qa, lesson: "" }, ["lesson"]],
    ["an ID with spaces", { ...qa, id: "ml.trees.leaf mean" }, ["id"]],
    ["an ID with capitals", { ...qa, id: "ml.trees.Leaf-Mean" }, ["id"]],
    ["version 0", { ...qa, version: 0 }, ["version"]],
    ["version 1.5", { ...qa, version: 1.5 }, ["version"]],
    ["empty English text", { ...qa, en: { ...qa.en, question: "" } }, ["en", "question"]],
    ["the unknown key translation", { ...qa, translation: qa.translations }, []],
    [
      "a language other than German",
      { ...qa, translations: { ...qa.translations, fr: { question: "Que prédit une feuille ?" } } },
      ["translations"],
    ],
    [
      "a formula without wordFormula",
      { ...formula, en: { ...formula.en, wordFormula: undefined } },
      ["en", "wordFormula"],
    ],
    [
      "a cloze without a gap",
      { ...cloze, en: { text: "A deeper tree has higher variance." } },
      ["en", "text"],
    ],
    [
      "a cloze with an empty gap",
      { ...cloze, en: { text: "A deeper tree has {{}} variance." } },
      ["en", "text"],
    ],
    [
      "an empty true_false explanation",
      { ...trueFalse, en: { ...trueFalse.en, explanation: "" } },
      ["en", "explanation"],
    ],
    ["answerIndex past the last option", { ...multipleChoice, answerIndex: 2 }, ["answerIndex"]],
    [
      "German options of a different length",
      {
        ...multipleChoice,
        translations: { de: { ...multipleChoice.translations.de, options: ["Gini-Unreinheit"] } },
      },
      ["translations", "de", "options"],
    ],
  ])("rejects a Card with %s", (_name, card, path) => {
    const result = ZCard.safeParse(card);

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContainEqual(path);
  });
});

describe("ZDeck", () => {
  it("the example Deck is valid and has a Card of each type", () => {
    const exampleUrl = new URL("../../example-deck.json", import.meta.url);
    const example = JSON.parse(readFileSync(exampleUrl, "utf8"));

    const deck = ZDeck.parse(example);

    expect(new Set(deck.cards.map((card) => card.type))).toEqual(
      new Set(["qa", "multiple_choice", "formula", "numeric", "cloze", "true_false"]),
    );
    expect(example.$schema).toBe("./deck.schema.json");
  });

  it("the example Deck's true_false, numeric and cloze Cards have an English and a German explanation, so the screenshots show them", () => {
    const exampleUrl = new URL("../../example-deck.json", import.meta.url);
    const deck = ZDeck.parse(JSON.parse(readFileSync(exampleUrl, "utf8")));

    const explained = deck.cards.flatMap((card) =>
      card.type === "true_false" || card.type === "numeric" || card.type === "cloze"
        ? [
            {
              type: card.type,
              en: Boolean(card.en.explanation),
              de: Boolean(card.translations?.de?.explanation),
            },
          ]
        : [],
    );

    expect(explained.map((card) => card.type).sort()).toEqual(["cloze", "numeric", "true_false"]);
    expect(explained.filter((card) => !card.en || !card.de)).toEqual([]);
  });

  it("accepts a Deck with no Cards", () => {
    expect(ZDeck.safeParse({ cards: [] }).success).toBe(true);
  });

  it("rejects a Deck with two Cards of the same ID", () => {
    const result = ZDeck.safeParse({ cards: [qa, { ...cloze, id: qa.id }] });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContainEqual(["cards", 1, "id"]);
  });

  it("deck.schema.json matches the schema", async () => {
    const jsonSchema = `${JSON.stringify(z.toJSONSchema(ZDeck), null, 2)}\n`;

    await expect(jsonSchema).toMatchFileSnapshot("../../deck.schema.json");
  });
});
