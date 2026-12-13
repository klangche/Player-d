import { useState } from "react";
import { StoreProvider } from "./store";
import { Link, NavIcon, TestBuild, usePath } from "./ui";
import { Zones } from "./screens/Zones";
import { ZoneView } from "./screens/ZoneView";
import { Patch } from "./screens/Patch";
import { Settings } from "./screens/Settings";
import { Login } from "./screens/Login";

const SESSION_KEY = "pd-test-login";

function Screen({ path }: { path: string }) {
  if (path.startsWith("/z/")) {
    return <ZoneView slug={path.slice(3)} />;
  }
  // A combined (linked) zone has its own address: /g/<slug>.
  if (path.startsWith("/g/")) {
    return <ZoneView slug={path.slice(3)} />;
  }
  if (path === "/setup/dante") {
    return <Patch />;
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

export function App() {
  const path = usePath();
  const [signedIn, setSignedIn] = useState(() => sessionStorage.getItem(SESSION_KEY) === "1");

  const signIn = () => {
    sessionStorage.setItem(SESSION_KEY, "1");
    setSignedIn(true);
    window.history.replaceState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  const zoneMode = path.startsWith("/z/") || path.startsWith("/g/");

  return (
    <TestBuild>
      <StoreProvider>
        {!signedIn ? (
          <Login onSignIn={signIn} />
        ) : (
          <div className={`app ${zoneMode ? "zone-mode" : ""}`.trim()}>
            {!zoneMode ? (
              <nav className="rail" aria-label="Main">
                <span className="brand">Player-d</span>
                <Link to="/" className={isTab(path, "/") ? "active" : ""}>
                  <NavIcon name="zones" />
                  Zones
                </Link>
                <Link to="/setup/dante" className={isTab(path, "/setup") ? "active" : ""}>
                  <NavIcon name="setup" />
                  Setup
                </Link>
                <Link to="/settings" className={isTab(path, "/settings") ? "active" : ""}>
                  <NavIcon name="settings" />
                  Settings
                </Link>
                <span className="rail-foot">test build</span>
              </nav>
            ) : null}
            <main className="content">
              <Screen path={path} />
            </main>
          </div>
        )}
      </StoreProvider>
    </TestBuild>
  );
}
