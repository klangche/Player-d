import { useEffect, useState, type ReactNode } from "react";
import {
  deleteZone,
  fetchAuthStatus,
  fetchHealth,
  fetchNetwork,
  fetchZone,
  saveNetwork,
  saveZone,
  signOutAll,
  type AuthStatus,
  type Health,
  type NetworkSettings,
  type ZoneSettings,
} from "../api";
import { FEATURE_STATUS } from "../mock";
import { useStore } from "../store";
import { Bang, NotYet } from "../ui";
import { ChangePassword } from "./ChangePassword";

function Card({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="card settings-card">
      <header>
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function Settings() {
  const store = useStore();
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [zone, setZone] = useState<ZoneSettings | null>(null);
  const [zoneError, setZoneError] = useState<string | null>(null);
  const [zoneSaving, setZoneSaving] = useState(false);
  const [zoneStatus, setZoneStatus] = useState<string | null>(null);
  const [network, setNetwork] = useState<NetworkSettings | null>(null);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [networkNic, setNetworkNic] = useState("");
  const [networkSaving, setNetworkSaving] = useState(false);
  const [networkStatus, setNetworkStatus] = useState<string | null>(null);
  const [zoneName, setZoneName] = useState("");
  const [zoneDanteName, setZoneDanteName] = useState("");
  const [zoneChannels, setZoneChannels] = useState(2);
  const [zoneSpeakersText, setZoneSpeakersText] = useState("Main");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteName, setDeleteName] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [auth, setAuth] = useState<AuthStatus | null>(null);

  useEffect(() => {
    fetchHealth().then(setHealth, (error: Error) => setHealthError(error.message));
    fetchAuthStatus().then(setAuth, () => setAuth(null));
    fetchNetwork()
      .then((next) => {
        setNetwork(next);
        setNetworkNic(next.danteNic);
      })
      .catch((error: Error) => setNetworkError(error.message));
  }, []);

  async function signEverywhereOut() {
    try {
      await signOutAll();
    } finally {
      window.location.reload();
    }
  }

  useEffect(() => {
    fetchZone()
      .then((z) => {
        setZone(z);
        setZoneName(z.name);
        setZoneDanteName(z.danteName);
        setZoneChannels(z.channels);
        setZoneSpeakersText(z.speakers.join(", "));
      })
      .catch((error: Error) => setZoneError(error.message));
  }, []);

  async function saveDanteNic() {
    if (!network) return;
    setNetworkSaving(true);
    setNetworkStatus(null);
    try {
      const updated = await saveNetwork(networkNic);
      setNetwork(updated);
      setNetworkNic(updated.danteNic);
      setNetworkStatus("Saved. Restart the zone service to apply: sudo systemctl restart player-d-zone");
    } catch (error) {
      setNetworkStatus(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setNetworkSaving(false);
    }
  }

  async function save() {
    if (!zone) return;
    setZoneSaving(true);
    setZoneStatus(null);
    try {
      const speakers = zoneSpeakersText.split(",").map((x) => x.trim()).filter(Boolean);
      const updated = await saveZone({
        name: zoneName.trim(),
        danteName: zoneDanteName.trim(),
        channels: zoneChannels,
        speakers,
        port: zone.port,
      });
      setZone(updated);
      setZoneStatus("Saved.");
    } catch (error) {
      setZoneStatus(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setZoneSaving(false);
    }
  }

  const canDelete = Boolean(zone) && deleteConfirm === "delete" && deleteName === zone!.name;

  async function confirmDelete() {
    if (!canDelete || !zone) return;
    setZoneSaving(true);
    setZoneStatus(null);
    try {
      await deleteZone(zone.name, deleteConfirm);
      setZone(null);
      setIsDeleting(false);
      setDeleteName("");
      setDeleteConfirm("");
      setZoneStatus("Zone deleted.");
    } catch (error) {
      setZoneStatus(error instanceof Error ? error.message : "Delete failed.");
    } finally {
      setZoneSaving(false);
    }
  }

  function cancelDelete() {
    setIsDeleting(false);
    setDeleteName("");
    setDeleteConfirm("");
  }

  return (
    <section className="screen">
      <header className="screen-head">
        <h1>Settings</h1>
      </header>

      <Card title="Test build status" action={<Bang reason="This card exists only in the test build; it is not part of the product GUI." />}>
        <ul className="status-list">
          {FEATURE_STATUS.map((feature) => (
            <li key={feature.name}>
              {feature.state === "works" ? (
                <span className="ok" aria-label="Works">
                  ✓
                </span>
              ) : (
                <span className="bang bang-inline" aria-hidden>
                  !
                </span>
              )}
              <span>
                <strong>{feature.name}</strong>
                <small>{feature.note}</small>
              </span>
            </li>
          ))}
        </ul>
        <button type="button" className="button" onClick={() => store.reset()}>
          Reset mock data
        </button>
      </Card>

      <Card title="Account">
        {auth?.signedIn ? (
          <>
            <p className="hint">Change the admin password. Other devices are signed out; this one stays.</p>
            <ChangePassword />
            <div className="settings-row">
              <span>Sign out of all sessions</span>
              <button type="button" className="button" onClick={signEverywhereOut}>
                Sign out
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="settings-row">
              <span>Change password</span>
              <NotYet reason="Change the password after signing in. When the zone app answers, this button goes away." className="button">
                Change
              </NotYet>
            </div>
            <div className="settings-row">
              <span>Sign out of all sessions</span>
              <NotYet reason="Sessions exist only when the zone app answers. The test build has no session." className="button">
                Sign out
              </NotYet>
            </div>
          </>
        )}
      </Card>

      <Card title="License" action={<Bang reason="The offline license is not built yet (step 11)." />}>
        <p className="hint">Holder: Unlicensed · Edition: test build</p>
        <NotYet reason="Importing an offline signed license key is not built yet (step 11)." className="button">
          Import license
        </NotYet>
      </Card>

      <Card title="Network">
        {networkError ? (
          <p className="error">Zone app not reachable ({networkError}). The Dante NIC needs the real zone app.</p>
        ) : network ? (
          <div>
            <label className="field">
              Dante NIC
              <select
                value={networkNic}
                onChange={(event) => setNetworkNic(event.target.value)}
                disabled={networkSaving}
              >
                {network.interfaces.some((item) => item.name === networkNic) ? null : (
                  <option value={networkNic}>{networkNic} (current, not found)</option>
                )}
                {network.interfaces.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                    {item.address ? ` · ${item.address}` : ""}
                    {item.status === "Up" ? "" : ` · ${item.status}`}
                  </option>
                ))}
              </select>
            </label>
            <p className="hint">
              Select the network card on the Dante network.
              {network.interfaces.length < 2
                ? " Only one network card found. Add a second network card in Proxmox: Hardware > Add > Network Device, on the Dante bridge. Then select it here."
                : ""}
            </p>
            <p className="hint">Current: {network.danteNic}. Saved in /var/lib/player-d/dante-nic.</p>
            <button type="button" className="button wide" onClick={saveDanteNic} disabled={networkSaving || !networkNic}>
              {networkSaving ? "Saving..." : "Save Dante NIC"}
            </button>
            {networkStatus ? <p className="hint">{networkStatus}</p> : null}
          </div>
        ) : (
          <p className="hint">{networkStatus ?? "Loading network interfaces..."}</p>
        )}
      </Card>

      <Card title="System">
        <dl className="read-only">
          <div>
            <dt>Zone service</dt>
            <dd>
              {health ? `ok, version ${health.version}` : healthError ? `unreachable (${healthError})` : "checking..."}
            </dd>
          </div>
          <div>
            <dt>Dante speakers</dt>
            <dd>
              {store.devices.length} devices · {store.patch.length} mapped
              {store.danteLive === true ? ", saved in /config/dante.json" : store.danteLive === false ? ", mock only" : ", checking…"}
            </dd>
          </div>
          <div>
            <dt>Linked zones</dt>
            <dd>
              {store.groups.map((g) => g.name).join(", ") || "none"}
              {store.groupsLive === true ? ", saved in /config/groups.json" : store.groupsLive === false ? ", mock only" : ", checking…"}
            </dd>
          </div>
          <div>
            <dt>Places (buildings, floors, rooms)</dt>
            <dd>
              {store.places.length} zones · {store.plans.length} floor plans
              {store.placesLive === true ? ", saved in /var/lib/player-d/places.json" : store.placesLive === false ? ", mock only" : ", checking…"}
            </dd>
          </div>
          <div>
            <dt>Zone levels and active source</dt>
            <dd>
              {store.levelsLive === true ? "saved in /config/levels.json" : store.levelsLive === false ? "mock only" : "checking…"}
            </dd>
          </div>
        </dl>
        <div className="settings-row">
          <span>Restart services</span>
          <NotYet reason="Service restart needs the real service manager (step 11)." className="button">
            Restart
          </NotYet>
        </div>
        <div className="settings-row">
          <span>Download logs</span>
          <NotYet reason="Log download is not built yet (step 11)." className="button">
            Download
          </NotYet>
        </div>
      </Card>

      <Card title="Zone">
        {zoneError ? (
          <p className="error">Zone app not reachable ({zoneError}). Editing needs the real zone app.</p>
        ) : zone ? (
          isDeleting ? (
            <div>
              <p className="hint">
                Delete zone "{zone.name}"? Type <strong>delete</strong> and the exact zone name. This writes to /config/zone.json in the zone app.
              </p>
              <label className="field">
                Zone name (exact)
                <input value={deleteName} onChange={(e) => setDeleteName(e.target.value)} disabled={zoneSaving} placeholder={zone.name} />
              </label>
              <label className="field">
                Type delete to confirm
                <input value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} disabled={zoneSaving} placeholder="delete" />
              </label>
              <div className="modal-actions">
                <button type="button" className="button" onClick={cancelDelete} disabled={zoneSaving}>
                  Cancel
                </button>
                <button type="button" className="button danger" onClick={confirmDelete} disabled={!canDelete || zoneSaving}>
                  {zoneSaving ? "Deleting..." : "Delete zone"}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <label className="field">
                Name
                <input value={zoneName} onChange={(e) => setZoneName(e.target.value)} disabled={zoneSaving} />
              </label>
              <label className="field">
                Dante name
                <input value={zoneDanteName} onChange={(e) => setZoneDanteName(e.target.value)} disabled={zoneSaving} />
              </label>
              <label className="field">
                Channels (1 to 256)
                <input type="number" min={1} max={256} value={zoneChannels} onChange={(e) => setZoneChannels(Number(e.target.value))} disabled={zoneSaving} />
              </label>
              <label className="field">
                Speakers, separated by comma
                <input value={zoneSpeakersText} onChange={(e) => setZoneSpeakersText(e.target.value)} disabled={zoneSaving} />
              </label>
              <p className="hint">A new zone has the name Zone. Set a name, channels and speakers to make it your zone. Web port: {zone.port} (set in the zone env file, not changed here). Values are saved in the zone app. Dante speakers are mapped in Setup · Dante manager. No password is needed; the admin session is enough.</p>
              <button type="button" className="button wide" onClick={save} disabled={zoneSaving}>
                {zoneSaving ? "Saving..." : "Save zone"}
              </button>
              <button type="button" className="button wide danger" onClick={() => setIsDeleting(true)}>
                Delete zone…
              </button>
              {zoneStatus ? <p className="hint">{zoneStatus}</p> : null}
            </div>
          )
        ) : (
          <p className="hint">{zoneStatus ?? "Loading zone settings..."}</p>
        )}
      </Card>

      <p className="hint">Build: test build with mock data. Real values come from the zone app in steps 2 to 11.</p>
    </section>
  );
}
