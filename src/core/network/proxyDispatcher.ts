import { skipsProxy } from "@shared/proxy";
import { Dispatcher, ProxyAgent } from "undici";

/**
 * The fetch dispatcher that sends a request through the proxy unless its
 * host is one that always connects directly or the person's list skips it.
 * undici's own env proxy agent cannot say "every private address" in its
 * bypass list, so the choice is made here, per request.
 *
 * Both halves are undici agents from the one undici the app installs: fetch
 * and its dispatcher must come from the same copy (docs/proxy.md).
 */
export class ProxyRouter extends Dispatcher {
  private readonly proxied: ProxyAgent;

  constructor(
    address: string,
    private readonly skip: readonly string[],
    private readonly direct: Dispatcher,
  ) {
    super();
    this.proxied = new ProxyAgent({ uri: address });
  }

  dispatch(options: Dispatcher.DispatchOptions, handler: Dispatcher.DispatchHandler): boolean {
    const target = options.origin ? new URL(options.origin.toString()).hostname : "";
    const via = skipsProxy(target, this.skip) ? this.direct : this.proxied;
    return via.dispatch(options, handler);
  }

  /** Closes the proxied half only: the direct half is the process's own and stays. */
  async close(): Promise<void> {
    await this.proxied.close();
  }

  async destroy(): Promise<void> {
    await this.proxied.destroy();
  }
}
