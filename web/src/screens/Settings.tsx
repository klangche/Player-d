import { useEffect, useState, type ReactNode } from "react";
import { fetchHealth, type Health } from "../api";
import { FEATURE_STATUS } from "../mock";
import { useStore } from "../store";
import { Bang, NotYet, Toggle } from "../ui";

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
  const [services, setServices] = useState({ spotify: true, airplay: true, tidal: false });
  const [powerOnMute, setPowerOnMute] = useState(false);

  useEffect(() => {
    fetchHealth().then(setHealth, (error: Error) => setHealthError(error.message));
  }, []);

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

      <Card title="Account" action={<Bang reason="Real login, password change and sessions are not built yet (steps 4 and 11)." />}>
        <div className="settings-row">
          <span>Change password</span>
          <NotYet reason="Password change needs the real login and storage (steps 4 and 11)." className="button">
            Change
          </NotYet>
        </div>
        <div className="settings-row">
          <span>Sign out of all sessions</span>
          <NotYet reason="Sessions are not built yet (step 11)." className="button">
            Sign out
          </NotYet>
        </div>
      </Card>

      <Card title="Network" action={<Bang reason="These values are set in the stack YAML and core does not expose them yet." />}>
        <dl className="read-only">
          <div>
            <dt>Dante NIC</dt>
            <dd>eth0</dd>
          </div>
          <div>
            <dt>Host name</dt>
            <dd>player-d</dd>
          </div>
          <div>
            <dt>Web port</dt>
            <dd>8080</dd>
          </div>
          <div>
            <dt>Sample rate</dt>
            <dd>48 kHz</dd>
          </div>
        </dl>
        <NotYet reason="Latency and other live network settings need the zone app (step 3)." className="button">
          Edit latency
        </NotYet>
      </Card>

      <Card title="Services">
        {(
          [
            ["spotify", "Spotify Connect"],
            ["airplay", "AirPlay"],
            ["tidal", "Tidal Connect"],
          ] as const
        ).map(([key, name]) => (
          <div className="settings-row" key={key}>
            <span>
              {name} <span className="badge">not connected</span>
            </span>
            <span className="settings-controls">
              <Toggle
                label={`${name} enabled`}
                checked={services[key]}
                onChange={(checked) => setServices({ ...services, [key]: checked })}
              />
              <NotYet reason={`The ${name} receiver is not built yet.`} className="button">
                Restart
              </NotYet>
            </span>
          </div>
        ))}
        <p className="hint">The switches are mock and do not start anything.</p>
      </Card>

      <Card title="Defaults">
        <p className="hint">New zones and speakers start at level 60. Levels are mock.</p>
        <div className="settings-row">
          <span>Power-on mute</span>
          <Toggle label="Power-on mute" checked={powerOnMute} onChange={setPowerOnMute} />
        </div>
      </Card>

      <Card title="License" action={<Bang reason="The offline license is not built yet (step 11)." />}>
        <p>
          Holder: <strong>Unlicensed</strong> · Edition: test build
        </p>
        <NotYet reason="Importing an offline signed license key is not built yet (step 11)." className="button">
          Import license
        </NotYet>
      </Card>

      <Card title="System">
        <dl className="read-only">
          <div>
            <dt>Core</dt>
            <dd>
              {health ? `ok, version ${health.version}` : healthError ? `unreachable (${healthError})` : "checking..."}
            </dd>
          </div>
          <div>
            <dt>Version</dt>
            <dd>{health?.version ?? "unknown"}</dd>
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

      <p className="hint">
        Build: test build with mock data. Real values come from core in steps 3 to 11.{" "}
        <span className="bang bang-inline" aria-hidden>
          !
        </span>{" "}
        marks something that does not work.
      </p>
    </section>
  );
}
