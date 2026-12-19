import { useState } from "react";
import { LAYOUT_LABEL, SOURCE_LABEL, type SourceKind, type Zone } from "../mock";
import { placeComplete } from "../places";
import { useStore, type AnyZone } from "../store";
import { Spectrum } from "../Spectrum";
import { MIN_DB } from "../volume";
import { Art, Bang, Link, LevelSlider, NotYet, Toggle, useReport } from "../ui";

const SOURCE_REASON: Partial<Record<SourceKind, string>> = {
  spotify: "The Spotify Connect receiver is not built yet (step 5).",
  airplay: "The AirPlay receiver is not built yet (step 6).",
  tidal: "The Tidal Connect receiver is not built yet (step 7).",
  dante: "Live Dante input is not built yet (step 3).",
  all: "The linked-zones source is not built yet (step 10).",
};

function SourceChips({ kind, sources, active, onPick }: {
  kind: string;
  sources: AnyZone["sources"];
  active: SourceKind;
  onPick: (kind: SourceKind) => void;
}) {
  const report = useReport();
  const connected = new Set(sources.map((s) => s.kind));
  return (
    <div className="chips">
      {(Object.keys(SOURCE_LABEL) as SourceKind[]).map((source) => {
        if (source === "all" && kind === "all-zones") return null;
        const enabled = connected.has(source);
        const isActive = active === source;
        const reason = SOURCE_REASON[source] ?? "This source is not built yet.";
        return (
          <button
            key={source}
            type="button"
            className={`chip ${isActive ? "active" : ""} ${enabled ? "" : "off"}`.trim()}
            title={enabled ? undefined : reason}
            onClick={() => (enabled ? onPick(source) : report(reason))}
          >
            {SOURCE_LABEL[source]}
            {!enabled ? <span className="bang" aria-hidden>!</span> : null}
          </button>
        );
      })}
    </div>
  );
}

function MixerRows({ zone, slug }: { zone: Zone; slug: string }) {
  const store = useStore();
  if (zone.sources.length === 0) return <p className="hint">No sources in this zone yet.</p>;
  return (
    <div className="rows">
      {zone.sources.map((source) => (
        <div className="row" key={source.kind}>
          <span className="row-name">{SOURCE_LABEL[source.kind]}</span>
          <LevelSlider
            label={`${SOURCE_LABEL[source.kind]} level in ${zone.name}`}
            value={source.level}
            muted={source.muted}
            onChange={(level) => store.setSource(slug, source.kind, { level, muted: false })}
          />
          <Toggle
            label={`Mute ${SOURCE_LABEL[source.kind]} in ${zone.name}`}
            checked={source.muted}
            onChange={(muted) => store.setSource(slug, source.kind, { muted })}
          />
        </div>
      ))}
    </div>
  );
}

function SpeakerRows({ zone }: { zone: Zone }) {
  const store = useStore();
  if (zone.speakers.length === 0) {
    return (
      <p className="hint">
        No Dante speakers mapped. Open <Link to="/setup/dante">Setup · Dante manager</Link> and map a speaker.
      </p>
    );
  }
  return (
    <div className="rows">
      {zone.speakers.map((speaker) => (
        <div className="row" key={speaker.id}>
          <span className="row-name">
            <span className={`signal ${speaker.signal && !speaker.muted ? "live" : ""}`} />
            <span className="row-text">
              {speaker.label}
              <small>
                {speaker.device} (Dante speaker) · {LAYOUT_LABEL[speaker.layout]}
              </small>
            </span>
          </span>
          <LevelSlider
            label={`${speaker.label} level in ${zone.name}`}
            value={speaker.level}
            muted={speaker.muted}
            onChange={(level) => store.setSpeaker(zone.slug, speaker.id, { level, muted: false })}
          />
          <Toggle
            label={`Mute ${speaker.label}`}
            checked={speaker.muted}
            onChange={(muted) => store.setSpeaker(zone.slug, speaker.id, { muted })}
          />
        </div>
      ))}
    </div>
  );
}

export function ZoneView({ slug }: { slug: string }) {
  const store = useStore();
  const zone = store.zone(slug);
  const group = store.group(slug);
  const [newName, setNewName] = useState("");
  const [renameMsg, setRenameMsg] = useState<string | null>(null);

  const item: AnyZone | undefined = group ?? zone;
  if (!item) {
    return (
      <section className="screen">
        <p>Zone not found.</p>
        <Link to="/">Back to zones</Link>
      </section>
    );
  }

  const now = item.playing[item.active];
  const playing = group
    ? Object.values(group.sends).some((level) => level > MIN_DB)
    : Boolean(now);
  const memberZones = group ? store.zonesIn(group.slug) : [];
  const linked = zone ? store.linked(zone.slug) : [];
  const place = zone ? store.place(zone.slug) : undefined;

  const setMaster = (level: number) =>
    group ? store.setGroup(group.slug, { master: level, muted: false }) : store.setZone(zone!.slug, { master: level, muted: false });
  const setMuted = (muted: boolean) =>
    group ? store.setGroup(group.slug, { muted }) : store.setZone(zone!.slug, { muted });

  return (
    <section className="screen zone-view">
      <header className="screen-head">
        <Link to="/" className="icon-btn" aria-label="Back to zones">
          ‹
        </Link>
        <h1>{item.name}</h1>
        <Bang reason={group ? "Linked zones play in every zone of the group. Real sync needs the mixer (step 10)." : "Zone name and Dante map live in the app. Rename below; map speakers in Setup."} />
      </header>

      {place && placeComplete(place) ? (
        <p className="hint">
          {place.building} · {place.floor} · {place.room} · <Link to="/places">Places</Link>
        </p>
      ) : null}

      <div className="now-playing">
        {now ? (
          <div className="spectrum-wrap">
            <Spectrum hue={now.hue} seed={`${now.title}${now.album}`} playing={!item.muted} />
            <Bang reason="The spectrum is a mock drawing. It is not the real audio signal; real metering comes with playback (steps 3 and 5 to 7)." />
          </div>
        ) : (
          <Art hue={200} size="large" />
        )}
        <div>
          <h2>{now ? now.title : "Nothing playing"}</h2>
          <p>{now ? `${now.artist} · ${now.album}` : "Pick a source below."}</p>
          {now ? <p className="via">via {SOURCE_LABEL[item.active]} on "{item.name}"</p> : null}
          {group ? (
            <p className="hint">
              Linked zones: {memberZones.map((z) => z.name).join(", ") || "none"}. Each zone still works alone.
            </p>
          ) : linked.length > 0 ? (
            <p className="hint">
              Linked to "{store.group(zone!.groupSlug!)?.name}" with: {linked.map((z) => z.name).join(", ")}
            </p>
          ) : null}
        </div>
      </div>

      <div className="transport">
        <NotYet reason="Play and pause need a receiver and the mixer (steps 3 and 5 to 7)." className="play" label="Play">
          ▶
        </NotYet>
      </div>

      <div className="master">
        <LevelSlider
          steppers
          label={`${item.name} max level`}
          value={item.master}
          muted={item.muted}
          onChange={setMaster}
        />
        <Toggle label={`${item.name} mute`} checked={item.muted} onChange={setMuted} />
      </div>
      <p className="hint">
        {group
          ? "This is the linked zone max. Each zone in it still has its own max."
          : "Max limits every source and speaker in this zone."}
      </p>

      <h2 className="section-title">Source</h2>
      <SourceChips
        kind={item.slug}
        sources={item.sources}
        active={item.active}
        onPick={(kind) => (group ? store.setGroup(group.slug, { active: kind }) : store.setZone(zone!.slug, { active: kind }))}
      />

      {group ? (
        <>
          <h2 className="section-title">Mixer — level per zone</h2>
          <div className="rows">
            {memberZones.map((target) => {
              const level = group.sends[target.slug] ?? MIN_DB;
              return (
                <div className="row" key={target.slug}>
                  <span className="row-name">{target.name}</span>
                  <LevelSlider
                    label={`${item.name} level to ${target.name}`}
                    value={level}
                    onChange={(next) => store.setSend(group.slug, target.slug, next)}
                  />
                </div>
              );
            })}
          </div>
          <p className="hint">Each zone in the linked zone has its own level here.</p>

          <h2 className="section-title">Speakers</h2>
          <p className="hint">The linked zone sends to the speakers of its zones.</p>

          <h2 className="section-title">Linked zone name</h2>
          <div className="link-row">
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={item.name} aria-label="New linked zone name" />
            <button
              type="button"
              className="button"
              disabled={!newName.trim()}
              onClick={() => { store.renameGroup(group.slug, newName); setNewName(""); }}
            >
              Rename
            </button>
            <button type="button" className="button danger" onClick={() => store.unlinkGroup(group.slug)}>
              Unlink zones
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 className="section-title">Mixer</h2>
          <MixerRows zone={zone!} slug={zone!.slug} />
          <h2 className="section-title">Speakers (Dante)</h2>
          <SpeakerRows zone={zone!} />
          <h2 className="section-title">Zone name</h2>
          <div className="link-row">
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={zone!.name} aria-label="New zone name" />
            <button
              type="button"
              className="button"
              disabled={!newName.trim()}
              onClick={async () => {
                const error = await store.renameZone(zone!.slug, newName);
                setRenameMsg(error ?? "Zone renamed.");
                if (!error) setNewName("");
              }}
            >
              Rename zone
            </button>
          </div>
          <p className="hint">
            {renameMsg ?? "Move this zone to another linked group in Zones, or unlink there."} Building, floor, room and the
            room map are set in <Link to="/places">Places</Link>.
          </p>
        </>
      )}
    </section>
  );
}
