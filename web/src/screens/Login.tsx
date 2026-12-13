import { useState, type FormEvent } from "react";
import { signIn } from "../api";
import { Bang } from "../ui";

export function Login({
  live,
  onSignedIn,
}: {
  /** true = the zone app answers and checks the password. */
  live: boolean;
  onSignedIn: (mustChange: boolean) => void;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (password.length === 0) {
      setError(live ? "Type the admin password from the log." : "Type any password in the test build.");
      return;
    }
    if (!live) {
      onSignedIn(false);
      return;
    }
    setBusy(true);
    try {
      const result = await signIn(password);
      onSignedIn(result.mustChange);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <h1>Player-d</h1>
      <p className="hint">Sign in to control the zones.</p>
      <form onSubmit={submit}>
        <label className="field">
          Password
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={busy}
          />
        </label>
        {error ? <p className="error">{error}</p> : null}
        <button type="submit" className="button primary wide" disabled={busy}>
          {busy ? "Signing in..." : "Sign in"}
        </button>
      </form>
      <p className="hint">
        {live ? (
          <>
            The first start makes a password and writes it once in the zone log. The first sign-in asks you to set your
            own password.{" "}
            <Bang reason="The first-run password is in the container log: docker compose logs zone-1, or journalctl -u player-d-zone." />
          </>
        ) : (
          <>
            Test build: the zone app does not answer, so any password works and nothing is stored.{" "}
            <Bang reason="The mock login is used only when the zone app is not reachable, as in the README screenshots." />
          </>
        )}
      </p>
    </main>
  );
}
