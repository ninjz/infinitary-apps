import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fakeHost, quotaFixture } from "../../tests/helpers/bootedCore";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { hostEnv } from "./hostEnv";
import { type Core, startCore } from "./index";
import { catalogRefreshesSettled } from "./pi/modelRuntime";

vi.mock("./utilityQos", async (importOriginal) =>
  (await import("../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

// Intent (issue #254): the Network row's three channels through the real core: a saved proxy is kept, reaches
// the programs the app starts and the host's session, and an address the setting does not take is refused.
describe("the proxy setting through the real core", () => {
  let dir: string;
  let core: Core;
  let shell: ReturnType<typeof fakeHost>;
  const applied: { address: string }[] = [];

  beforeAll(async () => {
    dir = scratchDir("infinitary-core-proxy-");
    process.env.PI_OFFLINE = "1";
    quotaFixture("infinitary-core-proxy-quota-", []);
    shell = fakeHost(dir);
    shell.host.applyNetworkProxy = (setting) => {
      applied.push(setting);
    };
    core = await startCore(shell.host);
  }, 60_000);

  afterAll(async () => {
    await core.dispatch("inf:network:proxy:set", ["", ""]);
    await core.dispose();
    await core.services.workspace.poolSettled();
    await core.services.workspace.deletionsSettled();
    await catalogRefreshesSettled();
    rmSync(dir, { recursive: true, force: true });
    delete process.env.INFINITARY_QUOTA_FIXTURE_DIR;
  });

  it("starts with no proxy", async () => {
    expect(await core.dispatch("inf:network:proxy:get", [])).toEqual({ address: "", skip: [] });
    expect(hostEnv().HTTPS_PROXY).toBe(process.env.HTTPS_PROXY);
  });

  it("keeps a saved proxy, hands it to children and to the host's session, and clears it", async () => {
    const saved = await core.dispatch("inf:network:proxy:set", ["127.0.0.1:7890", "GitHub.com"]);
    expect(saved).toEqual({
      ok: true,
      setting: { address: "http://127.0.0.1:7890", skip: ["github.com"] },
    });
    expect(await core.dispatch("inf:network:proxy:get", [])).toEqual({
      address: "http://127.0.0.1:7890",
      skip: ["github.com"],
    });
    expect(hostEnv().HTTPS_PROXY).toBe("http://127.0.0.1:7890");
    expect(applied.at(-1)).toEqual({ address: "http://127.0.0.1:7890", skip: ["github.com"] });

    await core.dispatch("inf:network:proxy:set", ["", ""]);
    expect(applied.at(-1)).toEqual({ address: "", skip: [] });
    expect(hostEnv().HTTPS_PROXY).toBe(process.env.HTTPS_PROXY);
  });

  it("refuses SOCKS and keeps what was saved", async () => {
    await core.dispatch("inf:network:proxy:set", ["http://127.0.0.1:7890", ""]);
    const refused = await core.dispatch("inf:network:proxy:set", ["socks5://127.0.0.1:1080", ""]);
    expect(refused.ok).toBe(false);
    expect((await core.dispatch("inf:network:proxy:get", [])).address).toBe(
      "http://127.0.0.1:7890",
    );
  });

  it("checks a proxy nothing listens on and says nothing answered", async () => {
    const answer = await core.dispatch("inf:network:proxy:check", ["http://127.0.0.1:9"]);
    expect(answer.outcome).toBe("no-answer");
  });
});
