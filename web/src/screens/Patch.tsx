import { useState } from "react";
import { LAYOUT_LABEL, MAX_CHANNELS, speakerChannelCount, type Layout } from "../mock";
import { useStore, usedChannels } from "../store";
import { Bang, Link, NotYet } from "../ui";

export function Patch() {
  const store = useStore();
  const [pick, setPick] = useState<{ deviceId: string; channel: number } | null>(null);
  const [zoneSlug, setZoneSlug] = useState(store.zones[0]?.slug ?? "");
  const [label, setLabel] = useState("");
  const [layout, setLayout] = useState<Layout>("mono-lr");
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newIp, setNewIp] = useState("");
  const [newChannels, setNewChannels] = useState(2);
  const [deviceMsg, setDeviceMsg] = useState<string | null>(null);
  const [mapMsg, setMapMsg] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const speakers = speakerChannelCount(store.patch);

  function open(deviceId: string, channel: number) {
    setPick({ deviceId, channel });
    setZoneSlug(store.zones[0]?.slug ?? "");
    setLabel(`Speaker ${speakers + 1}`);
    setLayout("mono-lr");
    setError(null);
  }

  async function submit() {
    if (!pick) return;
    const reason = await store.patchChannel({
      deviceId: pick.deviceId,
      channel: pick.channel,
      zoneSlug,
      label: label.trim() || "Speaker",
      layout,
    });
    if (reason) {
      setError(reason);
      return;
    }
    setPick(null);
  }

  async function addDevice() {
    const msg = await store.addDevice(newName, newIp, newChannels);
    setDeviceMsg(msg || "Dante speaker added.");
    if (!msg) {
      setNewName("");
      setNewIp("");
      setNewChannels(2);
      setShowAdd(false);
    }
  }

  async function removeDevice(deviceId: string) {
    const msg = await store.removeDevice(deviceId);
    if (msg) setDeviceMsg(msg);
  }

  async function move(rowId: string, target: string) {
    const reason = await store.movePatch(rowId, target);
    setMapMsg(reason ?? "Speaker moved.");
  }

  async function unmap(rowId: string) {
    const reason = await store.removePatch(rowId);
    setMapMsg(reason ?? "Speaker unmapped.");
  }

  return (
    <section className="screen patch-screen">
      <header className="screen-head">
        <h1>Setup · Dante manager</h1>
        <NotYet reason="Network scan is not built yet. Add a Dante speaker by name, IP and channel count." className="button">
          Scan
        </NotYet>
      </header>

      <p className="hint">
        Dante only. Every Dante device is a speaker. Map each speaker to a zone. Move it any time. A speaker works
        in that zone only.
      </p>
      <p className="counts">
        Speaker channels <strong>{speakers}</strong>/{MAX_CHANNELS}
        {store.danteLive === true ? " · saved in /config/dante.json" : null}
        {store.danteLive === false ? ` · zone app not reachable (${store.danteError}). Changes stay in this browser.` : null}
        {store.danteLive === null ? " · checking the zone app…" : null}
      </p>

      <div className="patch-layout">
        <div className="devices">
          <h2 className="section-title">Dante speakers</h2>
          {store.devices.map((device) => {
            const used = usedChannels(store.patch, device.id);
            return (
              <details className="card device" key={device.id} open={device.id === "dante-s1"}>
                <summary>
                  <span className={`signal ${device.reachable ? "live" : ""}`} />
                  <strong>{device.name}</strong>
                  <small>
                    {device.ip} · {device.rate / 1000}k · Rx {device.rxChannels}
                  </small>
                </summary>
                <div className="channels">
                  {Array.from({ length: device.rxChannels }, (_, index) => index + 1).map((channel) => {
                    const row = used.get(channel);
                    return (
                      <button
                        key={channel}
                        type="button"
                        className={`channel ${row ? "used" : ""}`.trim()}
                        onClick={() => (row ? undefined : open(device.id, channel))}
                        title={row ? `Mapped to ${store.zone(row.zoneSlug)?.name ?? row.zoneSlug} as ${row.label}` : `Map Rx ${channel} to a zone`}
                      >
                        Rx {channel}
                        <small>{row ? `${row.label} · ${store.zone(row.zoneSlug)?.name ?? row.zoneSlug}` : "free"}</small>
                      </button>
                    );
                  })}
                </div>
                <div className="device-actions">
                  <button
                    type="button"
                    className="button danger"
                    onClick={() => void removeDevice(device.id)}
                  >
                    Remove speaker
                  </button>
                  <span className="hint">Removes the speaker and its zone maps.</span>
                </div>
              </details>
            );
          })}

          {!showAdd ? (
            <button type="button" className="button" onClick={() => setShowAdd(true)}>
              Add Dante speaker
            </button>
          ) : (
            <div className="card add-device">
              <label className="field">
                Dante speaker name
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="DANTE-S4" />
              </label>
              <label className="field">
                IP address
                <input value={newIp} onChange={(e) => setNewIp(e.target.value)} placeholder="192.168.10.23" />
              </label>
              <label className="field">
                Rx channels (1 to 256)
                <input
                  type="number"
                  min={1}
                  max={256}
                  value={newChannels}
                  onChange={(e) => setNewChannels(Number(e.target.value))}
                />
              </label>
              <div className="modal-actions">
                <button type="button" className="button" onClick={() => setShowAdd(false)}>
                  Cancel
                </button>
                <button type="button" className="button primary" onClick={() => void addDevice()} disabled={!newName.trim()}>
                  Add speaker
                </button>
              </div>
            </div>
          )}
          {deviceMsg ? <p className="hint">{deviceMsg}</p> : null}
        </div>

        <div className="patch-table-wrap">
          <h2 className="section-title">Speaker → zone map</h2>
          <div className="table-scroll">
            <table className="patch-table">
              <thead>
                <tr>
                  <th>Dante speaker</th>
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
                      <td>Rx {row.channel}</td>
                      <td>
                        <select
                          aria-label={`Zone for ${row.label}`}
                          value={row.zoneSlug}
                          onChange={(e) => void move(row.id, e.target.value)}
                        >
                          {store.zones.map((zone) => (
                            <option key={zone.slug} value={zone.slug}>
                              {zone.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>{row.label}</td>
                      <td>{LAYOUT_LABEL[row.layout]}</td>
                      <td>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Remove ${row.label}`}
                          onClick={() => void unmap(row.id)}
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
          {store.patch.length === 0 ? <p className="hint">No speakers mapped yet. Tap a free Rx channel on a Dante speaker.</p> : null}
          {mapMsg ? <p className="hint">{mapMsg}</p> : null}
          <p className="hint">
            Rules: one speaker per Rx channel, at most {MAX_CHANNELS} speaker channels. Change the zone in the table
            to move a speaker. The map is saved in /config/dante.json in the zone app.{" "}
            <Bang reason="Sending subscriptions to real Dante devices needs the Dante controller (step 8). The map is saved in the app only." />
          </p>
          <NotYet reason="Writing subscriptions to real Dante devices is not built yet (step 8). The map above is app state only." className="button primary">
            Send to devices
          </NotYet>
        </div>
      </div>

      {pick ? (
        <div className="modal-backdrop" onClick={() => setPick(null)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <h2>Map Rx {pick.channel} to a zone</h2>
            <label className="field">
              Zone
              <select value={zoneSlug} onChange={(event) => setZoneSlug(event.target.value)}>
                {store.zones.map((zone) => (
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
            {error ? <p className="error">{error}</p> : null}
            <div className="modal-actions">
              <button type="button" className="button" onClick={() => setPick(null)}>
                Cancel
              </button>
              <button type="button" className="button primary" onClick={() => void submit()}>
                Map speaker
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
