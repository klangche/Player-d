import { useState } from "react";
import { groupLevel, groupMuted, txLabel, zoneStatus } from "../live";
import { LAYOUT_LABEL, SOURCE_LABEL, type Zone, type ZoneGroup } from "../mock";
import { placeComplete } from "../places";
import { useCan } from "../role";
import { useStore } from "../store";
import { LevelSlider, Link, MuteButton } from "../ui";
import { ShareLink } from "./ShareLink";

function RenameRow({ current, label, onRename }: {
  current: string;
  label: string;
  onRename: (name: string) => Promise<string | null>;
}) {
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  return (
    <>
      <form
        className="link-row"
        onSubmit={async (event) => {
          event.preventDefault();
          const error = await onRename(name);
          setMessage(error ?? "Renamed.");
          if (!error) setName("");
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={current} aria-label={label} />
        <button type="submit" className="button" disabled={!name.trim()}>
          Rename
        </button>
      </form>
      {message ? <p className="hint" role="status">{message}</p> : null}
    </>
  );
}

function Head({ name, muted, onMute }: { name: string; muted: boolean; onMute: (muted: boolean) => void }) {
  return (
    <header className="screen-head">
      <Link to="/" className="icon-btn" aria-label="Back to zones">
        ‹
      </Link>
      <h1>{name}</h1>
      <MuteButton label={name} muted={muted} onChange={onMute} />
    </header>
  );
}

function ZoneDetail({ zone }: { zone: Zone }) {
  const store = useStore();
  const admin = useCan("admin");
  const place = store.place(zone.slug);
  const track = zone.playing.spotify ?? zone.playing[zone.active];
  const sources = zone.sources.filter((source) => source.kind === "spotify" || (source.kind === "airplay" && (store.demo || zone.airplay)));

  return (
    <section className="screen zone-view">
      <Head name={zone.name} muted={zone.muted} onMute={(muted) => store.setZone(zone.slug, { muted })} />
      <LevelSlider
        steppers
        label={`${zone.name} volume`}
        value={zone.master}
        muted={zone.muted}
        onChange={(master) => store.setZone(zone.slug, { master, muted: false })}
      />

      <div className="zone-columns">
        <div>
          <h2 className="section-title">Now playing</h2>
          <div className="list now-playing">
            {track?.cover ? <img src={track.cover} alt="" width={64} height={64} /> : null}
            <p>
              <strong>{track ? track.title : "Nothing playing"}</strong>
              <small>
                {track
                  ? `${track.artist} · ${track.album}`
                  : zone.spotify?.running === false
                    ? "Spotify is not running for this zone. Check the service log."
                    : `In the Spotify app, choose the device “${zone.name}”.`}
              </small>
            </p>
          </div>

          <h2 className="section-title">Source levels</h2>
          <ul className="list">
            {sources.map((source) => (
              <li className="level-row" key={source.kind}>
                <span>{SOURCE_LABEL[source.kind]}</span>
                <LevelSlider
                  label={`${SOURCE_LABEL[source.kind]} level in ${zone.name}`}
                  value={source.level}
                  muted={source.muted}
                  onChange={(level) => store.setSource(zone.slug, source.kind, { level, muted: false })}
                />
                <MuteButton
                  label={`${SOURCE_LABEL[source.kind]} in ${zone.name}`}
                  muted={source.muted}
                  onChange={(muted) => store.setSource(zone.slug, source.kind, { muted })}
                />
              </li>
            ))}
          </ul>
          <p className="hint">
            Dante inputs are routed in the Mixer.
          </p>
        </div>

        <div>
          <h2 className="section-title">Speakers</h2>
          {zone.speakers.length === 0 ? (
            <p className="hint">
              No speakers mapped. Map a Dante speaker to this zone on the Speakers page.
            </p>
          ) : (
            <ul className="list">
              {zone.speakers.map((speaker) => (
                <li className="level-row" key={speaker.id}>
                  <span>
                    {speaker.label}
                    <small>
                      {speaker.device} · {LAYOUT_LABEL[speaker.layout]}
                      {store.demo ? "" : ` · ${txLabel(store.patch.find((row) => row.id === speaker.patchId)?.output, speaker.layout === "stereo")}`}
                    </small>
                  </span>
                  <LevelSlider
                    label={`${speaker.label} level in ${zone.name}`}
                    value={speaker.level}
                    muted={speaker.muted}
                    onChange={(level) => store.setSpeaker(zone.slug, speaker.id, { level, muted: false })}
                  />
                  <MuteButton
                    label={speaker.label}
                    muted={speaker.muted}
                    onChange={(muted) => store.setSpeaker(zone.slug, speaker.id, { muted })}
                  />
                </li>
              ))}
            </ul>
          )}

          <h2 className="section-title">Zone</h2>
          {admin ? <RenameRow current={zone.name} label="New zone name" onRename={(name) => store.renameZone(zone.slug, name)} /> : null}
          <p className="hint">
            {place && placeComplete(place) ? `${place.building} · ${place.floor} · ${place.room}. ` : "No location set. "}
            The location is set on the Places page.
          </p>

          {admin && !store.demo ? <ShareLink key={zone.slug} path={`/z/${zone.slug}`} /> : null}
        </div>
      </div>
    </section>
  );
}

function GroupDetail({ group }: { group: ZoneGroup }) {
  const store = useStore();
  const userPlus = useCan("userplus");
  const admin = useCan("admin");
  const members = store.zonesIn(group.slug);
  const muted = groupMuted(members);

  return (
    <section className="screen zone-view">
      <Head name={group.name} muted={muted} onMute={(next) => store.setGroupMuted(group.slug, next)} />
      <LevelSlider
        steppers
        label={`${group.name} volume`}
        value={groupLevel(members)}
        muted={muted}
        onChange={(level) => store.setGroupLevel(group.slug, level)}
      />
      <p className="hint">Moves every zone below by the same step.</p>

      <h2 className="section-title">Zones</h2>
      <ul className="list">
        {members.map((zone) => (
          <li className="zone-row" key={zone.slug}>
            <Link to={`/z/${zone.slug}`} className="zone-name">
              <strong>{zone.name}</strong>
              <small>{zoneStatus(zone)}</small>
            </Link>
            <LevelSlider
              label={`${zone.name} volume`}
              value={zone.master}
              muted={zone.muted}
              onChange={(master) => store.setZone(zone.slug, { master, muted: false })}
            />
            <MuteButton label={zone.name} muted={zone.muted} onChange={(next) => store.setZone(zone.slug, { muted: next })} />
          </li>
        ))}
      </ul>

      {admin && !store.demo ? <ShareLink key={group.slug} path={`/g/${group.slug}`} /> : null}

      {userPlus ? (
        <>
          <h2 className="section-title">Linked zone</h2>
          <RenameRow
            current={group.name}
            label="New linked zone name"
            onRename={async (name) => {
              store.renameGroup(group.slug, name);
              return null;
            }}
          />
          {group.slug !== "all-zones" ? (
            <p className="hint">
              <Link to="/" className="button danger" onClick={() => store.unlinkGroup(group.slug)}>
                Unlink zones
              </Link>
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

export function ZoneView({ slug }: { slug: string }) {
  const store = useStore();
  const group = store.group(slug);
  const zone = store.zone(slug);
  if (group) return <GroupDetail group={group} />;
  if (zone) return <ZoneDetail zone={zone} />;
  return (
    <section className="screen">
      <p>Zone not found.</p>
      <Link to="/">Back to zones</Link>
    </section>
  );
}
