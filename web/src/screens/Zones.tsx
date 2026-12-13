import { useState } from "react";
import { LAYOUT_LABEL, SOURCE_LABEL, type ZoneGroup } from "../mock";
import { Spectrum } from "../Spectrum";
import { MIN_DB } from "../volume";
import { useStore, type AnyZone } from "../store";
import { Art, Link, LevelSlider, Playing, Toggle } from "../ui";

function isGroup(item: AnyZone): item is ZoneGroup {
  return "sends" in item && !(item as { speakers?: unknown }).speakers;
}

export function Zones() {
  const store = useStore();
  const [linkName, setLinkName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [linkMsg, setLinkMsg] = useState<string | null>(null);

  function togglePick(slug: string) {
    setPicked((current) => (current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug]));
  }

  function createLinked() {
    if (picked.length < 2) {
      setLinkMsg("Pick at least two zones to link.");
      return;
    }
    const slug = store.createGroup(linkName, picked);
    setLinkMsg(`Linked zone "${linkName.trim() || "Linked zones"}" created (${slug}). Zones still work alone.`);
    setLinkName("");
    setPicked([]);
  }

  return (
    <section className="screen">
      <header className="screen-head">
        <h1>Zones</h1>
        <Link to="/settings" className="icon-btn" aria-label="Settings">
          ⚙
        </Link>
      </header>

      <div className="zone-list">
        {store.allZones().map((item) => {
          const group = isGroup(item);
          const now = item.playing[item.active];
          const playing = group
            ? Object.values(item.sends).some((level) => level > MIN_DB)
            : Boolean(now);
          const zones = group ? store.zonesIn(item.slug) : [];
          const linkedName = !group && item.groupSlug
            ? store.group(item.groupSlug)?.name
            : undefined;
          return (
            <article className={`card zone-card ${item.muted ? "is-muted" : ""}`.trim()} key={item.slug}>
              <Link to={`/z/${item.slug}`} className="zone-card-main">
                <Art hue={group ? 205 : now?.hue ?? 200}>
                  {!group && now ? (
                    <Spectrum
                      compact
                      hue={now.hue}
                      seed={`${now.title}${now.album}`}
                      playing={!item.muted}
                    />
                  ) : null}
                </Art>
                <div className="zone-card-text">
                  <h2>
                    {item.name}
                    {playing && !item.muted ? <Playing label="Playing" /> : null}
                  </h2>
                  <p>
                    {group
                      ? zones.length > 0
                        ? `${zones.map((z) => z.name).join(" + ")}`
                        : "Nothing playing"
                      : now
                        ? `${now.title} - ${now.artist}`
                        : "Nothing playing"}
                  </p>
                  <span className="badge">
                    {group
                      ? "Linked zones"
                      : linkedName === SOURCE_LABEL[item.active]
                        ? `${SOURCE_LABEL[item.active]} source`
                        : `${SOURCE_LABEL[item.active]}${linkedName ? ` · in ${linkedName}` : ""}`}
                  </span>
                </div>
              </Link>
              <div className="zone-card-controls">
                <LevelSlider
                  compact
                  steppers
                  label={`${item.name} max volume`}
                  value={item.master}
                  muted={item.muted}
                  onChange={(level) =>
                    group
                      ? store.setGroup(item.slug, { master: level, muted: false })
                      : store.setZone(item.slug, { master: level, muted: false })
                  }
                />
                <Toggle
                  label={`${item.name} mute`}
                  checked={item.muted}
                  onChange={(muted) =>
                    group ? store.setGroup(item.slug, { muted }) : store.setZone(item.slug, { muted })
                  }
                />
              </div>
              {group ? (
                <div className="group-actions">
                  <Link to={`/z/${item.slug}`} className="button">
                    Open linked zone
                  </Link>
                  <button type="button" className="button danger" onClick={() => store.unlinkGroup(item.slug)}>
                    Unlink zones
                  </button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

      <section className="card settings-card link-card">
        <h2>Link zones freely</h2>
        <p className="hint">
          Any zones can join a combined zone with any name. Linked zones still work alone. Pick zones, type a name,
          then link.
        </p>
        <div className="link-picks">
          {store.zones.map((zone) => (
            <label key={zone.slug} className="link-pick">
              <input
                type="checkbox"
                checked={picked.includes(zone.slug)}
                onChange={() => togglePick(zone.slug)}
              />
              <span>
                {zone.name}
                {zone.groupSlug ? (
                  <small> · in {store.group(zone.groupSlug)?.name ?? zone.groupSlug}</small>
                ) : null}
              </span>
            </label>
          ))}
        </div>
        <label className="field">
          Combined zone name
          <input
            value={linkName}
            onChange={(e) => setLinkName(e.target.value)}
            placeholder="All zones, Party, Garden party…"
          />
        </label>
        <button
          type="button"
          className="button primary wide"
          onClick={createLinked}
          disabled={picked.length < 2}
        >
          Link zones ({picked.length} picked)
        </button>
        {linkMsg ? <p className="hint">{linkMsg}</p> : null}
      </section>

      <p className="hint">
        Max is the zone volume in dB. 0 dB is full and -∞ is the lowest. A linked zone has its own max and a
        level per zone. Speaker layouts: {Object.values(LAYOUT_LABEL).join(", ")}.
      </p>
    </section>
  );
}
