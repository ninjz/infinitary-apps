import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { type AddressInfo, connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer as createTlsServer } from "node:tls";
import { expect, test } from "@playwright/test";
import * as m from "../../src/shared/i18n/messages.generated";
import { collectorTlsFixture } from "../helpers/collectorTlsFixture";
import { launchApp } from "./launch";
import { heroShot } from "./pictures";
import { settingsSection } from "./settings";
import { pressKey } from "./windowKeys";

/**
 * The Network row (docs/proxy.md; the keyboard rule, docs/keyboard.md "A new
 * feature"): the captain types a proxy address and a skip list, Check reaches
 * a local proxy that first refuses the connection and says so, then tunnels to a
 * local provider and says it reached it, Save keeps both where
 * the core reads them, and an address the setting does not take is refused with
 * the reason and keeps what was saved. Everything runs from the keyboard.
 */

test("the Network row checks and saves a proxy from the keyboard", async () => {
  // Check's TLS handshake needs a certificate for the provider's name that the app trusts: a test
  // authority the app is started with, behind a proxy that tunnels to a local server.
  const target = "api.anthropic.com";
  const certDir = mkdtempSync(join(tmpdir(), "proxy-check-"));
  const tls = collectorTlsFixture(certDir, target);
  const provider = createTlsServer({ cert: tls.serverCert, key: tls.serverKey }, (socket) =>
    socket.end(),
  );
  await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
  let tunnel = false;
  const proxy = createServer();
  proxy.on("connect", (_request, socket) => {
    if (!tunnel) {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    const onward = connect((provider.address() as AddressInfo).port, "127.0.0.1", () => {
      socket.write("HTTP/1.1 200 Connection established\r\n\r\n");
      socket.pipe(onward);
      onward.pipe(socket);
    });
    onward.on("error", () => socket.destroy());
    socket.on("error", () => onward.destroy());
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const address = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
  const launched = await launchApp({ env: { NODE_EXTRA_CA_CERTS: tls.caPath } });
  try {
    const { app, page } = launched;
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "General", exact: true }).click();
    const section = settingsSection(page, "general").locator("[data-network-section]");
    const addressField = section.getByLabel(m.networkProxyAddressLabel(), { exact: true });
    const skipField = section.getByLabel(m.networkProxySkipLabel(), { exact: true });
    const status = section.locator("[data-proxy-status]");
    const saved = () => page.evaluate(() => window.infinitary.settings.getProxy());

    await section.scrollIntoViewIfNeeded();
    await test.step("nothing is set at first", async () => {
      await expect(addressField).toHaveValue("");
      expect(await saved()).toEqual({ address: "", skip: [] });
    });

    await test.step("Check reports the proxy's refusal and saves nothing", async () => {
      await addressField.fill(address);
      const check = section.getByRole("button", { name: m.networkProxyCheck(), exact: true });
      await pressKey(check, "Enter");
      await expect(status).toContainText(
        m.networkCheckRefused({ target: "api.anthropic.com", status: "403" }),
      );
      expect(await saved()).toEqual({ address: "", skip: [] });
    });

    await test.step("Check reports reaching the provider once the proxy tunnels to it", async () => {
      tunnel = true;
      const check = section.getByRole("button", { name: m.networkProxyCheck(), exact: true });
      await pressKey(check, "Enter");
      await expect(status).toContainText(m.networkCheckReached({ target }));
      expect(await saved()).toEqual({ address: "", skip: [] });
    });

    await test.step("an address SOCKS would need is refused with the reason", async () => {
      await addressField.fill("socks5://127.0.0.1:1080");
      await pressKey(
        section.getByRole("button", { name: m.networkProxySave(), exact: true }),
        "Enter",
      );
      await expect(status).toContainText(m.networkErrSocks());
      expect(await saved()).toEqual({ address: "", skip: [] });
    });

    await test.step("Save keeps the address and the skip list, and clearing it connects directly", async () => {
      await addressField.fill(address);
      await skipField.fill("GitHub.com, .corp.example");
      const save = section.getByRole("button", { name: m.networkProxySave(), exact: true });
      await pressKey(save, "Enter");
      await expect(status).toContainText(m.networkProxySaved());
      await expect.poll(saved).toEqual({ address, skip: ["github.com", ".corp.example"] });
      await section.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await heroShot(app, page, { region: section, name: "network-proxy" });
      await addressField.fill("");
      await pressKey(save, "Enter");
      await expect(status).toContainText(m.networkProxyCleared());
      await expect.poll(saved).toEqual({ address: "", skip: ["github.com", ".corp.example"] });
    });
  } finally {
    await launched.close();
    await new Promise((resolve) => proxy.close(resolve));
    await new Promise((resolve) => provider.close(resolve));
    rmSync(certDir, { recursive: true, force: true });
  }
});
