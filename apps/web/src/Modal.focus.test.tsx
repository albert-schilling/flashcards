import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { expect, it } from "vitest";
import { Modal } from "./Modal";
import { qa } from "./test/cards.fixtures";
import { deleteAllButton, renderCardsPage, rowButton } from "./test/cards.page.helpers";

/** An Open button, then a Modal it opens with an input Name, a Done button that closes it and a disabled Later button last. */
function Opened() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && (
        <Modal title="Delete all Cards?" onClose={() => setOpen(false)}>
          <input aria-label="Name" />
          <button onClick={() => setOpen(false)}>Done</button>
          <button disabled>Later</button>
        </Modal>
      )}
    </>
  );
}

/** Renders the harness, opens its Modal with a click on Open and returns the user. */
async function openHarness() {
  const user = userEvent.setup();
  render(<Opened />);
  await user.click(screen.getByRole("button", { name: "Open" }));
  return user;
}

/** Presses Tab (or Shift+Tab) this many times and returns the name of what has focus after each press; "body" when nothing has. */
async function tabs(user: UserEvent, presses: number, shift = false): Promise<string[]> {
  const names: string[] = [];
  for (let press = 0; press < presses; press++) {
    await user.tab({ shift });
    const focused = document.activeElement!;
    names.push(
      focused === document.body
        ? "body"
        : (focused.getAttribute("aria-label") ?? focused.textContent!),
    );
  }
  return names;
}

it("Tab from the opened dialog visits Close, Name and Done, then Close again, skipping the disabled Later", async () => {
  const user = await openHarness();

  expect(await tabs(user, 4)).toEqual(["Close", "Name", "Done", "Close"]);
});

it("Shift+Tab from the opened dialog visits Done, Name and Close, then Done again", async () => {
  const user = await openHarness();

  expect(await tabs(user, 4, true)).toEqual(["Done", "Name", "Close", "Done"]);
});

it.each<[string, ReactNode]>([
  ["an input", <input aria-label="Last" />],
  ["a textarea", <textarea aria-label="Last" />],
  [
    "a select",
    <select aria-label="Last">
      <option>One</option>
    </select>,
  ],
  ["a link", <a href="#top">Last</a>],
  ["an element with tabindex 0", <div role="group" tabIndex={0} aria-label="Last" />],
])("Tab and Shift+Tab wrap when the Modal ends with %s", async (_, last) => {
  const user = userEvent.setup();
  render(
    <Modal title="Delete all Cards?" onClose={() => {}}>
      {last}
    </Modal>,
  );

  expect(await tabs(user, 3)).toEqual(["Close", "Last", "Close"]);
  expect(await tabs(user, 1, true)).toEqual(["Last"]);
});

it.each<[string, ReactNode]>([
  ["a disabled input", <input aria-label="Later" disabled />],
  ["a disabled select", <select aria-label="Later" disabled />],
  ["a disabled textarea", <textarea aria-label="Later" disabled />],
  ["a link without href", <a>Later</a>],
  ["an element with tabindex -1", <div tabIndex={-1}>Later</div>],
])("Tab wraps past %s at the end of the Modal", async (_, later) => {
  const user = userEvent.setup();
  render(
    <Modal title="Delete all Cards?" onClose={() => {}}>
      <button>Done</button>
      {later}
    </Modal>,
  );

  expect(await tabs(user, 3)).toEqual(["Close", "Done", "Close"]);
});

it.each<[string, (user: UserEvent) => Promise<void>]>([
  ["Close", (user) => user.click(screen.getByRole("button", { name: "Close" }))],
  ["Escape", (user) => user.keyboard("{Escape}")],
  [
    "a mouse-down on the backdrop",
    async () => {
      // The backdrop is the dialog's parent; it has no role to query by. A cancelled mouse-down
      // keeps the browser from moving focus to the body after the Modal has returned it.
      expect(fireEvent.mouseDown(screen.getByRole("dialog").parentElement!)).toBe(false);
    },
  ],
  ["an action (Done)", (user) => user.click(screen.getByRole("button", { name: "Done" }))],
])("%s closes the Modal and returns focus to Open", async (_, close) => {
  const user = await openHarness();

  await close(user);

  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open" }));
});

it("Delete all Cards opened with the keyboard keeps Tab inside its Modal, and Escape returns focus to it", async () => {
  const user = userEvent.setup();
  renderCardsPage([qa("a", 1)]);
  deleteAllButton().focus();

  await user.keyboard("{Enter}");
  const dialog = screen.getByRole("dialog", { name: "Delete all Cards?" });

  expect(await tabs(user, 4)).toEqual(["Close", "Cancel", "Delete all Cards", "Close"]);
  expect(dialog.contains(document.activeElement)).toBe(true);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(deleteAllButton());
});

it("Edit in the preview, then Escape in the Card editor, returns focus to the row button", async () => {
  const user = userEvent.setup();
  renderCardsPage([qa("a", 1)]);
  await user.click(rowButton("a"));

  const preview = within(screen.getByRole("dialog", { name: "Card preview" }));
  await user.click(preview.getByRole("button", { name: "Edit" }));
  expect(screen.getByRole("dialog", { name: "Edit Card" })).toBeTruthy();
  await user.keyboard("{Escape}");

  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(rowButton("a"));
});

it("Edit, then Save changes, reopens the preview; Escape there returns focus to the row button", async () => {
  const user = userEvent.setup();
  renderCardsPage([qa("a", 1)]);
  await user.click(rowButton("a"));
  const preview = within(screen.getByRole("dialog", { name: "Card preview" }));
  await user.click(preview.getByRole("button", { name: "Edit" }));
  const editor = within(screen.getByRole("dialog", { name: "Edit Card" }));

  await user.click(editor.getByRole("button", { name: "Save changes" }));
  await screen.findByRole("dialog", { name: "Card preview" });
  await user.keyboard("{Escape}");

  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(rowButton("a"));
});
