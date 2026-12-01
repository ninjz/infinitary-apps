import { describe, expect, it } from "vitest";
import { sessionProxyConfig } from "./networkProxy";

// Intent (issue #254, "Host"): fixed servers with bypass rules when set, the system's own mode when empty.
describe("sessionProxyConfig", () => {
  it("leaves the session on the system's choice while no proxy is set", () => {
    expect(sessionProxyConfig({ address: "", skip: [] })).toEqual({ mode: "system" });
  });

  it("fixes the servers and bypasses private ranges and the person's list", () => {
    const config = sessionProxyConfig({
      address: "http://127.0.0.1:7890",
      skip: [".corp.example"],
    });
    expect(config).toMatchObject({ mode: "fixed_servers", proxyRules: "http://127.0.0.1:7890" });
    if (config.mode === "fixed_servers") {
      expect(config.proxyBypassRules.split(",")).toEqual(
        expect.arrayContaining(["10.0.0.0/8", "*.corp.example"]),
      );
    }
  });
});
