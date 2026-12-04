import { screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { qa, tagged } from "./test/cards.fixtures";
import {
  domainSelect,
  listedIds,
  optionTexts,
  pickDomain,
  pickTopic,
  renderCardsPage,
  topicSelect,
} from "./test/cards.page.helpers";

/** a has two domains, so its topic Bias is under both; Physics has one topic. */
const cards = [
  tagged(qa("a", 1), ["Statistics", "Machine Learning"], ["Bias"]),
  tagged(qa("b", 1), ["Statistics"], ["Regression"]),
  tagged(qa("c", 1), ["Machine Learning"], ["Decision Tree"]),
  tagged(qa("d", 1), ["Physics"], ["Optics"]),
];

it("choosing a Domain limits the Topic options and clears a chosen Topic it lacks", () => {
  renderCardsPage(cards);
  pickTopic("Decision Tree");
  expect(listedIds()).toEqual(["c"]);
  // A Topic never limits the Domain options.
  expect(optionTexts(domainSelect())).toEqual([
    "All domains",
    "Machine Learning",
    "Physics",
    "Statistics",
  ]);

  pickDomain("Statistics");
  expect(optionTexts(topicSelect())).toEqual(["All topics", "Bias", "Regression"]);
  expect(topicSelect().value).toBe("");
  expect(listedIds()).toEqual(["a", "b"]);

  // Decision Tree is an option again, but stays cleared.
  pickDomain("Machine Learning");
  expect(optionTexts(topicSelect())).toEqual(["All topics", "Bias", "Decision Tree"]);
  expect(topicSelect().value).toBe("");
  expect(listedIds()).toEqual(["a", "c"]);

  pickDomain("");
  expect(topicSelect().value).toBe("");
  expect(listedIds()).toEqual(["a", "b", "c", "d"]);
  expect(screen.getByText("4 of 4 Cards")).toBeTruthy();
});

it("a Domain with one Topic offers All topics and that Topic, and chooses neither", () => {
  renderCardsPage(cards);

  pickDomain("Physics");

  expect(optionTexts(topicSelect())).toEqual(["All topics", "Optics"]);
  expect(topicSelect().value).toBe("");
  expect(topicSelect().disabled).toBe(false);
  expect(listedIds()).toEqual(["d"]);
});

it("a Topic the Domain cleared stays cleared when a Card of that Domain gets it", () => {
  const { rerender } = renderCardsPage(cards);
  pickTopic("Decision Tree");
  pickDomain("Statistics");

  const e = tagged(qa("e", 1), ["Statistics"], ["Decision Tree"]);
  rerender([...cards, e]);

  expect(topicSelect().value).toBe("");
  expect(listedIds()).toEqual(["a", "b", "e"]);
});

/** Optics is the topic of a Physics Card and of a Chemistry Card. */
const optics = [
  tagged(qa("p", 1), ["Physics"], ["Optics"]),
  tagged(qa("q", 1), ["Chemistry"], ["Optics"]),
  tagged(qa("r", 1), ["Chemistry"], ["Bonds"]),
];

it("when the last Card of the chosen Domain goes, a Topic other Cards have stays chosen", () => {
  const { rerender } = renderCardsPage(optics);
  pickDomain("Physics");
  pickTopic("Optics");

  rerender(optics.slice(1));

  expect(domainSelect().value).toBe("");
  expect(topicSelect().value).toBe("Optics");
  expect(listedIds()).toEqual(["q"]);
});

it("a Domain no Card has any more doesn't come back with its Cards once the Topic changed", () => {
  const { rerender } = renderCardsPage(optics);
  pickDomain("Physics");
  rerender(optics.slice(1));
  pickTopic("Bonds");

  rerender(optics);

  expect(domainSelect().value).toBe("");
  expect(topicSelect().value).toBe("Bonds");
  expect(listedIds()).toEqual(["r"]);
});
