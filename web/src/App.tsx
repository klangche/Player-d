import { useEffect, useState } from "react";
import { fetchAuthStatus, signOut, type AuthStatus, type Role } from "./api";
import { PanicButton } from "./PanicButton";
import { RoleContext, useCan } from "./role";
import { StoreProvider, useStore } from "./store";
import { Link, NavIcon, usePath } from "./ui";
import { Zones } from "./screens/Zones";
import { Mixer } from "./screens/Mixer";
import { Places } from "./screens/Places";
import { ZoneView } from "./screens/ZoneView";
import { Patch } from "./screens/Patch";
import { Settings } from "./screens/Settings";
import { Login, Setup } from "./screens/Account";
import { GuestZone } from "./screens/GuestZone";

type Auth =
  | { mode: "checking" }
  /** The zone app does not answer: demo data, for screenshots. Nothing to sign in to. */
  | { mode: "test" }
  | { mode: "live"; status: AuthStatus };

/** A zone or linked zone address. */
function isZonePath(path: string): boolean {
  return path.startsWith("/z/") || path.startsWith("/g/");
}

/** A zone address is its own page, signed in or not. */
function panicPage(path: string, signingIn: boolean): string {
  if (isZonePath(path)) return path.slice(1);
  if (signingIn) return "login";
  if (path === "/setup/dante") return "speakers";
  const page = path.slice(1);
  return ["mixer", "places", "settings"].includes(page) ? page : "zones";
}

function Screen({ path }: { path: string }) {
  const admin = useCan("admin");
  const userPlus = useCan("userplus");
  if (path.startsWith("/z/")) {
    return <ZoneView slug={path.slice(3)} />;
  }
  // A combined (linked) zone has its own address: /g/<slug>.
  if (path.startsWith("/g/")) {
    return <ZoneView slug={path.slice(3)} />;
  }
  if (path === "/mixer" && userPlus) {
    return <Mixer />;
  }
  if (path === "/setup/dante" && admin) {
    return <Patch />;
  }
  if (path === "/places" && admin) {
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
  const admin = useCan("admin");
  const userPlus = useCan("userplus");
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
        {userPlus ? (
          <Link to="/mixer" className={isTab(path, "/mixer") ? "active" : ""}>
            <NavIcon name="mixer" />
            Mixer
          </Link>
        ) : null}
        {admin ? (
          <>
            <Link to="/places" className={isTab(path, "/places") ? "active" : ""}>
              <NavIcon name="places" />
              Places
            </Link>
            <Link to="/setup/dante" className={isTab(path, "/setup") ? "active" : ""}>
              <NavIcon name="setup" />
              Speakers
            </Link>
          </>
        ) : null}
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
  async function check() {
    try {
      setAuth({ mode: "live", status: await fetchAuthStatus() });
    } catch {
      setAuth({ mode: "test" });
    }
  }

  useEffect(() => {
    void check();
  }, []);

  function signedIn() {
    void check();
  }

  async function signOutHere() {
    try {
      await signOut();
    } finally {
      window.location.reload();
    }
  }

  // Which page this is, for the admin's per-page PANIC button setting.
  const signingIn =
    auth.mode === "checking" ||
    (auth.mode === "live" &&
      (!auth.status.signedIn || auth.status.mustChange || auth.status.needsRecovery));
  const page = panicPage(path, signingIn);

  function screen() {
    if (auth.mode === "checking") {
      return (
        <main className="login">
          <p className="hint">Loading...</p>
        </main>
      );
    }
    if (auth.mode === "test") {
      return app("superadmin", true);
    }
    const status = auth.status;
    if (status.setupNeeded) {
      return <Setup status={status} onDone={signedIn} />;
    }
    if (!status.signedIn) {
      const login = <Login onSignedIn={signedIn} />;
      // A zone address the admin opened works without a sign-in.
      return isZonePath(path) ? <GuestZone key={path} link={path.slice(1)} login={login} /> : login;
    }
    if (status.mustChange || status.needsRecovery) {
      return <Setup status={status} onDone={signedIn} onSignOut={signOutHere} />;
    }
    return app(status.role, false);
  }

  function app(role: Role, demo: boolean) {
    return (
      <RoleContext.Provider value={role}>
        <StoreProvider demo={demo}>
          <Shell path={path} />
        </StoreProvider>
      </RoleContext.Provider>
    );
  }

  return (
    <>
      {/* Outside every screen branch, so it is always there. */}
      <PanicButton page={page} />
      {screen()}
    </>
  );
}
