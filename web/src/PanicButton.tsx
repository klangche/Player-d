import { useEffect, useRef, useState } from "react";
import { fetchPanic, setPanic, type PanicState } from "./api";

/** How often a page checks whether someone else pressed PANIC. */
const POLL_MS = 2000;

/**
 * One toggle: press to stop all sound, press again to unmute. No sign-in
 * needed. An admin can take it off a page; the "stopped" message still
 * shows there. It only looks pressed when the zone app confirms it.
 */
export function PanicButton({ page }: { page: string }) {
  const [active, setActive] = useState(false);
  /** The zone app's answer for one page; null until the first one. */
  const [answer, setAnswer] = useState<{ page: string; button: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Counts presses, so a check sent before a press cannot undo it. */
  const presses = useRef(0);

  useEffect(() => {
    let alive = true;
    const check = () => {
      const sent = presses.current;
      return fetchPanic(page).then(
        (state: PanicState) => {
          if (!alive) return;
          if (sent === presses.current) setActive(state.active);
          setAnswer({ page, button: state.button });
        },
        // No answer: keep what is known. A page never answered shows the
        // button, so PANIC is not lost when the app is slow or down.
        () => {
          if (alive) setAnswer((last) => (last?.page === page ? last : { page, button: true }));
        },
      );
    };
    void check();
    const timer = window.setInterval(check, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [page]);

  async function change(on: boolean) {
    setError(null);
    presses.current += 1;
    try {
      const now = await setPanic(on);
      presses.current += 1;
      setActive(now);
    } catch (problem) {
      if (on) {
        setError("PANIC failed: Player-d did not answer. Sound may still be playing.");
      } else {
        setError(problem instanceof Error ? problem.message : "Unmute failed.");
      }
    }
  }

  const button = answer?.page === page && answer.button;
  return (
    <div className="panic">
      {button ? (
        <button
          type="button"
          className="panic-button"
          aria-pressed={active}
          // The second click of a double click must not unmute again.
          onClick={(event) => {
            if (event.detail <= 1) void change(!active);
          }}
        >
          PANIC
        </button>
      ) : null}
      {error || active ? (
        <p className="panic-status" role="alert">
          {error ?? "All sound is stopped."}
        </p>
      ) : null}
    </div>
  );
}
