import { useState } from "react";
import { newRecovery } from "../api";
import { emptyQuestions, Field, QuestionFields, RecoveryKey, useSubmit } from "./Account";

/** New questions and a new recovery key, in Settings > Account. */
export function Recovery({ username }: { username: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [questions, setQuestions] = useState(emptyQuestions);
  const [key, setKey] = useState<string | null>(null);
  const { error, busy, submit } = useSubmit();

  function close() {
    setOpen(false);
    setPassword("");
    setQuestions(emptyQuestions());
    setKey(null);
  }

  if (key) return <RecoveryKey username={username} recoveryKey={key} onDone={close} />;

  if (!open) {
    return (
      <div className="settings-row">
        <span>Recovery key and questions</span>
        <button type="button" className="button" onClick={() => setOpen(true)}>
          Replace
        </button>
      </div>
    );
  }

  return (
    <form className="add-form" onSubmit={submit(async () => setKey((await newRecovery(password, questions)).recoveryKey))}>
      <Field label="Current password" type="password" autoComplete="current-password" value={password} onChange={setPassword} disabled={busy} />
      <QuestionFields value={questions} onChange={setQuestions} disabled={busy} />
      {error ? <p className="error">{error}</p> : null}
      <div className="modal-actions">
        <button type="button" className="button" onClick={close} disabled={busy}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>Make new key</button>
      </div>
    </form>
  );
}
