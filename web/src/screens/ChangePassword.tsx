import { useState } from "react";
import { changePassword } from "../api";
import { checkNewPassword, Field, useSubmit } from "./Account";

/** Current password, new password and a repeat, in Settings > Account. */
export function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const { error, busy, submit } = useSubmit();

  const save = submit(async () => {
    setStatus(null);
    checkNewPassword(next, repeat);
    await changePassword(current, next);
    setCurrent("");
    setNext("");
    setRepeat("");
    setStatus("Password changed. Your other devices must sign in again.");
  });

  return (
    <form onSubmit={save}>
      <Field label="Current password" type="password" autoComplete="current-password" value={current} onChange={setCurrent} disabled={busy} />
      <Field label="New password (at least 10 characters)" type="password" autoComplete="new-password" value={next} onChange={setNext} disabled={busy} />
      <Field label="New password again" type="password" autoComplete="new-password" value={repeat} onChange={setRepeat} disabled={busy} />
      {error ? <p className="error">{error}</p> : null}
      {status ? <p className="hint">{status}</p> : null}
      <button type="submit" className="button wide" disabled={busy}>
        {busy ? "Saving..." : "Set new password"}
      </button>
    </form>
  );
}
