import { NO_PROXY_SETTING, type ProxySetting, proxyEnvOf } from "@shared/proxy";

/**
 * The proxy this process is set to (docs/proxy.md). `hostEnv` reads it for
 * every program the app starts, so it is one value for the whole process:
 * `ProxyService` is its one writer.
 */
let active: ProxySetting = NO_PROXY_SETTING;

export function setActiveProxy(setting: ProxySetting): void {
  active = setting;
}

export function activeProxy(): ProxySetting {
  return active;
}

/** The proxy variables a child program gets; none while no proxy is set, so inherited ones pass as before. */
export function activeProxyEnv(): Record<string, string> {
  return proxyEnvOf(active);
}
