// Shared test-build pieces: router, the ! marker, and small controls.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { dbLabel } from "./mock";

export function usePath(): string {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onChange = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onChange);
    return () => window.removeEventListener("popstate", onChange);
  }, []);
  return path;
}

export function navigate(to: string): void {
  window.history.pushState(null, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function Link({
  to,
  children,
  className,
  onClick,
}: {
  to: string;
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <a
      href={to}
      className={className}
      onClick={(event) => {
        event.preventDefault();
        onClick?.();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

type Report = (reason: string) => void;

const ReportContext = createContext<Report>(() => {});
export const useReport = () => useContext(ReportContext);

export function TestBuild({ children }: { children: ReactNode }) {
  const [reason, setReason] = useState<string | null>(null);
  const [banner, setBanner] = useState(true);
  const report = useCallback((next: string) => setReason(next), []);

  return (
    <ReportContext.Provider value={report}>
      {banner ? (
        <div className="banner">
          <span className="bang" aria-hidden>
            !
          </span>
          <p>
            <strong>Test build.</strong> Data is mock and resets on reload. A{" "}
            <span className="bang bang-inline" aria-hidden>
              !
            </span>{" "}
            marks something that is not built. Click it to see what is missing.
          </p>
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setBanner(false)}>
            ×
          </button>
        </div>
      ) : null}

      {children}

      {reason ? (
        <div className="modal-backdrop" onClick={() => setReason(null)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <h2>
              <span className="bang" aria-hidden>
                !
              </span>{" "}
              Not built yet
            </h2>
            <p>{reason}</p>
            <button type="button" className="button primary" onClick={() => setReason(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </ReportContext.Provider>
  );
}

export function NotYet({
  reason,
  children,
  className = "",
  label,
}: {
  reason: string;
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  const report = useReport();
  return (
    <button
      type="button"
      className={`notyet ${className}`.trim()}
      title={reason}
      aria-label={`${label ?? "Action"}: not built yet. ${reason}`}
      onClick={() => report(reason)}
    >
      {children}
      <span className="bang" aria-hidden>
        !
      </span>
    </button>
  );
}

export function Bang({ reason }: { reason: string }) {
  const report = useReport();
  return (
    <button
      type="button"
      className="bang bang-button"
      title={reason}
      aria-label={`Not built yet: ${reason}`}
      onClick={() => report(reason)}
    >
      !
    </button>
  );
}

export function LevelSlider({
  value,
  onChange,
  label,
  muted = false,
  compact = false,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  muted?: boolean;
  compact?: boolean;
}) {
  const step = (delta: number) => onChange(Math.max(0, Math.min(100, value + delta)));
  return (
    <div className={`level ${compact ? "level-compact" : ""} ${muted ? "is-muted" : ""}`.trim()}>
      <button type="button" className="level-step" aria-label={`${label}: minus`} onClick={() => step(-2)}>
        −
      </button>
      <input
        type="range"
        min={0}
        max={100}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <button type="button" className="level-step" aria-label={`${label}: plus`} onClick={() => step(2)}>
        +
      </button>
      <span className="level-value">{dbLabel(value, muted)}</span>
    </div>
  );
}

export function Art({ hue, size = "small", playing = false }: { hue: number; size?: "small" | "large"; playing?: boolean }) {
  return (
    <div
      className={`art art-${size} ${playing ? "is-playing" : ""}`.trim()}
      style={{ background: `linear-gradient(135deg, hsl(${hue} 55% 62%), hsl(${(hue + 60) % 360} 50% 40%))` }}
      aria-hidden
    >
      {playing ? <span className="spectrogram" aria-hidden /> : null}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`toggle ${checked ? "on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}
