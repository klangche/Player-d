// The signed-in admin sets what a zone link offers without a sign-in.

import { useEffect, useState } from "react";
import { fetchShares, saveShare, type ZoneShare } from "../api";

const CLOSED: ZoneShare = { open: false, volume: false, sources: false, speakers: false };

const PARTS: { key: "volume" | "sources" | "speakers"; label: string }[] = [
  { key: "volume", label: "Volume and mute" },
  { key: "sources", label: "Source levels" },
  { key: "speakers", label: "Speaker levels" },
];

/** `path` is /z/<slug> or /g/<slug>. A linked zone only has a volume. */
export function ShareLink({ path }: { path: string }) {
  const link = path.slice(1);
  const linked = path.startsWith("/g/");
  const [share, setShare] = useState<ZoneShare | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = `${window.location.origin}${path}`;

  useEffect(() => {
    fetchShares().then(
      (all) => setShare(all[link] ?? CLOSED),
      (problem: Error) => setError(problem.message),
    );
  }, [link]);

  async function change(next: ZoneShare) {
    const before = share;
    setShare(next);
    setError(null);
    try {
      setShare(await saveShare(link, next));
    } catch (problem) {
      setShare(before);
      setError(problem instanceof Error ? problem.message : "Save failed.");
    }
  }

  return (
    <>
      <h2 className="section-title">Zone link</h2>
      <div className="list share">
        <p>
          <a href={url}>{url}</a>
        </p>
        {share ? (
          <>
            <label>
              <input
                type="checkbox"
                checked={share.open}
                // Opening starts with volume, the common case.
                onChange={(e) => change(e.target.checked ? { ...CLOSED, open: true, volume: true } : CLOSED)}
              />
              Open without sign-in
            </label>
            {share.open
              ? PARTS.filter((part) => !linked || part.key === "volume").map((part) => (
                  <label key={part.key}>
                    <input
                      type="checkbox"
                      checked={share[part.key]}
                      onChange={(e) => change({ ...share, [part.key]: e.target.checked })}
                    />
                    {part.label}
                  </label>
                ))
              : null}
          </>
        ) : null}
      </div>
      {error ? <p className="error">{error}</p> : null}
      <p className="hint">
        {share?.open
          ? "Anyone on this network with the link can see what is playing and use what is ticked."
          : "The link asks for a sign-in."}
      </p>
    </>
  );
}
