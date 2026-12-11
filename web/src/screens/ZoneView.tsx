import { LAYOUT_LABEL, SOURCE_LABEL, type SourceKind, type Zone } from "../mock";
import { useStore } from "../store";
import { Spectrum } from "../Spectrum";
import { Art, Bang, Link, LevelSlider, NotYet, Toggle, useReport } from "../ui";

const SOURCE_REASON: Partial<Record<SourceKind, string>> = {
  spotify: "The Spotify Connect receiver is not built yet (step 5).",
  airplay: "The AirPlay receiver is not built yet (step 6).",
  tidal: "The Tidal Connect receiver is not built yet (step 7).",
  dante: "Live Dante input is not built yet (step 3).",
  all: "The All zones source is not built yet (step 10).",
};

function SourceChips({ zone }: { zone: Zone }) {
  const store = useStore();
  const report = useReport();
  const connected = new Set(zone.sources.map((source) => source.kind));

  return (
    <div className="chips">
      {(Object.keys(SOURCE_LABEL) as SourceKind[]).map((kind) => {
        if (kind === "all" && zone.slug === "all-zones") {
          return null;
        }
        const enabled = connected.has(kind);
        const active = zone.active === kind;
        const reason = SOURCE_REASON[kind] ?? "This source is not built yet.";
        return (
          <button
            key={kind}
            type="button"
            className={`chip ${active ? "active" : ""} ${enabled ? "" : "off"}`.trim()}
            title={enabled ? undefined : reason}
            onClick={() => (enabled ? store.setZone(zone.slug, { active: kind }) : report(reason))}
          >
            {SOURCE_LABEL[kind]}
            {!enabled ? (
              <span className="bang" aria-hidden>
                !
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function Mixer({ zone }: { zone: Zone }) {
  const store = useStore();
  if (zone.sources.length === 0) {
    return <p className="hint">No sources in this zone yet.</p>;
  }
  return (
    <div className="rows">
      {zone.sources.map((source) => (
        <div className="row" key={source.kind}>
          <span className="row-name">{SOURCE_LABEL[source.kind]}</span>
          <LevelSlider
            label={`${SOURCE_LABEL[source.kind]} level in ${zone.name}`}
            value={source.level}
            muted={source.muted}
            onChange={(level) => store.setSource(zone.slug, source.kind, { level, muted: false })}
          />
          <Toggle
            label={`Mute ${SOURCE_LABEL[source.kind]} in ${zone.name}`}
            checked={source.muted}
            onChange={(muted) => store.setSource(zone.slug, source.kind, { muted })}
          />
        </div>
      ))}
    </div>
  );
}

function Speakers({ zone }: { zone: Zone }) {
  const store = useStore();

  if (zone.speakers.length === 0) {
    return (
      <p className="hint">
        No speakers patched. Open <Link to="/setup/dante">Setup</Link> and patch an Rx channel.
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
                {speaker.device} · {LAYOUT_LABEL[speaker.layout]}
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

/** "All zones" view: each row sets that zone's max. It is the same value
 * as the zone card and the zone view, so all three stay in sync. */
function GroupMixer({ zone }: { zone: Zone }) {
  const store = useStore();
  return (
    <>
      <div className="rows">
        {store.zones
          .filter((item) => item.slug !== zone.slug)
          .map((target) => (
            <div className="row" key={target.slug}>
              <span className="row-name">{target.name}</span>
              <LevelSlider
                steppers
                label={`${target.name} max level`}
                value={target.master}
                muted={target.muted}
                onChange={(level) => store.setZone(target.slug, { master: level, muted: false })}
              />
              <Toggle
                label={`Mute ${target.name}`}
                checked={target.muted}
                onChange={(muted) => store.setZone(target.slug, { muted })}
              />
            </div>
          ))}
      </div>
      <p className="hint">
        These are the zone max levels. The All zones max above sets them all at
        once, and each zone follows it.
      </p>
    </>
  );
}

export function ZoneView({ slug }: { slug: string }) {
  const store = useStore();
  const zone = store.zone(slug);

  if (!zone) {
    return (
      <section className="screen">
        <p>Zone not found.</p>
        <Link to="/">Back to zones</Link>
      </section>
    );
  }

  const now = zone.playing[zone.active];
  const allZones = zone.slug === "all-zones";

  return (
    <section className="screen zone-view">
      <header className="screen-head">
        <Link to="/" className="icon-btn" aria-label="Back to zones">
          ‹
        </Link>
        <h1>{zone.name}</h1>
        <Bang reason="Zone structure is set in the stack YAML (step 2). Rename and delete come later." />
      </header>

      <div className="now-playing">
        {now ? (
          <div className="spectrum-wrap">
            <Spectrum hue={now.hue} seed={`${now.title}${now.album}`} playing={!zone.muted} />
            <Bang reason="The spectrum is a mock drawing. It is not the real audio signal; real metering comes with playback (steps 3 and 5 to 7)." />
          </div>
        ) : (
          <Art hue={200} size="large" />
        )}
        <div>
          <h2>{now ? now.title : "Nothing playing"}</h2>
          <p>{now ? `${now.artist} · ${now.album}` : "Pick a source below."}</p>
          {now ? <p className="via">via {SOURCE_LABEL[zone.active]} on "{zone.name}"</p> : null}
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
          label={`${zone.name} max level`}
          value={zone.master}
          muted={zone.muted}
          onChange={(level) => store.setZone(zone.slug, { master: level, muted: false })}
        />
        <Toggle
          label={`${zone.name} mute`}
          checked={zone.muted}
          onChange={(muted) => store.setZone(zone.slug, { muted })}
        />
      </div>
      <p className="hint">Max limits every source and speaker in this zone. It follows the All zones max.</p>

      <h2 className="section-title">Source</h2>
      <SourceChips zone={zone} />

      <h2 className="section-title">Mixer</h2>
      {allZones ? <GroupMixer zone={zone} /> : <Mixer zone={zone} />}

      <h2 className="section-title">Speakers</h2>
      {allZones ? (
        <p className="hint">The All zones view has one max level per zone, shown under Mixer.</p>
      ) : (
        <Speakers zone={zone} />
      )}
    </section>
  );
}
