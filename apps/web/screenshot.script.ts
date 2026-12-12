// Usage: pnpm screenshot <flow> <folder> [width]. Writes <folder>/<flow>-<shot>.png and prints each path; width defaults to 1280, use 375 for mobile.
// pnpm runs the script from the repo root, so a relative <folder> is taken from there.
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Locator, type Page } from "playwright";
import { build, preview } from "vite";
import { uiText, type TUiText } from "./src/ui.text.ts";

const root = import.meta.dirname;
const exampleDeck = resolve(root, "../../libs/cards/example-deck.json");

// A flow drives the app from an empty browser, as the Learner would, and calls shot() once per PNG.
type TFlow = (page: Page, shot: (name: string) => Promise<void>) => Promise<void>;

// Uploads libs/cards/example-deck.json on the Cards page, waits for the upload summary and returns to the start page, where the caller started.
// Names are matched with `exact`, because Playwright matches substrings and "Gewusst" is inside "Nicht gewusst".
async function uploadExampleDeck(page: Page, text: TUiText = uiText.en): Promise<void> {
  await goTo(page, text.cards, text);
  await page.getByLabel(text.uploadDeck, { exact: true }).setInputFiles(exampleDeck);
  await page.getByText(text.deckSummary(6, 0, 0), { exact: true }).waitFor();
  await goTo(page, text.home, text);
}

// Picks an option in the Domain or Topic select. The name is matched at the start, because a select's label name includes its option names and Playwright matches substrings: German "Thema" is inside "Mathematics".
async function selectTag(page: Page, name: string, option: string): Promise<void> {
  await page.getByLabel(new RegExp(`^${name}`)).selectOption(option);
}

// A missing font file falls back silently to system-ui, so a flow fails instead of shooting the wrong font.
async function requireInter(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  if (!(await page.evaluate(() => document.fonts.check("1em Inter")))) {
    throw new Error("Inter did not load");
  }
}

// A Session loads the Review log before its first Card, which is the study card, an article.
async function waitForFirstCard(page: Page, text: TUiText): Promise<void> {
  await page
    .getByRole("button", { name: text.startSession, exact: true })
    .waitFor({ state: "detached" });
  await page.locator("article button").first().waitFor();
}

// Answers every Card, Reveal Cards as known. By default: a right multiple_choice (second option), a wrong true_false (False), a right numeric (5.01).
// With `mirrored`, the other way round: a wrong multiple_choice (first option), a right true_false (True), a wrong numeric (9); the wrong multiple_choice and numeric come back once, are then answered right, and their shots end in -2.
async function answerEveryCard(
  page: Page,
  shot: (name: string) => Promise<void>,
  text: TUiText = uiText.en,
  mirrored = false,
): Promise<void> {
  await uploadExampleDeck(page, text);
  await page.getByLabel(text.cards, { exact: true }).fill("6");
  await page.getByRole("button", { name: text.startSession, exact: true }).click();
  await waitForFirstCard(page, text);
  const done = page.getByRole("button", { name: text.done, exact: true });
  const reveal = page.getByRole("button", { name: text.reveal, exact: true });
  const check = page.getByRole("button", { name: text.check, exact: true });
  const trueFalsePick = page.getByRole("button", {
    name: mirrored ? text.true : text.false,
    exact: true,
  });
  const options = page.locator("article .option-button");
  // Reviews so far per Card type, because a wrong answer comes back.
  const reviews = { choice: 0, numeric: 0 };
  // Sessions are shuffled, so Reveal Cards (qa, formula, cloze) are numbered, not named by type.
  let revealed = 0;
  // A wrong true_false comes back once, so it is numbered too.
  let trueFalse = 0;
  while (!(await done.isVisible())) {
    if (await reveal.isVisible()) {
      revealed++;
      await shot(`reveal-${revealed}-before`);
      await reveal.click();
      await shot(`reveal-${revealed}-after`);
      await page.getByRole("button", { name: text.knewIt, exact: true }).click();
    } else if (await trueFalsePick.isVisible()) {
      trueFalse++;
      await shot(`true-false-${trueFalse}-before`);
      await trueFalsePick.click();
      await shot(`true-false-${trueFalse}-after`);
      await page.getByRole("button", { name: text.next, exact: true }).click();
    } else if (await check.isVisible()) {
      const again = ++reviews.numeric > 1 ? `-${reviews.numeric}` : "";
      await shot(`numeric-before${again}`);
      // 5.01 is on the edge of the allowed error, so right; 9 is wrong.
      const typed = mirrored && !again ? "9" : "5.01";
      await page.getByLabel(text.answer, { exact: true }).fill(typed);
      await check.click();
      await shot(`numeric-after${again}`);
      await page.getByRole("button", { name: text.next, exact: true }).click();
    } else if ((await options.count()) > 0) {
      const again = ++reviews.choice > 1 ? `-${reviews.choice}` : "";
      await shot(`multiple-choice-before${again}`);
      await options.nth(mirrored && !again ? 0 : 1).click();
      await shot(`multiple-choice-after${again}`);
      await page.getByRole("button", { name: text.next, exact: true }).click();
    } else {
      // Each pass answers one Card, so an unknown view would loop forever.
      throw new Error("answer flow: no Card view it knows is shown");
    }
  }
  await shot("summary");
}

// From the start page, opens Statistics and waits for its Cards table. Looks inside main, because the navigation has a Statistics button too.
async function openStatistics(page: Page, text: TUiText): Promise<void> {
  await page.getByRole("main").getByRole("button", { name: text.statistics, exact: true }).click();
  await page.getByRole("table", { name: text.cards, exact: true }).waitFor();
}

// Fails when an overview figure is wider than its box, when the page scrolls sideways, or when a table wider than its panel can't scroll inside it; throws when it finds no figure or table. A scrollable table is left scrolled to its end. jsdom does no layout, so the browser checks it.
async function checkStatisticsFits(page: Page, flow: string): Promise<void> {
  const found = await page.evaluate(() => {
    const figures = Array.from(document.querySelectorAll(".stat-overview div"));
    const tables = Array.from(document.querySelectorAll(".table-scroll"));
    return {
      figures: figures.length,
      tables: tables.length,
      overflowing: figures.filter((figure) => figure.scrollWidth > figure.clientWidth).length,
      pageScrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      stuck: tables.filter((table) => {
        if (table.scrollWidth <= table.clientWidth) return false;
        table.scrollLeft = table.scrollWidth;
        return table.scrollLeft === 0;
      }).length,
    };
  });
  if (found.figures === 0) throw new Error(`${flow} flow: found no overview figures`);
  if (found.tables === 0) throw new Error(`${flow} flow: found no tables`);
  if (found.overflowing > 0) {
    throw new Error(`${flow} flow: ${found.overflowing} overview figures are wider than their box`);
  }
  if (found.pageScrolls) throw new Error(`${flow} flow: the page scrolls sideways`);
  if (found.stuck > 0) {
    throw new Error(
      `${flow} flow: ${found.stuck} tables are wider than their panel and can't scroll`,
    );
  }
}

// Uploads a Deck of 300 Cards, each with its own Topic tag, opens Statistics and scrolls each table that is taller than its box halfway down. Throws when a header row isn't at the top of its box, when a box renders every body row, or when no box scrolls down. jsdom does no layout, so the browser checks the sticky header and the windowing.
async function showLongStatistics(page: Page, shot: (name: string) => Promise<void>, flow: string) {
  const text = uiText.en;
  const deck = JSON.parse(await readFile(exampleDeck, "utf8"));
  const cards = Array.from({ length: 300 }, (_, i) => ({
    ...deck.cards[0],
    id: `long-${String(i + 1).padStart(3, "0")}`,
    tags: { domain: ["Statistics"], topic: [`Topic ${String(i + 1).padStart(3, "0")}`] },
  }));
  await goTo(page, text.cards, text);
  await page.getByLabel(text.uploadDeck, { exact: true }).setInputFiles({
    name: "long.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ cards })),
  });
  await page.getByText(text.deckSummary(300, 0, 0), { exact: true }).waitFor();
  await goTo(page, text.home, text);
  await openStatistics(page, text);
  await page.evaluate(() => {
    for (const box of document.querySelectorAll(".table-scroll")) {
      if (box.scrollHeight > box.clientHeight)
        box.scrollTop = (box.scrollHeight - box.clientHeight) / 2;
    }
  });
  // The scroll event renders the new rows on the next frame.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));
  await shot("statistics-long");
  const found = await page.evaluate(() => {
    const boxes = Array.from(document.querySelectorAll(".table-scroll"));
    return {
      boxes: boxes.length,
      scrolled: boxes.filter((box) => box.scrollTop > 0).length,
      headerOff: boxes.filter((box) => {
        const header = box.querySelector("thead th")!.getBoundingClientRect().top;
        return Math.abs(header - box.getBoundingClientRect().top) > 1;
      }).length,
      renderAll: boxes.filter((box) => {
        // The Domain tags table has one row, so it fits its box and renders all of it.
        if (box.scrollHeight <= box.clientHeight) return false;
        const total = Number(box.querySelector("table")!.getAttribute("aria-rowcount")) - 1;
        return box.querySelectorAll("tbody tr:not([aria-hidden])").length >= total;
      }).length,
    };
  });
  if (found.boxes === 0) throw new Error(`${flow} flow: found no tables`);
  if (found.scrolled === 0) throw new Error(`${flow} flow: no table scrolls down`);
  if (found.headerOff > 0) {
    throw new Error(`${flow} flow: ${found.headerOff} header rows aren't at the top of their box`);
  }
  if (found.renderAll > 0) {
    throw new Error(`${flow} flow: ${found.renderAll} tables render every row`);
  }
  await checkStatisticsFits(page, flow);
}

// Shows the states a plain page doesn't: disabled, hovered, keyboard-focused and rejected.
async function showControls(page: Page, shot: (name: string) => Promise<void>): Promise<void> {
  const text = uiText.en;
  await shot("empty-start-page");
  // Tab from the page start reaches the header brand first, so focus the Language select directly.
  await goTo(page, text.settings);
  await page.getByLabel(text.language).focus();
  await shot("field-focus");
  // A file that isn't a Deck is rejected and shows the danger alert in the Files panel.
  await goTo(page, text.cards);
  await page.getByLabel(text.uploadDeck, { exact: true }).setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("not json"),
  });
  await page.getByText(text.fileRejected, { exact: true }).waitFor();
  await shot("rejected-upload");
  // Start Session is disabled until there are Cards, and a disabled button shows no hover.
  await uploadExampleDeck(page);
  await page.getByRole("button", { name: text.startSession, exact: true }).hover();
  await shot("button-hover");
}

// The link to a page in the navigation; on phones it is hidden until the menu opens.
function navLink(page: Page, name: string, text: TUiText = uiText.en): Locator {
  return page
    .getByRole("navigation", { name: text.pages, exact: true })
    .getByRole("button", { name, exact: true });
}

// Goes to a page through the navigation; on phones the menu opens first, as the Learner would.
async function goTo(page: Page, name: string, text: TUiText = uiText.en): Promise<void> {
  const menu = page.getByRole("button", { name: text.openNavigation, exact: true });
  if (await menu.isVisible()) await menu.click();
  await navLink(page, name, text).click();
}

// Shows the menu, then each page the navigation reaches, Back on the Session and on Statistics, and the brand.
async function showNavigation(page: Page, shot: (name: string) => Promise<void>): Promise<void> {
  const text = uiText.en;
  await uploadExampleDeck(page);
  const menu = page.getByRole("button", { name: text.openNavigation, exact: true });
  if (await menu.isVisible()) {
    await menu.click();
    await shot("menu-open");
    // An open menu must not stack the links once the window is wide enough for the row.
    const phone = page.viewportSize();
    await page.setViewportSize({ width: 1280, height: 720 });
    await shot("menu-open-widened");
    if (phone !== null) await page.setViewportSize(phone);
    await menu.click();
  }
  await shot("home");
  await goTo(page, text.cards);
  await page.getByRole("heading", { name: text.cards, exact: true }).waitFor();
  await shot("cards");
  // The current link keeps its colours on hover.
  if (await menu.isVisible()) await menu.click();
  await navLink(page, text.cards).hover();
  await shot("current-link-hover");
  if (await menu.isVisible()) await menu.click();
  await goTo(page, text.session);
  await waitForFirstCard(page, text);
  await shot("session");
  await page.getByRole("button", { name: text.back, exact: true }).click();
  await page.getByRole("button", { name: text.startSession, exact: true }).waitFor();
  await shot("session-back");
  // The Session link returns to the running Session.
  await goTo(page, text.session);
  await waitForFirstCard(page, text);
  await goTo(page, text.statistics);
  await page.getByRole("table", { name: text.cards, exact: true }).waitFor();
  await shot("statistics");
  await page.getByRole("button", { name: text.back, exact: true }).click();
  await page.getByRole("button", { name: text.startSession, exact: true }).waitFor();
  await shot("statistics-back");
  await goTo(page, text.settings);
  await page.getByRole("heading", { name: text.settings, exact: true }).waitFor();
  await shot("settings");
  await page.getByRole("button", { name: text.brandHome, exact: true }).click();
  await page.getByRole("button", { name: text.startSession, exact: true }).waitFor();
  await shot("brand-home");
}

// Uploads a Deck of one Card with 5 tags, the first two domain tags, starts a Session and shoots the study card collapsed and expanded.
async function showTags(page: Page, shot: (name: string) => Promise<void>, text: TUiText) {
  const deck = JSON.parse(await readFile(exampleDeck, "utf8"));
  const tags = {
    domain: ["Statistics", "Machine Learning"],
    topic: ["Regression", "Bias", "Variance"],
  };
  await goTo(page, text.cards, text);
  await page.getByLabel(text.uploadDeck, { exact: true }).setInputFiles({
    name: "tags.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ cards: [{ ...deck.cards[0], tags }] })),
  });
  await page.getByText(text.deckSummary(1, 0, 0), { exact: true }).waitFor();
  await goTo(page, text.home, text);
  await page.getByRole("button", { name: text.startSession, exact: true }).click();
  await waitForFirstCard(page, text);
  await shot("collapsed");
  await page.getByRole("button", { name: text.moreTagsName(3), exact: true }).click();
  await shot("expanded");
}

// Starts a Session of one Card, adds another Card from its preview, then starts a New Session from a third Card's preview. The picked Card is random, so each time the flow opens rows until one has Add to current Session enabled.
async function showSessionButtons(
  page: Page,
  shot: (name: string) => Promise<void>,
  text: TUiText,
): Promise<void> {
  await uploadExampleDeck(page, text);
  await page.getByLabel(text.cards, { exact: true }).fill("1");
  await page.getByRole("button", { name: text.startSession, exact: true }).click();
  await waitForFirstCard(page, text);
  await goTo(page, text.cards, text);
  const rows = page.getByRole("listitem");
  const dialog = page.getByRole("dialog", { name: text.cardPreview, exact: true });
  const add = dialog.getByRole("button", { name: text.addToSession, exact: true });
  await rows.first().waitFor();
  for (let i = 0; i < 6; i++) {
    await rows.nth(i).locator(".library-card-open").click();
    if (await add.isEnabled()) break;
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
  }
  await shot("preview");
  await add.click();
  await page.getByText(text.addedToSession, { exact: true }).waitFor();
  await shot("added");
  await goTo(page, text.session, text);
  await page.getByText("1 / 2", { exact: true }).waitFor();
  await shot("session-added");
  await goTo(page, text.cards, text);
  await rows.first().waitFor();
  // Any row does: New Session is always enabled.
  await rows.nth(5).locator(".library-card-open").click();
  await dialog.getByRole("button", { name: text.newSession, exact: true }).click();
  await page.getByText(text.sessionCreated, { exact: true }).waitFor();
  await shot("created");
  await goTo(page, text.session, text);
  await page.getByText("1 / 1", { exact: true }).waitFor();
  await shot("session-new");
}

const flows: Record<string, TFlow> = {
  "session-buttons": (page, shot) => showSessionButtons(page, shot, uiText.en),
  "session-buttons-german": async (page, shot) => {
    await goTo(page, uiText.en.settings);
    await page.getByLabel(uiText.en.language).selectOption("de");
    await page.getByRole("heading", { name: uiText.de.settings, exact: true }).waitFor();
    await showSessionButtons(page, shot, uiText.de);
  },
  tags: (page, shot) => showTags(page, shot, uiText.en),
  "tags-german": async (page, shot) => {
    await goTo(page, uiText.en.settings);
    await page.getByLabel(uiText.en.language).selectOption("de");
    await page.getByRole("heading", { name: uiText.de.settings, exact: true }).waitFor();
    await showTags(page, shot, uiText.de);
  },
  navigation: showNavigation,
  controls: showControls,
  upload: async (page, shot) => {
    const text = uiText.en;
    await uploadExampleDeck(page);
    await goTo(page, text.cards);
    await page.getByText(text.cardCountOf(6, 6), { exact: true }).waitFor();
    await shot("card-list");
    await page.getByRole("button", { name: text.downloadReviewLog, exact: true }).click();
    await page.getByText(text.daysSinceDownload(0), { exact: true }).waitFor();
    await shot("downloaded");
    await page
      .getByRole("button", { name: /^Delete (?!all)/ })
      .first()
      .click();
    await shot("delete-card-modal");
    await page.getByRole("dialog").getByRole("button", { name: text.delete, exact: true }).click();
    await page.getByText(text.cardCountOf(5, 5), { exact: true }).waitFor();
    await page.getByText(text.cardDeleted, { exact: true }).waitFor();
    await shot("deleted-one");
    const deleteAll = page.getByRole("button", { name: text.deleteAllCards });
    await deleteAll.click();
    await shot("delete-all-modal");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: text.cancel }).click();
    await dialog.waitFor({ state: "detached" });
    await deleteAll.click();
    await dialog.getByRole("button", { name: text.deleteAllCards }).click();
    await page.getByText(text.noCardsYet).waitFor();
    await shot("deleted-all");
  },
  // Filters Home's Session by Domain then Topic, then the Cards page the same way.
  "tag-filters": async (page, shot) => {
    const text = uiText.en;
    await uploadExampleDeck(page);
    await selectTag(page, text.domain, "Machine Learning");
    await shot("home-domain");
    await selectTag(page, text.topic, "Random Forest");
    await shot("home-topic");
    await page.getByRole("button", { name: text.startSession, exact: true }).click();
    await waitForFirstCard(page, text);
    await shot("session");
    await goTo(page, text.cards);
    await selectTag(page, text.domain, "Machine Learning");
    await page.getByText(text.cardCountOf(4, 6), { exact: true }).waitFor();
    await shot("cards-domain");
    await selectTag(page, text.topic, "Decision Tree");
    await page.getByText(text.cardCountOf(3, 6), { exact: true }).waitFor();
    await shot("cards-topic");
  },
  // Searches by ID, combines Type and Topic, finds nothing, then clears all three.
  search: async (page, shot) => {
    const text = uiText.en;
    await uploadExampleDeck(page);
    await goTo(page, text.cards);
    const search = page.getByLabel(text.searchCards, { exact: true });
    await search.fill("ml.trees.depth");
    await page.getByText(text.cardCountOf(1, 6), { exact: true }).waitFor();
    await shot("id");
    await search.fill("");
    // Not exact: a select's label name includes its option names.
    await page.getByLabel(text.type).selectOption("multiple_choice");
    await selectTag(page, text.topic, "Decision Tree");
    await page.getByText(text.cardCountOf(1, 6), { exact: true }).waitFor();
    await shot("type-and-topic");
    await search.fill("zzz");
    await page.getByText(text.noMatchingCards, { exact: true }).waitFor();
    await shot("no-match");
    await search.fill("");
    await page.getByLabel(text.type).selectOption("");
    await selectTag(page, text.topic, "");
    await page.getByText(text.cardCountOf(6, 6), { exact: true }).waitFor();
    await shot("cleared");
  },
  // The Cards list in German with a long title, a long ID and four tags. Fails when a row's copy is taller than its row button, which fills the row inside its padding, or when a row's Delete is not the --touch-target square, or when a Card type name in either language is wider than the Type select's room for text; jsdom does no layout, so the browser checks it.
  "cards-german": async (page, shot) => {
    const text = uiText.de;
    await goTo(page, uiText.en.settings);
    await page.getByLabel(uiText.en.language).selectOption("de");
    await page.getByRole("heading", { name: text.settings, exact: true }).waitFor();
    const deck = JSON.parse(await readFile(exampleDeck, "utf8"));
    const long = {
      ...deck.cards[0],
      id: "machine-learning.decision-trees.regression.leaf-mean-prediction",
      tags: {
        domain: ["Machine Learning", "Statistik"],
        topic: ["Entscheidungsbaum", "Regressionsblatt"],
      },
      translations: {
        de: {
          question:
            "Was sagt ein Regressionsblatt eines Entscheidungsbaums für eine neue Stichprobe mit mehreren Merkmalen genau vorher?",
          answer: "Den Mittelwert seiner Stichproben.",
        },
      },
    };
    await goTo(page, text.cards, text);
    await page.getByLabel(text.uploadDeck, { exact: true }).setInputFiles({
      name: "long.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ cards: [long, ...deck.cards.slice(1)] })),
    });
    await page.getByText(text.deckSummary(6, 0, 0), { exact: true }).waitFor();
    await page.getByText(text.cardCountOf(6, 6), { exact: true }).waitFor();
    const tooTall = await page.locator(".library-card-row").evaluateAll(
      (rows) =>
        rows.filter((row) => {
          const copy = row.querySelector(".library-card-copy")!.getBoundingClientRect().height;
          return copy > row.querySelector(".library-card-open")!.getBoundingClientRect().height;
        }).length,
    );
    if (tooTall > 0)
      throw new Error(`cards-german flow: ${tooTall} row buttons are shorter than their copy`);
    const deletes = await page
      .locator(".library-card-row > button:last-child")
      .evaluateAll((buttons) => {
        const root = getComputedStyle(document.documentElement);
        const target =
          parseFloat(root.getPropertyValue("--touch-target")) * parseFloat(root.fontSize);
        return {
          count: buttons.length,
          notSquare: buttons.filter((button) => {
            const box = button.getBoundingClientRect();
            return Math.abs(box.width - target) > 1 || Math.abs(box.height - target) > 1;
          }).length,
        };
      });
    if (deletes.count === 0) throw new Error("cards-german flow: found no row Delete buttons");
    if (deletes.notSquare > 0)
      throw new Error(
        `cards-german flow: ${deletes.notSquare} row Deletes are not a touch-target square`,
      );
    const select = page.getByLabel(text.type);
    const names = [...Object.values(uiText.en.cardTypes), ...Object.values(text.cardTypes)];
    const tooWide = await select.evaluate((element, labels) => {
      const style = getComputedStyle(element);
      const context = document.createElement("canvas").getContext("2d");
      if (context === null) throw new Error("no canvas context");
      context.font = style.font;
      const room =
        element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return labels.filter((label) => context.measureText(label).width > room);
    }, names);
    if (tooWide.length > 0) {
      throw new Error(`cards-german flow: the Type select clips ${tooWide.join(", ")}`);
    }
    await shot("list");
    const firstRow = page.locator(".library-card-row").first();
    await firstRow.locator(".library-card-open").focus();
    await page.keyboard.press("Tab");
    await shot("delete-focus");
    const deleteButton = firstRow.locator("> button:last-child");
    await deleteButton.blur();
    await deleteButton.hover();
    await shot("delete-hover");
    await select.selectOption("true_false");
    await page.getByText(text.cardCountOf(1, 6), { exact: true }).waitFor();
    await shot("type-select");
  },
  // Opens each Card of the example Deck in its preview, then deletes the last one from its preview.
  preview: async (page, shot) => {
    const text = uiText.en;
    await uploadExampleDeck(page);
    await goTo(page, text.cards);
    await page.getByText(text.cardCountOf(6, 6), { exact: true }).waitFor();
    const rows = page.getByRole("listitem");
    const dialog = page.getByRole("dialog", { name: text.cardPreview, exact: true });
    for (let i = 0; i < 6; i++) {
      await rows.nth(i).locator(".library-card-open").click();
      const label = await dialog.locator(".type-label").textContent();
      const type = Object.entries(text.cardTypes).find(([, name]) => name === label)?.[0];
      if (type === undefined) throw new Error(`preview flow: no Card type is named ${label}`);
      await shot(type.replaceAll("_", "-"));
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
    }
    await rows.nth(5).locator(".library-card-open").click();
    await dialog.getByRole("button", { name: text.delete, exact: true }).click();
    await page.getByText(text.cardCountOf(5, 5), { exact: true }).waitFor();
    await page.getByText(text.cardDeleted, { exact: true }).waitFor();
    await shot("deleted");
  },
  // Opens the Card editor empty, saves it to show the field errors, creates a cloze and a true_false Card, then edits the true_false Card and shoots the preview with its notice, fills a formula Card with every field for the formula shot, scrolled to Formula, and switches it to numeric for the numeric shot, scrolled to Answer, then to multiple_choice with three options and German texts for the multiple-choice shot, scrolled to Options after a check that the option rows fit.
  editor: async (page, shot) => {
    const text = uiText.en;
    await goTo(page, text.cards);
    await page.getByRole("button", { name: text.createCard, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: text.createCard, exact: true });
    await dialog.waitFor();
    await shot("empty");
    await dialog.getByRole("button", { name: text.createCard, exact: true }).click();
    await dialog.getByText(text.fieldEmpty).first().waitFor();
    await shot("errors");
    const fillShared = async () => {
      await dialog
        .getByLabel(text.domainTags, { exact: true })
        .fill("Machine Learning, Statistics");
      await dialog.getByLabel(text.topicTags, { exact: true }).fill("Decision Tree");
      await dialog.getByLabel(text.lesson, { exact: true }).fill("lesson-04");
    };
    await dialog.getByLabel(text.type, { exact: true }).selectOption("cloze");
    await dialog.getByLabel(text.text, { exact: true }).fill("A leaf predicts the {{mean}}.");
    await dialog
      .getByLabel(text.inGerman(text.text), { exact: true })
      .fill("Ein Blatt sagt den {{Mittelwert}} voraus.");
    await fillShared();
    await shot("cloze");
    await dialog.getByRole("button", { name: text.createCard, exact: true }).click();
    await page.getByText(text.cardSaved, { exact: true }).waitFor();
    await shot("saved");
    await page.getByRole("button", { name: text.close, exact: true }).click();
    await page.getByRole("button", { name: text.createCard, exact: true }).click();
    await dialog.getByLabel(text.type, { exact: true }).selectOption("true_false");
    await dialog.getByLabel(text.statement, { exact: true }).fill("A leaf is a node.");
    await dialog.getByLabel(text.answer, { exact: true }).selectOption("false");
    await fillShared();
    await shot("true-false");
    await dialog.getByRole("button", { name: text.createCard, exact: true }).click();
    await page.getByRole("button", { name: text.close, exact: true }).click();
    await page.getByText(text.cardCountOf(2, 2), { exact: true }).waitFor();
    await page.getByRole("listitem").first().locator(".library-card-open").click();
    await page
      .getByRole("dialog", { name: text.cardPreview, exact: true })
      .getByRole("button", { name: text.edit, exact: true })
      .click();
    const edit = page.getByRole("dialog", { name: text.editCard, exact: true });
    await edit.waitFor();
    await shot("edit");
    await edit.getByLabel(text.statement, { exact: true }).fill("A leaf is not a node.");
    await edit.getByRole("button", { name: text.saveChanges, exact: true }).click();
    await page.getByText(text.cardSaved, { exact: true }).waitFor();
    await page.getByText(text.cardIdAndVersion("a-leaf-is-a-node", 2)).waitFor();
    await shot("edited");
    await page.getByRole("button", { name: text.close, exact: true }).click();
    await page.getByRole("button", { name: text.createCard, exact: true }).click();
    await dialog.getByLabel(text.type, { exact: true }).selectOption("formula");
    await dialog.getByLabel(text.name, { exact: true }).fill("Vector norm");
    await dialog
      .getByLabel(text.wordFormula, { exact: true })
      .fill("The root of the summed squares.");
    await dialog.getByLabel(text.readAloud, { exact: true }).fill("norm of x");
    await dialog.getByLabel(text.exampleLabel, { exact: true }).fill("|(3, 4)| = 5");
    await dialog.getByLabel(text.formula, { exact: true }).fill("|x| = √(x₁² + x₂²)");
    await dialog.getByLabel(text.latex, { exact: true }).fill("\\lVert x \\rVert");
    await dialog.getByLabel(text.inGerman(text.name), { exact: true }).fill("Vektornorm");
    await dialog
      .getByLabel(text.inGerman(text.wordFormula), { exact: true })
      .fill("Die Wurzel der summierten Quadrate.");
    await dialog.getByLabel(text.inGerman(text.readAloud), { exact: true }).fill("Norm von x");
    await dialog
      .getByLabel(text.inGerman(text.exampleLabel), { exact: true })
      .fill("|(3, 4)| ist 5");
    await fillShared();
    await dialog.getByLabel(text.formula, { exact: true }).scrollIntoViewIfNeeded();
    await shot("formula");
    await dialog.getByLabel(text.type, { exact: true }).selectOption("numeric");
    await dialog.getByLabel(text.question, { exact: true }).fill("How fast does a body fall?");
    await dialog.getByLabel(text.answer, { exact: true }).fill("9.81");
    await dialog.getByLabel(text.allowedError, { exact: true }).fill("0.01");
    await dialog.getByLabel(text.unit, { exact: true }).fill("m/s²");
    await dialog
      .getByLabel(text.inGerman(text.question), { exact: true })
      .fill("Wie schnell fällt ein Körper?");
    await dialog.getByLabel(text.answer, { exact: true }).scrollIntoViewIfNeeded();
    await shot("numeric");
    await dialog.getByLabel(text.type, { exact: true }).selectOption("multiple_choice");
    await dialog.getByLabel(text.question, { exact: true }).fill("Which node predicts?");
    await dialog
      .getByLabel(text.inGerman(text.question), { exact: true })
      .fill("Welcher Knoten sagt voraus?");
    await dialog.getByLabel(text.explanation, { exact: true }).fill("A leaf predicts the mean.");
    await dialog
      .getByLabel(text.inGerman(text.explanation), { exact: true })
      .fill("Ein Blatt sagt den Mittelwert voraus.");
    const german = ["Die Wurzel", "Ein Split", "Ein Blatt"];
    const english = ["The root", "A split", "A leaf"];
    for (const [i, option] of english.entries()) {
      if (i === 2) await dialog.getByRole("button", { name: text.addOption, exact: true }).click();
      await dialog.getByLabel(text.option(i + 1), { exact: true }).fill(option);
      await dialog.getByLabel(text.inGerman(text.option(i + 1)), { exact: true }).fill(german[i]);
    }
    await dialog.getByLabel(text.rightOption(2), { exact: true }).check();
    await dialog.getByText(text.options, { exact: true }).scrollIntoViewIfNeeded();
    // Every option row must sit inside its box, and the dialog must not scroll sideways.
    const rows = dialog.locator(".option-row");
    if ((await rows.count()) === 0) throw new Error("editor flow: no option rows found");
    const overflow = await dialog.evaluate((element) => {
      const sideways = element.scrollWidth > element.clientWidth;
      const wide = [...element.querySelectorAll<HTMLElement>(".option-row")].filter(
        (row) => row.scrollWidth > row.clientWidth,
      ).length;
      return { sideways, wide };
    });
    if (overflow.sideways || overflow.wide > 0) {
      throw new Error(
        `editor flow: option rows overflow (dialog scrolls sideways: ${overflow.sideways}, rows wider than their box: ${overflow.wide})`,
      );
    }
    await shot("multiple-choice");
  },
  // Uploads 1,000 Cards, checks that only a few rows are in the DOM, then shoots the top, the middle, Tab through rows and the end.
  windowed: async (page, shot) => {
    const text = uiText.en;
    const deck = JSON.parse(await readFile(exampleDeck, "utf8"));
    const cards = Array.from({ length: 1000 }, (_, i) => ({
      ...deck.cards[0],
      // Padded, because the Cards are listed in the order of their IDs as text.
      id: `bulk.card-${String(i + 1).padStart(4, "0")}`,
    }));
    await goTo(page, text.cards, text);
    await page.getByLabel(text.uploadDeck, { exact: true }).setInputFiles({
      name: "bulk.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ cards })),
    });
    await page.getByText(text.cardCountOf(1000, 1000), { exact: true }).waitFor();
    await shot("top");
    const rows = page.getByRole("listitem");
    if ((await rows.count()) > 12) throw new Error("windowed flow: too many rows in the DOM");
    const box = page.locator(".virtual-list");
    await box.evaluate((element) => {
      element.scrollTop = (element.scrollHeight - element.clientHeight) / 2;
    });
    await rows.nth(4).waitFor();
    await shot("middle");
    // Each row has two buttons, so 16 Tab presses move focus 8 rows on.
    const first = rows.nth(4).locator(".library-card-open");
    await first.focus();
    const startId = await rows.nth(4).getAttribute("data-card-id");
    for (let i = 0; i < 16; i++) {
      await page.keyboard.press("Tab");
      // The browser scrolls the focused button into view and the list renders the next rows a frame later.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
    }
    const focusedId = await page.evaluate(
      () => document.activeElement?.closest("li")?.getAttribute("data-card-id") ?? null,
    );
    const place = (id: string | null) => Number(id?.replace("bulk.card-", ""));
    if (place(focusedId) !== place(startId) + 8) {
      throw new Error(`windowed flow: Tab went from ${startId} to ${focusedId}, not 8 rows on`);
    }
    // Focus also scrolled the page; a full-page shot would paint the sticky header over the list.
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot("focus");
    await box.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await page.getByText("bulk.card-1000", { exact: true }).waitFor();
    await shot("end");
  },
  answer: answerEveryCard,
  // The answer flow with the right and wrong answers swapped, so every Card type shows both.
  "answer-wrong": async (page, shot) => answerEveryCard(page, shot, uiText.en, true),
  // Picks Deutsch on Settings, answers every Card, then shows the start page and Statistics; Cards without a German field show it in English.
  german: async (page, shot) => {
    await goTo(page, uiText.en.settings);
    // Not exact: the label's name includes the option names.
    await page.getByLabel(uiText.en.language).selectOption("de");
    await page.getByRole("heading", { name: uiText.de.settings, exact: true }).waitFor();
    await shot("settings");
    await goTo(page, uiText.de.home, uiText.de);
    await shot("empty-start-page");
    await answerEveryCard(page, shot, uiText.de);
    await page.getByRole("button", { name: uiText.de.done, exact: true }).click();
    await page
      .getByRole("main")
      .getByRole("button", { name: uiText.de.statistics, exact: true })
      .waitFor();
    await shot("start-page");
    await openStatistics(page, uiText.de);
    await shot("statistics");
    await checkStatisticsFits(page, "german");
  },
  // Answers every Card without shots, then opens Statistics.
  statistics: async (page, shot) => {
    await answerEveryCard(page, async () => {});
    await page.getByRole("button", { name: uiText.en.done, exact: true }).click();
    await openStatistics(page, uiText.en);
    await shot("statistics");
    await checkStatisticsFits(page, "statistics");
    await shot("scrolled");
  },
  "statistics-long": (page, shot) => showLongStatistics(page, shot, "statistics-long"),
};

const [flowName, folder, widthArgument = "1280"] = process.argv.slice(2);
const width = Number(widthArgument);
const flow = flowName === undefined ? undefined : flows[flowName];
if (flowName === undefined || flow === undefined || folder === undefined || !(width > 0)) {
  console.error("Usage: pnpm screenshot <flow> <folder> [width]");
  console.error(`Flows: ${Object.keys(flows).join(", ")}`);
  process.exit(1);
}

await mkdir(folder, { recursive: true });
await build({ root, logLevel: "warn" });
const server = await preview({ root });
const browser = await chromium.launch();
try {
  const url = server.resolvedUrls?.local[0];
  if (url === undefined) throw new Error("vite preview has no local URL");
  // The flows start in English, whatever the language of the machine.
  const page = await browser.newPage({ locale: "en-US", viewport: { width, height: 720 } });
  await page.goto(url);
  await requireInter(page);
  await flow(page, async (name) => {
    // Buttons fade between states; a shot taken mid-fade shows a colour no state has.
    const path = resolve(folder, `${flowName}-${name}.png`);
    await page.screenshot({ path, fullPage: true, animations: "disabled" });
    // Says which files to open, so each shot gets looked at.
    console.log(path);
  });
} finally {
  await browser.close();
  await server.close();
}
