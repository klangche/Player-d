import { useState } from "react";
import { Bang } from "../ui";

export function Login({ onSignIn }: { onSignIn: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <main className="login">
      <h1>Player-d</h1>
      <p className="hint">Sign in to control the zones.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (password.length === 0) {
            setError("Type any password in the test build.");
            return;
          }
          onSignIn();
        }}
      >
        <label className="field">
          Password
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error ? <p className="error">{error}</p> : null}
        <button type="submit" className="button primary wide">
          Sign in
        </button>
      </form>
      <p className="hint">
        <span className="bang bang-inline" aria-hidden>
          !
        </span>{" "}
        Login is a mock in this test build: any password works and nothing is stored. The real first-run password,
        forced change and reset come in steps 4 and 11. <Bang reason="The real login and password storage are not built yet (steps 4 and 11)." />
      </p>
    </main>
  );
}
