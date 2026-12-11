import { useState } from "react";
import {
  canPatch,
  inputChannelCount,
  LAYOUT_LABEL,
  MAX_CHANNELS,
  speakerChannelCount,
  type Direction,
  type Layout,
} from "../mock";
import { useStore, usedChannels } from "../store";
import { Bang, NotYet } from "../ui";

interface Pick {
  deviceId: string;
  channel: number;
  direction: Direction;
}

export function Patch() {
  const store = useStore();
  const [pick, setPick] = useState<Pick | null>(null);
  const [zoneSlug, setZoneSlug] = useState(store.zones[1]?.slug ?? store.zones[0]?.slug ?? "");
  const [label, setLabel] = useState("");
  const [layout, setLayout] = useState<Layout>("mono-lr");
  const [error, setError] = useState<string | null>(null);

  const speakers = speakerChannelCount(store.patch);
  const inputs = inputChannelCount(store.patch);

  function open(deviceId: string, channel: number, direction: Direction) {
    setPick({ deviceId, channel, direction });
    setLabel(direction === "rx" ? `Speaker ${speakers + 1}` : `Dante in ${inputs + 1}`);
    setLayout("mono-lr");
    setError(null);
  }

  function submit() {
    if (!pick) {
      return;
    }
    const request = {
      deviceId: pick.deviceId,
      channel: pick.channel,
      direction: pick.direction,
      zoneSlug,
      label: label.trim() || "Speaker",
      layout,
    };
    const reason = canPatch(store.patch, request, store.zones.length);
    if (reason) {
      setError(reason);
      return;
    }
    const stored = store.patchChannel(request);
    if (stored) {
      setError(stored);
      return;
    }
    setPick(null);
  }

  return (
    <section className="screen patch-screen">
      <header className="screen-head">
        <h1>Setup · Dante</h1>
        <NotYet reason="Discovery is not built yet (step 3). These four devices are mock data." className="button">
          Scan
        </NotYet>
      </header>

      <p className="counts">
        Speakers <strong>{speakers}</strong>/{MAX_CHANNELS} · Inputs <strong>{inputs}</strong>/{MAX_CHANNELS}
      </p>

      <div className="patch-layout">
        <div className="devices">
          <h2 className="section-title">Devices</h2>
          {store.devices.map((device) => {
            const rx = usedChannels(store.patch, device.id, "rx");
            const tx = usedChannels(store.patch, device.id, "tx");
            return (
              <details className="card device" key={device.id} open={device.id === "amp-1"}>
                <summary>
                  <span className={`signal ${device.reachable ? "live" : ""}`} />
                  <strong>{device.name}</strong>
                  <small>
                    {device.ip} · {device.rate / 1000}k
                  </small>
                </summary>
                <div className="channels">
                  {Array.from({ length: device.rxChannels }, (_, index) => index + 1).map((channel) => {
                    const row = rx.get(channel);
                    return (
                      <button
                        key={`rx-${channel}`}
                        type="button"
                        className={`channel ${row ? "used" : ""}`.trim()}
                        onClick={() => (row ? undefined : open(device.id, channel, "rx"))}
                        title={row ? `Patched to ${row.zoneSlug} as ${row.label}` : `Patch Rx ${channel}`}
                      >
                        Rx {channel}
                        <small>{row ? `${row.label} · ${row.zoneSlug}` : "free"}</small>
                      </button>
                    );
                  })}
                  {Array.from({ length: device.txChannels }, (_, index) => index + 1).map((channel) => {
                    const row = tx.get(channel);
                    return (
                      <button
                        key={`tx-${channel}`}
                        type="button"
                        className={`channel ${row ? "used" : ""}`.trim()}
                        title={
                          row
                            ? `Also in the patch table (${row.zoneSlug}). A Tx channel can feed several zones.`
                            : `Patch Tx ${channel} into a zone`
                        }
                        onClick={() => open(device.id, channel, "tx")}
                      >
                        Tx {channel}
                        <small>{row ? `${row.label} · ${row.zoneSlug}` : "free"}</small>
                      </button>
                    );
                  })}
                </div>
              </details>
            );
          })}
          <NotYet reason="Manual device entry is not built yet (step 8)." className="button">
            Add device by name
          </NotYet>
        </div>

        <div className="patch-table-wrap">
          <h2 className="section-title">Patch</h2>
          <div className="table-scroll">
            <table className="patch-table">
            <thead>
              <tr>
                <th>Device</th>
                <th>Channel</th>
                <th>Zone</th>
                <th>Label</th>
                <th>Layout</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {store.patch.map((row) => {
                const device = store.devices.find((item) => item.id === row.deviceId);
                return (
                  <tr key={row.id}>
                    <td>{device?.name ?? row.deviceId}</td>
                    <td>
                      {row.direction === "rx" ? "Rx" : "Tx"} {row.channel}
                    </td>
                    <td>
                      <select
                        aria-label="Zone"
                        value={row.zoneSlug}
                        onChange={(event) => store.updatePatch(row.id, { zoneSlug: event.target.value })}
                      >
                        {store.zones
                          .filter((zone) => zone.slug !== "all-zones")
                          .map((zone) => (
                            <option key={zone.slug} value={zone.slug}>
                              {zone.name}
                            </option>
                          ))}
                      </select>
                    </td>
                    <td>
                      <input
                        aria-label="Label"
                        value={row.label}
                        onChange={(event) => store.updatePatch(row.id, { label: event.target.value })}
                      />
                    </td>
                    <td>
                      {row.direction === "rx" ? (
                        <select
                          aria-label="Layout"
                          value={row.layout}
                          onChange={(event) => store.updatePatch(row.id, { layout: event.target.value as Layout })}
                        >
                          {(Object.keys(LAYOUT_LABEL) as Layout[]).map((item) => (
                            <option key={item} value={item}>
                              {LAYOUT_LABEL[item]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="hint">input</span>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove ${row.label}`}
                        onClick={() => store.removePatch(row.id)}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
              </tbody>
            </table>
          </div>
          <p className="hint">
            Rules: one source per Rx channel, at most {MAX_CHANNELS} speaker and {MAX_CHANNELS} input channels. A
            Tx channel can feed several zones. <Bang reason="Route mode (managed or advertised) needs the Dante controller (step 8)." />
          </p>
          <NotYet reason="Writing subscriptions to Dante devices is not built yet (step 8). The table only changes mock data." className="button primary">
            Send to devices
          </NotYet>
        </div>
      </div>

      {pick ? (
        <div className="modal-backdrop" onClick={() => setPick(null)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <h2>
              Patch {pick.direction === "rx" ? "Rx" : "Tx"} {pick.channel}
            </h2>
            <label className="field">
              Zone
              <select value={zoneSlug} onChange={(event) => setZoneSlug(event.target.value)}>
                {store.zones
                  .filter((zone) => zone.slug !== "all-zones")
                  .map((zone) => (
                    <option key={zone.slug} value={zone.slug}>
                      {zone.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              Label
              <input value={label} onChange={(event) => setLabel(event.target.value)} />
            </label>
            {pick.direction === "rx" ? (
              <label className="field">
                Layout
                <select value={layout} onChange={(event) => setLayout(event.target.value as Layout)}>
                  {(Object.keys(LAYOUT_LABEL) as Layout[]).map((item) => (
                    <option key={item} value={item}>
                      {LAYOUT_LABEL[item]}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {error ? <p className="error">{error}</p> : null}
            <div className="modal-actions">
              <button type="button" className="button" onClick={() => setPick(null)}>
                Cancel
              </button>
              <button type="button" className="button primary" onClick={submit}>
                Patch
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
