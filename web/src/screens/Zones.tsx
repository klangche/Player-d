import { LAYOUT_LABEL, SOURCE_LABEL, type Zone } from "../mock";
import { useStore } from "../store";
import { Art, Link, LevelSlider, NotYet, Toggle } from "../ui";

function zoneSource(zone: Zone) {
  if (zone.slug === "all-zones") {
    const active = Object.values(zone.sends ?? {}).filter((level) => level > 0).length;
    return active > 0 ? "All zones feed" : "Nothing playing";
  }
  const now = zone.playing[zone.active];
  return now ? `${now.title} - ${now.artist}` : "Nothing playing";
}

export function Zones() {
  const store = useStore();

  return (
    <section className="screen">
      <header className="screen-head">
        <h1>Zones</h1>
        <Link to="/settings" className="icon-btn" aria-label="Settings">
          ⚙
        </Link>
      </header>

      <div className="zone-list">
        {store.zones.map((zone) => {
          const now = zone.playing[zone.active];
          const allZones = zone.slug === "all-zones";
          return (
            <article className={`card zone-card ${zone.muted ? "is-muted" : ""}`.trim()} key={zone.slug}>
              <Link to={`/z/${zone.slug}`} className="zone-card-main">
                <Art hue={allZones ? 205 : now?.hue ?? 200} />
                <div className="zone-card-text">
                  <h2>{zone.name}</h2>
                  <p>{zoneSource(zone)}</p>
                  {!allZones ? <span className="badge">{SOURCE_LABEL[zone.active]}</span> : null}
                </div>
              </Link>
              <div className="zone-card-controls">
                <NotYet
                  reason="Audio playback is not built yet. Steps 3 and 5 to 7 add the receivers and the mixer."
                  className="icon-btn play"
                  label="Play"
                >
                  {zone.muted ? "▶" : "❚❚"}
                </NotYet>
                <LevelSlider
                  compact
                  label={`${zone.name} volume`}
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
            </article>
          );
        })}
      </div>

      <p className="hint">
        Speaker layouts: {Object.values(LAYOUT_LABEL).join(", ")}. Levels are mock values.
      </p>
    </section>
  );
}
