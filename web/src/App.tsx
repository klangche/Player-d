import { useEffect, useState } from "react";
import { fetchAuthStatus, signOut } from "./api";
import { StoreProvider, useStore } from "./store";
import { Link, NavIcon, usePath } from "./ui";
import { Zones } from "./screens/Zones";
import { Mixer } from "./screens/Mixer";
import { Places } from "./screens/Places";
import { ZoneView } from "./screens/ZoneView";
import { Patch } from "./screens/Patch";
import { Settings } from "./screens/Settings";
import { Login } from "./screens/Login";
import { ChangePassword } from "./screens/ChangePassword";
import { GuestZone } from "./screens/GuestZone";

const SESSION_KEY = "pd-test-login";

type Auth =
  | { mode: "checking" }
  /** The zone app does not answer: demo data, for the README screenshots. */
  | { mode: "test"; signedIn: boolean }
  | { mode: "live"; signedIn: boolean; mustChange: boolean };

/** A zone or linked zone address. */
function isZonePath(path: string): boolean {
  return path.startsWith("/z/") || path.startsWith("/g/");
}

function Screen({ path }: { path: string }) {
  if (path.startsWith("/z/")) {
    return <ZoneView slug={path.slice(3)} />;
  }
  // A combined (linked) zone has its own address: /g/<slug>.
  if (path.startsWith("/g/")) {
    return <ZoneView slug={path.slice(3)} />;
  }
  if (path === "/mixer") {
    return <Mixer />;
  }
  if (path === "/setup/dante") {
    return <Patch />;
  }
  if (path === "/places") {
    return <Places />;
  }
  if (path === "/settings") {
    return <Settings />;
  }
  return <Zones />;
}

function isTab(path: string, to: string): boolean {
  if (to === "/") {
    return path === "/" || path.startsWith("/z/") || path.startsWith("/g/");
  }
  return path.startsWith(to);
}

function Shell({ path }: { path: string }) {
  const store = useStore();
  // A zone address is the guest view: no way into setup or settings.
  const zoneMode = isZonePath(path);
  const problem = [store.placesError, store.levelsError, store.danteError, store.groupsError].find(Boolean);

  return (
    <div className={`app ${zoneMode ? "zone-mode" : ""}`.trim()}>
      {zoneMode ? null : (
      <nav className="rail" aria-label="Main">
        <span className="brand">Player-d</span>
        <Link to="/" className={isTab(path, "/") ? "active" : ""}>
          <NavIcon name="zones" />
          Zones
        </Link>
        <Link to="/mixer" className={isTab(path, "/mixer") ? "active" : ""}>
          <NavIcon name="mixer" />
          Mixer
        </Link>
        <Link to="/places" className={isTab(path, "/places") ? "active" : ""}>
          <NavIcon name="places" />
          Places
        </Link>
        <Link to="/setup/dante" className={isTab(path, "/setup") ? "active" : ""}>
          <NavIcon name="setup" />
          Speakers
        </Link>
        <Link to="/settings" className={isTab(path, "/settings") ? "active" : ""}>
          <NavIcon name="settings" />
          Settings
        </Link>
      </nav>
      )}
      <main className="content">
        {store.demo ? (
          <p className="banner">Demo data. The zone app is not reachable, so nothing here is saved or played.</p>
        ) : problem ? (
          <div className="banner" role="alert">
            <span>{problem}</span>
            <button type="button" className="button" onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        ) : null}
        {store.ready ? <Screen path={path} /> : <p className="screen hint">Loading...</p>}
      </main>
    </div>
  );
}

export function App() {
  const path = usePath();
  const [auth, setAuth] = useState<Auth>({ mode: "checking" });

  // Ask the zone app for the session. No answer: the test build.
  useEffect(() => {
    let alive = true;
    fetchAuthStatus().then(
      (status) => {
        if (alive) setAuth({ mode: "live", signedIn: status.signedIn, mustChange: status.mustChange });
      },
      () => {
        if (alive) setAuth({ mode: "test", signedIn: sessionStorage.getItem(SESSION_KEY) === "1" });
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  function signedIn(mustChange: boolean) {
    if (auth.mode === "test") {
      sessionStorage.setItem(SESSION_KEY, "1");
      setAuth({ mode: "test", signedIn: true });
      return;
    }
    if (auth.mode === "live") {
      setAuth({ mode: "live", signedIn: true, mustChange });
    }
  }

  function passwordChanged() {
    if (auth.mode === "live") {
      setAuth({ mode: "live", signedIn: true, mustChange: false });
    }
  }

  async function signOutHere() {
    try {
      await signOut();
    } finally {
      window.location.reload();
    }
  }

  const isSignedIn =
    auth.mode === "live" ? auth.signedIn : auth.mode === "test" ? auth.signedIn : false;

  return (
    <>
      {auth.mode === "checking" ? (
        <main className="login">
          <p className="hint">Loading...</p>
        </main>
      ) : !isSignedIn && auth.mode === "live" && isZonePath(path) ? (
        <GuestZone key={path} slug={path.slice(3)} login={<Login live onSignedIn={signedIn} />} />
      ) : !isSignedIn ? (
        <Login live={auth.mode === "live"} onSignedIn={signedIn} />
      ) : auth.mode === "live" && auth.mustChange ? (
        <ChangePassword forced onDone={passwordChanged} onSignOut={signOutHere} />
      ) : (
        <StoreProvider demo={auth.mode === "test"}>
          <Shell path={path} />
        </StoreProvider>
      )}
    </>
  );
}
