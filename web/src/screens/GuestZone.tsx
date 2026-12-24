// The zone link without a sign-in: only what the admin opened.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { changeGuestZone, fetchGuestZone, type GuestChange, type GuestLevel, type GuestZone as Zone } from "../api";
import { SOURCE_LABEL, type SourceKind } from "../mock";
import { LevelSlider, MuteButton } from "../ui";

/** The zone with one change applied, so a slider does not jump back while saving. */
function apply(zone: Zone, change: GuestChange): Zone {
  const set = (list: GuestLevel[] | null, next?: GuestLevel) =>
    next && list ? list.map((item) => (item.id === next.id ? { ...item, ...next } : item)) : list;
  return {
    ...zone,
    volume: zone.volume && {
      master: change.master ?? zone.volume.master,
      muted: change.muted ?? ((zone.linked || change.master === undefined) && zone.volume.muted),
    },
    sources: set(zone.sources, change.source),
    speakers: set(zone.speakers, change.speaker),
  };
}

export function GuestZone({ link, login }: { link: string; login: ReactNode }) {
  /** undefined = loading, null = closed. */
  const [zone, setZone] = useState<Zone | null | undefined>(undefined);
  const [signIn, setSignIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Changes waiting to be sent, one per control: the latest wins. */
  const pending = useRef(new Map<string, GuestChange>());
  const sending = useRef(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchGuestZone(link).then(
        (next) => {
          if (!alive || sending.current) return;
          setZone(next);
          setError(null);
        },
        (problem: Error) => {
          if (alive) setError(problem.message);
        },
      );
    void load();
    const timer = setInterval(() => void load(), 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [link]);

  async function send(control: string, change: GuestChange) {
    setZone((current) => current && apply(current, change));
    pending.current.set(control, change);
    if (sending.current) return;
    sending.current = true;
    try {
      let saved: Zone | undefined;
      for (const [key, next] of pending.current) {
        pending.current.delete(key);
        saved = await changeGuestZone(link, next);
      }
      if (saved) setZone(saved);
      setError(null);
    } catch (problem) {
      pending.current.clear();
      setError(problem instanceof Error ? problem.message : "Change failed.");
    } finally {
      sending.current = false;
    }
  }

  if (signIn || zone === null) return <>{login}</>;
  if (zone === undefined) {
    return (
      <main className="login">
        <p className={error ? "error" : "hint"}>{error ?? "Loading..."}</p>
      </main>
    );
  }

  const rows = (title: string, kind: "source" | "speaker", list: GuestLevel[] | null) =>
    list && list.length > 0 ? (
      <>
        <h2 className="section-title">{title}</h2>
        <ul className="list">
          {list.map((item) => {
            const label = item.label ?? SOURCE_LABEL[item.id as SourceKind];
            const change = (level: number, muted: boolean) =>
              send(`${kind}:${item.id}`, { [kind]: { id: item.id, level, muted } });
            return (
              <li className="level-row" key={item.id}>
                <span>{label}</span>
                <LevelSlider
                  label={`${label} level`}
                  value={item.level}
                  muted={item.muted}
                  onChange={(level) => change(level, false)}
                />
                <MuteButton label={label} muted={item.muted} onChange={(muted) => change(item.level, muted)} />
              </li>
            );
          })}
        </ul>
      </>
    ) : null;

  const { track, volume } = zone;

  return (
    <div className="app zone-mode">
      <main className="content">
        <section className="screen zone-view">
          <header className="screen-head">
            <h1>{zone.name}</h1>
            {volume ? (
              <MuteButton label={zone.name} muted={volume.muted} onChange={(muted) => send("mute", { muted })} />
            ) : null}
          </header>
          {error ? <p className="error" role="alert">{error}</p> : null}
          {volume ? (
            <LevelSlider
              steppers
              label={`${zone.name} volume`}
              value={volume.master}
              muted={volume.muted}
              onChange={(master) => send("master", { master })}
            />
          ) : null}

          {zone.linked ? null : (
            <>
              <h2 className="section-title">Now playing</h2>
              <div className="list now-playing">
                {track?.cover ? <img src={track.cover} alt="" width={64} height={64} /> : null}
                <p>
                  <strong>{track ? track.name : "Nothing playing"}</strong>
                  {track ? (
                    <small>
                      {track.artists.split("\n").join(", ")} · {track.album}
                    </small>
                  ) : null}
                </p>
              </div>
            </>
          )}

          {rows("Source levels", "source", zone.sources)}
          {rows("Speakers", "speaker", zone.speakers)}

          <p className="guest-sign-in">
            <button type="button" className="button" onClick={() => setSignIn(true)}>
              Sign in
            </button>
          </p>
        </section>
      </main>
    </div>
  );
}
