// Shared test-build pieces: router, the ! marker, and small controls.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { MIN_DB, formatDb, stepDb } from "./volume";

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
            <strong>Test build.</strong> Places, levels, the active source, the Dante map and linked zones save in the
            zone app; speakers, sources and now playing are mock data. A{" "}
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
  steppers = false,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  muted?: boolean;
  compact?: boolean;
  steppers?: boolean;
}) {
  const db = muted ? `${formatDb(value)}, muted` : formatDb(value);
  const step = (delta: number) => onChange(stepDb(value, delta));
  const fill = ((value - MIN_DB) / (0 - MIN_DB)) * 100;
  return (
    <div className={`level ${compact ? "level-compact" : ""} ${muted ? "is-muted" : ""}`.trim()}>
      {steppers ? (
        <button
          type="button"
          className="level-step"
          aria-label={`${label}: 1 dB quieter`}
          title="1 dB quieter"
          onClick={() => step(-1)}
          disabled={value <= MIN_DB}
        >
          −
        </button>
      ) : null}
      <input
        type="range"
        min={MIN_DB}
        max={0}
        step={1}
        value={value}
        aria-label={`${label} (${db})`}
        aria-valuetext={db}
        style={{ "--level": `${fill}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="level-value">{muted ? "Mute" : formatDb(value)}</span>
      {steppers ? (
        <button
          type="button"
          className="level-step"
          aria-label={`${label}: 1 dB louder`}
          title="1 dB louder"
          onClick={() => step(1)}
          disabled={value >= 0}
        >
          +
        </button>
      ) : null}
    </div>
  );
}

export function Art({
  hue,
  size = "small",
  children,
}: {
  hue: number;
  size?: "small" | "large";
  children?: ReactNode;
}) {
  return (
    <div
      className={`art art-${size}`.trim()}
      style={{ background: `linear-gradient(135deg, hsl(${hue} 55% 62%), hsl(${(hue + 60) % 360} 50% 40%))` }}
      aria-hidden
    >
      {children}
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

/** Three bars that move while a zone plays. */
export function Playing({ label }: { label: string }) {
  return (
    <span className="eq" role="img" aria-label={label}>
      <span />
      <span />
      <span />
    </span>
  );
}

/** Navigation icons: one stroke weight, 24 px grid. */
export function NavIcon({ name }: { name: "zones" | "mixer" | "places" | "setup" | "settings" }) {
  const paths = {
    zones: (
      <>
        <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
        <path d="M9 9.2v5.6l4.6-2.8z" />
      </>
    ),
    mixer: (
      <>
        <path d="M4 6h6M14 6h6M4 12h2M10 12h4M18 12h2M4 18h10M18 18h2" />
        <circle cx="12" cy="6" r="2" />
        <circle cx="8" cy="12" r="2" />
        <circle cx="16" cy="18" r="2" />
      </>
    ),
    places: (
      <>
        <path d="M4 20V6.5L12 3l8 3.5V20" />
        <path d="M9 20v-5h6v5M9 10.5h.01M15 10.5h.01" />
      </>
    ),
    setup: (
      <>
        <path d="M4 8h10M18 8h2M4 16h4M12 16h8" />
        <circle cx="16" cy="8" r="2" />
        <circle cx="10" cy="16" r="2" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3.6v2.1M12 18.3v2.1M20.4 12h-2.1M5.7 12H3.6M18 6l-1.5 1.5M7.5 16.5 6 18M18 18l-1.5-1.5M7.5 7.5 6 6" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {paths[name]}
    </svg>
  );
}
