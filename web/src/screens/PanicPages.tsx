// The admin picks which pages show the PANIC button.

import { useEffect, useState } from "react";
import { fetchPanicHidden, savePanicPage } from "../api";
import { useStore } from "../store";

const FIXED = [
  ["login", "Sign in"],
  ["zones", "Zones"],
  ["mixer", "Mixer"],
  ["places", "Places"],
  ["speakers", "Speakers"],
  ["settings", "Settings"],
];

export function PanicPages() {
  const store = useStore();
  const [hidden, setHidden] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchPanicHidden().then(setHidden, (problem: Error) => setError(problem.message));
  }, []);

  async function change(page: string, button: boolean) {
    setError(null);
    try {
      setHidden(await savePanicPage(page, button));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Save failed.");
    }
  }

  const pages = [
    ...FIXED,
    ...store.zones.map((zone) => [`z/${zone.slug}`, `${zone.name} zone link`]),
    ...store.groups.map((group) => [`g/${group.slug}`, `${group.name} linked zone link`]),
  ];

  return (
    <div className="share">
      <p className="hint">
        Pages that show PANIC and Resume sound. Anyone who sees them can use them, without signing in.
      </p>
      {hidden
        ? pages.map(([page, label]) => (
            <label key={page}>
              <input type="checkbox" checked={!hidden.includes(page)} onChange={(e) => change(page, e.target.checked)} />
              {label}
            </label>
          ))
        : null}
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
