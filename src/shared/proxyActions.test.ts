import { describe, expect, it } from "vitest";
import { ACTIONS } from "./actions";

// Intent (issue #254): the first mate only offers the app's own card for a proxy; the captain's Save in Settings keeps it.
describe("the proxy-set line", () => {
  const line = ACTIONS["proxy-set"];

  it("is a hands line that offers a card and writes nothing itself", () => {
    expect(line.tier).toBe("hands");
    const card = line.offer?.(
      { address: "127.0.0.1:7890", skip: "GitHub.com" },
      { address: "", skip: [] },
      {
        platform: "darwin",
      },
    );
    expect(card).toMatchObject({
      cardId: "app-proxy",
      arrival: {
        section: "general",
        item: "network?address=http%3A%2F%2F127.0.0.1%3A7890&skip=github.com",
      },
    });
    expect(card?.title).toContain("http://127.0.0.1:7890");
  });

  it("offers going back to a direct connection from a set proxy", () => {
    const card = line.offer?.(
      { address: "" },
      { address: "http://127.0.0.1:7890", skip: [] },
      {
        platform: "darwin",
      },
    );
    expect(card?.arrival).toMatchObject({ section: "general" });
  });

  it("refuses SOCKS, credentials and a proxy already set", () => {
    const none = { address: "", skip: [] };
    expect(() =>
      line.offer?.({ address: "socks5://127.0.0.1:1080" }, none, { platform: "darwin" }),
    ).toThrow();
    expect(() =>
      line.offer?.({ address: "http://u:p@proxy.example:8080" }, none, { platform: "darwin" }),
    ).toThrow();
    expect(() =>
      line.offer?.(
        { address: "http://proxy.example:8080" },
        { address: "http://proxy.example:8080", skip: [] },
        {
          platform: "darwin",
        },
      ),
    ).toThrow("already set");
  });
});
