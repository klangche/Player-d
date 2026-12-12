import { LAYOUT_LABEL, SOURCE_LABEL, type Zone } from "../mock";
import { Spectrum } from "../Spectrum";
import { MIN_DB } from "../volume";
import { useStore } from "../store";
import { Art, Link, LevelSlider, Toggle } from "../ui";

function zoneSource(zone: Zone, zones: Zone[]) {
  if (zone.slug === "all-zones") {
    const feeds = zones.filter(
      (item) =>
        item.slug !== zone.slug &&
        item.sources.some((source) => source.kind === "all" && source.level > MIN_DB),
    ).length;
    return feeds > 0 ? `${feeds} zones follow this max` : "Nothing playing";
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
          // The All zones card shows the spectrum when any zone plays.
          const feed = allZones
            ? store.zones.find((item) => item.slug !== zone.slug && item.playing[item.active] && !item.muted)
            : undefined;
          const spectrum = now ?? (feed ? feed.playing[feed.active] : undefined);
          return (
            <article className={`card zone-card ${zone.muted ? "is-muted" : ""}`.trim()} key={zone.slug}>
              <Link to={`/z/${zone.slug}`} className="zone-card-main">
                <Art hue={spectrum?.hue ?? 200}>
                  {spectrum ? (
                    <Spectrum
                      compact
                      hue={spectrum.hue}
                      seed={`${spectrum.title}${spectrum.album}`}
                      playing={!zone.muted && !(feed?.muted ?? false)}
                    />
                  ) : null}
                </Art>
                <div className="zone-card-text">
                  <h2>{zone.name}</h2>
                  <p>{zoneSource(zone, store.zones)}</p>
                  {!allZones ? <span className="badge">{SOURCE_LABEL[zone.active]}</span> : null}
                </div>
              </Link>
              <div className="zone-card-controls">
                <LevelSlider
                  compact
                  steppers
                  label={`${zone.name} max volume`}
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
        Max is the zone volume in dB. "All zones" sets the max of every zone, and
        each zone follows it. Speaker layouts: {Object.values(LAYOUT_LABEL).join(", ")}.
      </p>
    </section>
  );
}
