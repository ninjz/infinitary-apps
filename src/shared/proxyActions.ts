import { z } from "zod";
import type { ActionLine } from "./actions";
import * as m from "./i18n/messages.generated";
import { type ProxySetting, parseProxySetting } from "./proxy";

/**
 * The proxy setting's line of the action catalog (docs/proxy.md), kept beside
 * the setting so the catalog file stays under its size line.
 */
export const proxyLines = {
  // The captain's proxy for this computer (docs/proxy.md): the first mate only
  // offers the app's own card, which opens Settings → General → Network with
  // the address filled in; only the captain's Save there keeps it.
  "proxy-set": {
    area: "general",
    tier: "hands",
    handover: "settings",
    change: "inf:network:proxy:set",
    current: "inf:network:proxy:get",
    value: z.strictObject({
      address: z.string().max(2_048),
      skip: z.string().max(20_000).optional(),
    }),
    // i18n-exempt: served to the first mate, a model, never shown
    line: "Offer to send Infinitary's requests through a proxy the captain runs on this computer or their network, when they ask for one or a crewmate's report shows a connection blocked: app_change puts up the app's own card, and only the captain's Save in Settings → General → Network keeps it. Pass address: an http:// or https:// proxy such as http://127.0.0.1:7890 (never SOCKS, never one that needs a user name or password), or an empty string to go back to connecting directly. Pass skip: names, separated by commas, that always connect directly. This computer and private networks always do. A crewmate already running keeps its old connection until it starts again.",
    toRequest: (v) => [String(v.address), String(v.skip ?? "")],
    readValue: (c) => ({
      address: (c as ProxySetting).address,
      skip: (c as ProxySetting).skip,
    }),
    done: (v) =>
      // i18n-exempt: a feed line the host files, read as an English fact
      String(v.address) === "" ? "proxy off" : `proxy set to ${String(v.address)}`,
    offer: (v, c) => {
      const checked = parseProxySetting(String(v.address), String(v.skip ?? ""));
      if (!checked.ok) throw new Error(checked.text);
      const { address, skip } = checked.setting;
      const now = c as ProxySetting | null;
      if (now && now.address === address && now.skip.join(",") === skip.join(","))
        throw new Error("That proxy is already set.");
      return {
        cardId: "app-proxy",
        title: address === "" ? m.networkOfferOffTitle() : m.networkOfferTitle({ address }),
        paragraphs: [
          address === "" ? m.networkOfferOffBody() : m.networkOfferBody({ address }),
          m.networkOfferNote(),
        ],
        label: m.networkOfferOpen(),
        decline: m.networkOfferDecline(),
        arrival: {
          section: "general",
          item: `network?address=${encodeURIComponent(address)}&skip=${encodeURIComponent(skip.join(", "))}`,
        },
      };
    },
  },
} as const satisfies Record<string, ActionLine>;
