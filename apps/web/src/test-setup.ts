import "fake-indexeddb/auto";
import { cleanup } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach } from "vitest";
import tokensCss from "./tokens.css?raw";

// The Card list and the Statistics tables read their row heights from the tokens, as in the browser: 104 px and 56 px.
const tokens = document.createElement("style");
tokens.textContent = tokensCss;
document.head.append(tokens);

// jsdom lays nothing out, so every clientHeight is 0 and a windowed list or table would show no row.
// Their scroll boxes get the height of --virtual-list-height (29.25rem, 468 px), as in the browser.
Object.defineProperty(HTMLElement.prototype, "clientHeight", {
  configurable: true,
  get(this: HTMLElement) {
    const windowed =
      this.classList.contains("virtual-list") || this.classList.contains("table-scroll");
    return windowed ? 468 : 0;
  },
});

// Each test starts with an empty IndexedDB.
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

// Testing Library cleans up by itself only when Vitest globals are on; they are off here.
afterEach(cleanup);
