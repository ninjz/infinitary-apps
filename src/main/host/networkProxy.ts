import { chromiumBypassRules, type ProxySetting } from "@shared/proxy";

/**
 * What the host's own network session is told for the captain's proxy
 * (docs/proxy.md): fixed servers and the bypass rules with an address, the
 * system's own choice without one, so the session reads as it always has.
 */
export type SessionProxyConfig =
  | { mode: "system" }
  | { mode: "fixed_servers"; proxyRules: string; proxyBypassRules: string };

export function sessionProxyConfig(setting: ProxySetting): SessionProxyConfig {
  return setting.address === ""
    ? { mode: "system" }
    : {
        mode: "fixed_servers",
        proxyRules: setting.address,
        proxyBypassRules: chromiumBypassRules(setting.skip),
      };
}
