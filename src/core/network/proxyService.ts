import {
  type ProxyChange,
  type ProxyCheck,
  type ProxySetting,
  parseProxyAddress,
  parseProxySetting,
} from "@shared/proxy";
import * as undici from "undici";
import { checkProxy } from "./proxyCheck";
import { ProxyRouter } from "./proxyDispatcher";
import { setActiveProxy } from "./proxyState";

/**
 * The proxy setting's one writer (docs/proxy.md). Saving it changes the three
 * routes that read it at once: the process's fetch dispatcher, the variables
 * `hostEnv` hands every program the app starts, and the host's own network
 * session. A program already running keeps the environment it started with.
 */

/** Where the first mate's provider can be reached; the Check connects here and sends no sign-in. */
export const CHECK_TARGET = "api.anthropic.com";

export type ProxyStore = {
  getProxy(): ProxySetting;
  setProxy(setting: ProxySetting): void;
};

export type ProxyServiceDeps = {
  /** The host's own network sessions (the window's and the updater's); absent where the host has none. */
  applyHost?: (setting: ProxySetting) => void | Promise<void>;
  /** Told after a save, so the first mate's idle client starts again with the new environment. */
  changed?: (setting: ProxySetting) => void;
};

export class ProxyService {
  private direct: undici.Dispatcher | undefined;
  private installed: ProxyRouter | undefined;
  private original: undici.Dispatcher | undefined;
  private installedGlobals = false;

  constructor(
    private readonly store: ProxyStore,
    private readonly deps: ProxyServiceDeps = {},
  ) {}

  /** Puts the saved setting to work at start. */
  start(): void {
    this.apply(this.store.getProxy());
  }

  get(): ProxySetting {
    return this.store.getProxy();
  }

  /** Checks and saves the two fields as typed; the answer says what was kept, or why nothing was. */
  save(address: string, skip: string): ProxyChange {
    const checked = parseProxySetting(address, skip);
    if (!checked.ok) return checked;
    const before = this.store.getProxy();
    this.store.setProxy(checked.setting);
    this.apply(checked.setting);
    if (JSON.stringify(before) !== JSON.stringify(checked.setting)) {
      this.deps.changed?.(checked.setting);
    }
    return checked;
  }

  /** Connects once through the address as typed, saved or not. */
  async check(address: string): Promise<ProxyCheck> {
    const checked = parseProxyAddress(address);
    if (!checked.ok) return { outcome: "refused", text: checked.text };
    return checkProxy(checked.address, CHECK_TARGET);
  }

  private apply(setting: ProxySetting): void {
    setActiveProxy(setting);
    const previous = this.installed;
    if (setting.address === "") {
      if (this.original) undici.setGlobalDispatcher(this.original);
      this.installed = undefined;
    } else {
      this.original ??= undici.getGlobalDispatcher();
      this.direct ??= new undici.Agent();
      this.installed = new ProxyRouter(setting.address, setting.skip, this.direct);
      undici.setGlobalDispatcher(this.installed);
      // Node's own fetch is a different copy of undici than the dispatcher
      // above; Pi keeps the two on one copy the same way (`configureHttpDispatcher`).
      if (!this.installedGlobals) {
        (undici as { install?: () => void }).install?.();
        this.installedGlobals = true;
      }
    }
    // A request already in flight finishes on the dispatcher it started on.
    void previous?.close().catch(() => undefined);
    void Promise.resolve(this.deps.applyHost?.(setting)).catch(() => undefined);
  }
}
