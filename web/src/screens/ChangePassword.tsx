import { useState, type FormEvent } from "react";
import { changePassword } from "../api";

/**
 * Current password, new password and a repeat. `forced` is the first
 * login: the app shows only this form until the user sets a password.
 */
export function ChangePassword({
  forced = false,
  onDone,
  onSignOut,
}: {
  forced?: boolean;
  onDone?: () => void;
  onSignOut?: () => void;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setStatus(null);
    if (next.length < 10) {
      setError("Use at least 10 characters.");
      return;
    }
    if (next !== repeat) {
      setError("The two new passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setRepeat("");
      onDone?.();
      if (!forced) setStatus("Password changed. Other devices must sign in again.");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Change password failed.");
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <form onSubmit={submit}>
      <label className="field">
        Current password
        <input
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          disabled={busy}
        />
      </label>
      <label className="field">
        New password (at least 10 characters)
        <input
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          disabled={busy}
        />
      </label>
      <label className="field">
        New password again
        <input
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(event) => setRepeat(event.target.value)}
          disabled={busy}
        />
      </label>
      {error ? <p className="error">{error}</p> : null}
      {status ? <p className="hint">{status}</p> : null}
      <button type="submit" className={`button ${forced ? "primary " : ""}wide`.trim()} disabled={busy}>
        {busy ? "Saving..." : "Set new password"}
      </button>
      {forced && onSignOut ? (
        <button type="button" className="button wide" onClick={onSignOut} disabled={busy}>
          Sign out
        </button>
      ) : null}
    </form>
  );

  if (!forced) {
    return form;
  }

  return (
    <main className="login">
      <h1>Set a new password</h1>
      <p className="hint">
        The first password was made for you. Choose your own before anything else. This device stays signed in.
      </p>
      {form}
    </main>
  );
}
