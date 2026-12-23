// Everything before the app: first setup, sign in, forgotten password and
// the recovery key.

import { useState, type FormEvent, type ReactNode } from "react";
import {
  completeAccount,
  fetchRecoveryQuestions,
  resetWithAnswers,
  resetWithKey,
  setUpFirstUser,
  signIn,
  type AuthStatus,
  type QuestionAnswer,
} from "../api";

const QUESTIONS = [
  "What was your first pet called?",
  "In which town were you born?",
  "What was your first car?",
  "What is the name of your first school?",
  "What was your childhood nickname?",
  "What is your oldest cousin called?",
];

export function emptyQuestions(): QuestionAnswer[] {
  return QUESTIONS.slice(0, 3).map((question) => ({ question, answer: "" }));
}

/** A labelled input. */
export function Field({
  label,
  value,
  onChange,
  type = "text",
  autoComplete = "off",
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  disabled?: boolean;
}) {
  return (
    <label className="field">
      {label}
      <input
        type={type}
        autoComplete={autoComplete}
        autoCapitalize="none"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      />
    </label>
  );
}

export function QuestionFields({
  value,
  onChange,
  disabled,
}: {
  value: QuestionAnswer[];
  onChange: (value: QuestionAnswer[]) => void;
  disabled?: boolean;
}) {
  const set = (index: number, change: Partial<QuestionAnswer>) =>
    onChange(value.map((item, i) => (i === index ? { ...item, ...change } : item)));
  return (
    <>
      {value.map((item, index) => (
        <div className="question" key={index}>
          <label className="field">
            Question {index + 1}
            <select value={item.question} onChange={(event) => set(index, { question: event.target.value })} disabled={disabled}>
              {QUESTIONS.map((question) => (
                <option key={question}>{question}</option>
              ))}
            </select>
          </label>
          <Field label={`Answer ${index + 1}`} value={item.answer} onChange={(answer) => set(index, { answer })} disabled={disabled} />
        </div>
      ))}
    </>
  );
}

/** Shown once: the key is stored only as a hash. */
export function RecoveryKey({ username, recoveryKey, onDone }: { username: string; recoveryKey: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const file = `Player-d recovery key\nUsername: ${username}\nRecovery key: ${recoveryKey}\n\nUse "Forgot password" on the sign-in page. The key works once.\n`;
  return (
    <>
      <p className="hint">
        Save this key now. It is shown only once. It gets you back in when the username or password is forgotten.
      </p>
      <code className="recovery-key">{recoveryKey}</code>
      <a
        className="button primary wide"
        href={`data:text/plain;charset=utf-8,${encodeURIComponent(file)}`}
        download={`player-d-recovery-${username}.txt`}
        onClick={() => setSaved(true)}
      >
        Download recovery key
      </a>
      <button type="button" className="button wide" onClick={onDone}>
        {saved ? "Continue" : "I wrote it down, continue"}
      </button>
    </>
  );
}

function Page({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <main className="login">
      <h1>{title}</h1>
      {hint ? <p className="hint">{hint}</p> : null}
      {children}
    </main>
  );
}

/** Runs one call and keeps its error and busy state. */
export function useSubmit() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  function submit(action: () => Promise<void>) {
    return async (event?: FormEvent) => {
      event?.preventDefault();
      setError(null);
      setBusy(true);
      try {
        await action();
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : "Something went wrong.");
      } finally {
        setBusy(false);
      }
    };
  }
  return { error, busy, submit };
}

export function checkNewPassword(password: string, repeat: string): void {
  if (password.length < 10) throw new Error("Use at least 10 characters.");
  if (password !== repeat) throw new Error("The two new passwords do not match.");
}

/** The first visit (create the super admin) and the first sign-in of a new user. */
export function Setup({ status, onDone, onSignOut }: { status: AuthStatus; onDone: () => void; onSignOut?: () => void }) {
  const first = status.setupNeeded;
  const needsPassword = first || status.mustChange;
  const [code, setCode] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [questions, setQuestions] = useState(emptyQuestions);
  const [result, setResult] = useState<{ username: string; recoveryKey: string } | null>(null);
  const { error, busy, submit } = useSubmit();

  const save = submit(async () => {
    if (needsPassword) checkNewPassword(password, repeat);
    setResult(
      first
        ? await setUpFirstUser({ code, username, password, questions })
        : await completeAccount({ newPassword: password, questions }),
    );
  });

  if (result) {
    return (
      <Page title="Your recovery key">
        <RecoveryKey {...result} onDone={onDone} />
      </Page>
    );
  }

  return (
    <Page
      title={first ? "Welcome to Player-d" : "Set up your account"}
      hint={
        first
          ? "Create the super admin. This account manages everything, including other users."
          : needsPassword
            ? "Choose your own password and three recovery questions."
            : "Choose three recovery questions, in case you forget your password."
      }
    >
      <form onSubmit={save}>
        {first && status.setupCodeRequired ? (
          <Field label="Setup code (PLAYERD_ADMIN_PASSWORD)" type="password" value={code} onChange={setCode} disabled={busy} />
        ) : null}
        {first ? <Field label="Username" autoComplete="username" value={username} onChange={setUsername} disabled={busy} /> : null}
        {needsPassword ? (
          <>
            <Field label="New password (at least 10 characters)" type="password" autoComplete="new-password" value={password} onChange={setPassword} disabled={busy} />
            <Field label="New password again" type="password" autoComplete="new-password" value={repeat} onChange={setRepeat} disabled={busy} />
          </>
        ) : null}
        <QuestionFields value={questions} onChange={setQuestions} disabled={busy} />
        {error ? <p className="error">{error}</p> : null}
        <button type="submit" className="button primary wide" disabled={busy}>
          {busy ? "Saving..." : first ? "Create account" : "Save"}
        </button>
        {onSignOut ? (
          <button type="button" className="button wide" onClick={onSignOut} disabled={busy}>
            Sign out
          </button>
        ) : null}
      </form>
    </Page>
  );
}

export function Login({
  live,
  onSignedIn,
}: {
  /** true = the zone app answers and checks the password. */
  live: boolean;
  onSignedIn: () => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [forgot, setForgot] = useState(false);
  const { error, busy, submit } = useSubmit();

  const save = submit(async () => {
    if (live) await signIn(username, password);
    else if (password.length === 0) throw new Error("Type any password to see the demo.");
    onSignedIn();
  });

  if (forgot) return <Forgot onBack={() => setForgot(false)} />;

  return (
    <Page title="Player-d" hint="Sign in to control the zones.">
      <form onSubmit={save}>
        <Field label="Username" autoComplete="username" value={username} onChange={setUsername} disabled={busy} />
        <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={setPassword} disabled={busy} />
        {error ? <p className="error">{error}</p> : null}
        <button type="submit" className="button primary wide" disabled={busy}>
          {busy ? "Signing in..." : "Sign in"}
        </button>
        {live ? (
          <button type="button" className="button wide" onClick={() => setForgot(true)} disabled={busy}>
            Forgot password or username
          </button>
        ) : null}
      </form>
      {live ? null : <p className="hint">Demo: the zone app does not answer, so any password works and nothing is stored.</p>}
    </Page>
  );
}

function Forgot({ onBack }: { onBack: () => void }) {
  const [way, setWay] = useState<"key" | "questions">("key");
  const [key, setKey] = useState("");
  const [username, setUsername] = useState("");
  const [questions, setQuestions] = useState<string[] | null>(null);
  const [answers, setAnswers] = useState(["", "", ""]);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [result, setResult] = useState<{ username: string; recoveryKey: string } | null>(null);
  const { error, busy, submit } = useSubmit();

  const asking = way === "questions" && !questions;
  const save = submit(async () => {
    if (asking) {
      setQuestions(await fetchRecoveryQuestions(username));
      return;
    }
    checkNewPassword(password, repeat);
    setResult(way === "key" ? await resetWithKey(key, password) : await resetWithAnswers(username, answers, password));
  });

  if (result) {
    return (
      <Page title="Password changed" hint={`Your username is ${result.username}. Sign in with the new password.`}>
        <RecoveryKey {...result} onDone={onBack} />
      </Page>
    );
  }

  return (
    <Page title="Get back in" hint="Use your recovery key, or answer your three questions.">
      <form onSubmit={save}>
        <label className="field">
          Recover with
          <select value={way} onChange={(event) => setWay(event.target.value as "key" | "questions")} disabled={busy}>
            <option value="key">Recovery key</option>
            <option value="questions">Three questions</option>
          </select>
        </label>
        {way === "key" ? (
          <Field label="Recovery key" value={key} onChange={setKey} disabled={busy} />
        ) : (
          <Field
            label="Username"
            autoComplete="username"
            value={username}
            onChange={(value) => {
              setUsername(value);
              setQuestions(null);
            }}
            disabled={busy}
          />
        )}
        {way === "questions" && questions
          ? questions.map((question, index) => (
              <Field
                key={question}
                label={question}
                value={answers[index]}
                onChange={(value) => setAnswers(answers.map((old, i) => (i === index ? value : old)))}
                disabled={busy}
              />
            ))
          : null}
        {asking ? null : (
          <>
            <Field label="New password (at least 10 characters)" type="password" autoComplete="new-password" value={password} onChange={setPassword} disabled={busy} />
            <Field label="New password again" type="password" autoComplete="new-password" value={repeat} onChange={setRepeat} disabled={busy} />
          </>
        )}
        {error ? <p className="error">{error}</p> : null}
        <button type="submit" className="button primary wide" disabled={busy}>
          {asking ? "Show my questions" : "Set new password"}
        </button>
        <button type="button" className="button wide" onClick={onBack} disabled={busy}>
          Back to sign in
        </button>
      </form>
    </Page>
  );
}
