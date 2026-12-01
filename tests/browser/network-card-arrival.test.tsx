import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fakeBridge } from "./bridge";
import { freshHome } from "./freshHome";
import { openSize, openWindow } from "./window";

// Intent (issue #254): the first mate's proxy card opens Settings → General → Network "with the
// fields filled in"; the saved setting that loads after the section mounts must not overwrite them.
test("Network opened from the first mate's card keeps the card's values when the saved setting loads after", async () => {
  await openSize();
  let answered = 0;
  let loaded = () => {};
  const saved = new Promise<void>((resolve) => {
    loaded = resolve;
  });
  const bridge = fakeBridge({
    ...freshHome(),
    "inf:network:proxy:get": async () => {
      await saved;
      answered += 1;
      return { address: "http://127.0.0.1:1111", skip: ["old.example"] };
    },
  });
  await openWindow(bridge);
  const { useShellStore } = await import("../../src/renderer/src/app/store");
  useShellStore.setState({
    settingsSection: "general",
    settingsItem: {
      section: "general",
      item: "network?address=http%3A%2F%2F127.0.0.1%3A7890&skip=github.com",
    },
  });
  await userEvent.click(page.getByRole("button", { name: "Settings", exact: true }));
  const address = page.getByRole("textbox", { name: "Proxy address" });
  await expect.element(address).toBeVisible();

  loaded();
  await expect.poll(() => answered).toBeGreaterThan(0);
  // Two frames let the answered read reach the section's state before the fields are read.
  await new Promise((frame) => requestAnimationFrame(() => requestAnimationFrame(frame)));
  await expect.element(address).toHaveValue("http://127.0.0.1:7890");
  await expect
    .element(page.getByRole("textbox", { name: "Skip the proxy for" }))
    .toHaveValue("github.com");
  expect(useShellStore.getState().settingsItem).toBeNull();
  expect([...new Set(bridge.unanswered)]).toEqual([]);
});
