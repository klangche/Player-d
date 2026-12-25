import { useEffect, useState, type ReactNode } from "react";
import {
  deleteZone,
  fetchAuthStatus,
  fetchHealth,
  fetchNetwork,
  fetchZone,
  atLeast,
  ROLE_LABEL,
  saveNetwork,
  saveZone,
  signOut,
  signOutAll,
  type AuthStatus,
  type Health,
  type NetworkSettings,
  type ZoneSettings,
} from "../api";
import { useStore } from "../store";
import { PanicPages } from "./PanicPages";
import { ChangePassword } from "./ChangePassword";
import { Recovery } from "./Recovery";
import { Users } from "./Users";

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

  // The demo build has no account and shows every card.
  const admin = !auth || atLeast(auth.role, "admin");

  async function signOutHere() {
    try {
      await signOut();
    } finally {
      window.location.reload();
    }
  }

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

      {auth?.signedIn ? (
        <Card title="Account">
          <div className="settings-row">
            <span>
              <strong>{auth.username}</strong> · {ROLE_LABEL[auth.role]}
            </span>
            <button type="button" className="button" onClick={signOutHere}>
              Sign out
            </button>
          </div>
          <ChangePassword />
          <Recovery username={auth.username} />
          <div className="settings-row">
            <span>Sign out of all sessions</span>
            <button type="button" className="button" onClick={signEverywhereOut}>
              Sign out everywhere
            </button>
          </div>
        </Card>
      ) : null}

      {auth?.signedIn && admin ? <Users role={auth.role} username={auth.username} /> : null}

      {admin ? (
        <>
          <Card title="PANIC button">
            <PanicPages />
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
                    ? " Only one network card found. Add a second one for the Dante network, then select it here."
                    : ""}
                </p>
                <p className="hint">Current: {network.danteNic}</p>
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
                <dt>Zones</dt>
                <dd>{store.zones.length}</dd>
              </div>
              <div>
                <dt>Dante speakers</dt>
                <dd>
                  {store.devices.length} devices · {store.patch.length} mapped
                </dd>
              </div>
            </dl>
          </Card>

          <Card title="Zone">
            {zoneError ? (
              <p className="error">Zone app not reachable ({zoneError}). Editing needs the real zone app.</p>
            ) : zone ? (
              isDeleting ? (
                <div>
                  <p className="hint">
                    Delete zone "{zone.name}"? Type <strong>delete</strong> and the exact zone name. 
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
                  <p className="hint">The Dante name is the device name in Dante Controller. Web port: {zone.port} (set in the zone env file). Speakers are mapped on the Speakers page.</p>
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
        </>
      ) : null}
    </section>
  );
}
