import * as m from "@shared/i18n/messages.generated";
import { type ProxyCheck, parseProxySetting } from "@shared/proxy";
import { useEffect, useId, useState } from "react";
import { useShellStore } from "../app/store";
import { Button, Input } from "../design";
import { ROW_GAP, SECTION_GAP, SETTINGS_QUIET_TEXT, SectionLabel, SettingRow } from "./settingRows";

/**
 * Settings → General → Network (docs/proxy.md): the proxy this computer's
 * requests go through, the names that skip it, a Check that connects once
 * through the address as typed, and a status line. Empty means requests
 * connect directly. The first mate's card opens here with its fields filled
 * (`settingsItem` "network?address=…&skip=…"), and only Save keeps them.
 */

/** The fields a first mate card named, from its `settingsItem`; none for any other. */
export function networkArrival(item: string | undefined): { address: string; skip: string } | null {
  if (!item || !/^network(\?|$)/.test(item)) return null;
  const query = new URLSearchParams(item.split("?")[1] ?? "");
  return { address: query.get("address") ?? "", skip: query.get("skip") ?? "" };
}

export function NetworkSection() {
  const ids = useId();
  const [address, setAddress] = useState("");
  const [skip, setSkip] = useState("");
  const [saved, setSaved] = useState<{ address: string; skip: string } | null>(null);
  const [status, setStatus] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState<"save" | "check" | null>(null);
  const arrivalItem = useShellStore((s) =>
    s.settingsItem?.section === "general" ? s.settingsItem.item : undefined,
  );
  const clearSettingsItem = useShellStore((s) => s.clearSettingsItem);

  useEffect(() => {
    let live = true;
    void window.infinitary.settings.getProxy().then((setting) => {
      if (!live) return;
      const read = { address: setting.address, skip: setting.skip.join(", ") };
      setSaved(read);
      setAddress(read.address);
      setSkip(read.skip);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    // The saved setting loads first so the card's fields are not overwritten by it.
    const arrival = networkArrival(arrivalItem);
    if (!arrival || saved === null) return;
    setAddress(arrival.address);
    setSkip(arrival.skip);
    setStatus(null);
    clearSettingsItem();
  }, [arrivalItem, saved, clearSettingsItem]);

  const changed = saved === null || saved.address !== address.trim() || saved.skip !== skip.trim();

  const save = async () => {
    const checked = parseProxySetting(address, skip);
    if (!checked.ok) {
      setStatus({ text: checked.text, bad: true });
      return;
    }
    setBusy("save");
    try {
      const answer = await window.infinitary.settings.setProxy(address, skip);
      if (!answer.ok) {
        setStatus({ text: answer.text, bad: true });
        return;
      }
      const kept = { address: answer.setting.address, skip: answer.setting.skip.join(", ") };
      setSaved(kept);
      setAddress(kept.address);
      setSkip(kept.skip);
      setStatus({
        text: kept.address === "" ? m.networkProxyCleared() : m.networkProxySaved(),
        bad: false,
      });
    } catch {
      setStatus({ text: m.networkProxySaveFailed(), bad: true });
    } finally {
      setBusy(null);
    }
  };

  const check = async () => {
    setBusy("check");
    setStatus({ text: m.networkProxyChecking(), bad: false });
    try {
      const result: ProxyCheck = await window.infinitary.settings.checkProxy(address);
      setStatus({
        text: result.text,
        bad: result.outcome !== "reached" && result.outcome !== "direct",
      });
    } catch {
      setStatus({ text: m.networkProxySaveFailed(), bad: true });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div data-network-section="" style={{ marginTop: SECTION_GAP }}>
      <SectionLabel>{m.networkSectionTitle()}</SectionLabel>
      <div style={{ display: "grid", gap: ROW_GAP }}>
        <SettingRow
          id="proxy-address"
          title={m.networkProxyAddressLabel()}
          description={m.networkProxyAddressHint()}
          detail={
            <div style={{ display: "grid", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
              <label
                htmlFor={`${ids}-address`}
                style={{ fontSize: "var(--text-sm)", color: SETTINGS_QUIET_TEXT }}
              >
                {m.networkProxyAddressLabel()}
              </label>
              <Input
                mono
                id={`${ids}-address`}
                value={address}
                // i18n-exempt: a sample proxy address, a code sample
                placeholder="http://127.0.0.1:7890"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(event) => setAddress(event.target.value)}
              />
              <label
                htmlFor={`${ids}-skip`}
                style={{ fontSize: "var(--text-sm)", color: SETTINGS_QUIET_TEXT }}
              >
                {m.networkProxySkipLabel()}
              </label>
              <Input
                mono
                id={`${ids}-skip`}
                value={skip}
                // i18n-exempt: sample host names, a code sample
                placeholder="github.com, .corp.example"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(event) => setSkip(event.target.value)}
              />
              <div style={{ fontSize: "var(--text-sm)", color: SETTINGS_QUIET_TEXT }}>
                {m.networkProxySkipHint()}
              </div>
              <div
                data-proxy-status=""
                role="status"
                style={{
                  minHeight: "1lh",
                  fontSize: "var(--text-sm)",
                  color: status?.bad ? "var(--danger)" : "var(--fg-2)",
                  overflowWrap: "anywhere",
                }}
              >
                {status?.text ?? ""}
              </div>
            </div>
          }
          control={
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <Button
                variant="ghost"
                size="sm"
                onClick={check}
                pending={busy === "check" ? true : undefined}
                pendingLabel={m.networkProxyChecking()}
              >
                {m.networkProxyCheck()}
              </Button>
              <Button
                size="sm"
                onClick={save}
                disabled={!changed || busy !== null}
                pending={busy === "save" ? true : undefined}
                pendingLabel={m.networkProxySaving()}
              >
                {m.networkProxySave()}
              </Button>
            </div>
          }
        />
      </div>
    </div>
  );
}
