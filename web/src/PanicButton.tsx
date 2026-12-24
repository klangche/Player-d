import { useEffect, useState } from "react";
import { fetchPanic, setPanic } from "./api";

/** How often a page checks whether someone else pressed PANIC. */
const POLL_MS = 2000;

/**
 * Stops all sound, from any screen, also before sign-in. Turning the
 * sound back on needs a signed-in user. It only reports "stopped" when
 * the zone app confirms it.
 */
export function PanicButton({ signedIn }: { signedIn: boolean }) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const check = () =>
      fetchPanic().then(
        (on) => {
          if (alive) setActive(on);
        },
        // No answer: keep the last known state.
        () => {},
      );
    void check();
    const timer = window.setInterval(check, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  async function change(on: boolean) {
    setError(null);
    try {
      setActive(await setPanic(on));
    } catch (problem) {
      if (on) {
        setError("PANIC failed: Player-d did not answer. Sound may still be playing.");
      } else {
        setError(problem instanceof Error ? problem.message : "Resume sound failed.");
      }
    }
  }

  return (
    <div className="panic">
      <button type="button" className="panic-button" onClick={() => void change(true)}>
        PANIC
      </button>
      {active && signedIn ? (
        <button type="button" className="panic-resume" onClick={() => void change(false)}>
          Resume sound
        </button>
      ) : null}
      {error || active ? (
        <p className="panic-status" role="alert">
          {error ?? (signedIn ? "All sound is stopped." : "All sound is stopped. Sign in to turn it on.")}
        </p>
      ) : null}
    </div>
  );
}
