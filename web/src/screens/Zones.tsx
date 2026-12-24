import { useState } from "react";
import { groupLevel, groupMuted, zoneStatus } from "../live";
import { useCan } from "../role";
import { useStore } from "../store";
import { LevelSlider, Link, MuteButton } from "../ui";

export function Zones() {
  const store = useStore();
  const admin = useCan("admin");
  const userPlus = useCan("userplus");
  const [linking, setLinking] = useState(false);
  const [linkName, setLinkName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const groups = store.groups.filter((group) => store.zonesIn(group.slug).length > (group.slug === "all-zones" ? 1 : 0));

  function togglePick(slug: string) {
    setPicked((current) => (current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug]));
  }

  function closeLink() {
    setLinking(false);
    setLinkName("");
    setPicked([]);
  }

  return (
    <section className="screen">
      <header className="screen-head">
        <h1>Zones</h1>
        {userPlus && store.zones.length > 1 ? (
          <button type="button" className="button" onClick={() => setLinking(true)}>
            Link zones
          </button>
        ) : null}
        {admin ? (
          <Link to="/places" className="button">
            Add zone
          </Link>
        ) : null}
      </header>

      {store.zones.length === 0 ? (
        <p className="hint">
          No zones yet. {admin ? <Link to="/places">Add a zone in Places</Link> : "Ask an admin to add one"}.
        </p>
      ) : (
        <ul className="list">
          {store.zones.map((zone) => (
            <li className={`zone-row ${zone.muted ? "is-muted" : ""}`.trim()} key={zone.slug}>
              <Link to={`/z/${zone.slug}`} className="zone-name">
                <strong>{zone.name}</strong>
                <small>{zoneStatus(zone)}</small>
              </Link>
              <LevelSlider
                steppers
                label={`${zone.name} volume`}
                value={zone.master}
                muted={zone.muted}
                onChange={(master) => store.setZone(zone.slug, { master, muted: false })}
              />
              <MuteButton
                label={zone.name}
                muted={zone.muted}
                onChange={(muted) => store.setZone(zone.slug, { muted })}
              />
            </li>
          ))}
        </ul>
      )}

      {groups.length > 0 ? (
        <>
          <h2 className="section-title">Linked zones</h2>
          <ul className="list">
            {groups.map((group) => {
              const members = store.zonesIn(group.slug);
              const muted = groupMuted(members);
              return (
                <li className={`zone-row ${muted ? "is-muted" : ""}`.trim()} key={group.slug}>
                  <Link to={`/g/${group.slug}`} className="zone-name">
                    <strong>{group.name}</strong>
                    <small>{members.map((zone) => zone.name).join(", ")}</small>
                  </Link>
                  <LevelSlider
                    steppers
                    label={`${group.name} volume`}
                    value={groupLevel(members)}
                    muted={muted}
                    onChange={(level) => store.setGroupLevel(group.slug, level)}
                  />
                  <MuteButton
                    label={group.name}
                    muted={muted}
                    onChange={(next) => store.setGroupMuted(group.slug, next)}
                  />
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      {linking ? (
        <div className="modal-backdrop" onClick={closeLink}>
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Link zones"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.key === "Escape" && closeLink()}
            onSubmit={(event) => {
              event.preventDefault();
              if (picked.length < 2) return;
              store.createGroup(linkName, picked);
              closeLink();
            }}
          >
            <h2>Link zones</h2>
            <p className="hint">One volume and one mute for several zones. Each zone still works alone.</p>
            <div className="link-picks">
              {store.zones.map((zone, index) => (
                <label key={zone.slug} className="link-pick">
                  <input
                    type="checkbox"
                    autoFocus={index === 0}
                    checked={picked.includes(zone.slug)}
                    onChange={() => togglePick(zone.slug)}
                  />
                  <span>
                    {zone.name}
                    {zone.groupSlug ? <small> · now in {store.group(zone.groupSlug)?.name}</small> : null}
                  </span>
                </label>
              ))}
            </div>
            <label className="field">
              Name
              <input value={linkName} onChange={(e) => setLinkName(e.target.value)} placeholder="Downstairs" />
            </label>
            <div className="modal-actions">
              <button type="button" className="button" onClick={closeLink}>
                Cancel
              </button>
              <button type="submit" className="button primary" disabled={picked.length < 2}>
                Link {picked.length} zones
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  );
}
