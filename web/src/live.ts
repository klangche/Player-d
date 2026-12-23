// Pure rules for the live app: everything here is what the zone app
// reports, with no demo data.

import type { LevelsState, PlaceZone, SpotifyZone } from "./api";
import type { SourceKind, Zone } from "./mock";
import { clampDb } from "./volume";

/** The sources the mixer plays, at 0 dB trim. */
function defaultSources(): Zone["sources"] {
  return (["spotify", "airplay", "dante"] as SourceKind[]).map((kind) => ({ kind, level: 0, muted: false }));
}

/** A zone with nothing saved: the same defaults as the zone app. */
export function newZone(slug: string, name: string): Zone {
  return {
    slug,
    name,
    master: -12,
    muted: false,
    active: "dante",
    sources: defaultSources(),
    speakers: [],
    playing: {},
  };
}

/** The zone list from the saved places, keeping what is already loaded. */
export function applyPlaces(places: PlaceZone[], zones: Zone[]): Zone[] {
  const old = new Map(zones.map((zone) => [zone.slug, zone]));
  return places.map((place) => {
    const name = place.zone || place.room || place.slug;
    const base = old.get(place.slug);
    return base ? { ...base, name } : newZone(place.slug, name);
  });
}

/** Puts each zone's receiver state and Spotify track on it. */
export function applyReceivers(zones: Zone[], states: SpotifyZone[], airplay: boolean): Zone[] {
  return zones.map((zone) => {
    const state = states.find((item) => item.slug === zone.slug);
    const track = state?.nowPlaying;
    return {
      ...zone,
      spotify: state ? { running: state.running, status: state.status } : undefined,
      airplay: airplay && state?.primary === true,
      playing: track
        ? {
            spotify: {
              title: track.name,
              artist: track.artists.split("\n").join(", "),
              album: track.album,
              cover: track.cover,
              hue: 0,
            },
          }
        : {},
    };
  });
}

/** A linked zone has no level of its own: it shows its loudest member. */
export function groupLevel(members: Zone[]): number {
  return members.length === 0 ? -12 : Math.max(...members.map((zone) => zone.master));
}

export function groupMuted(members: Zone[]): boolean {
  return members.length > 0 && members.every((zone) => zone.muted);
}

/** The member levels a group drag started from, and what it set last. */
export interface GroupBase {
  from: Record<string, number>;
  set: Record<string, number>;
}

/**
 * Moves every member by the same step from where the drag started, so
 * the balance comes back after hitting an end. Mutes are not touched. A
 * member changed on its own starts a new base.
 */
export function shiftGroup(
  zones: Zone[],
  members: Zone[],
  level: number,
  last: GroupBase | null,
): { zones: Zone[]; base: GroupBase } {
  const same =
    last !== null &&
    Object.keys(last.set).length === members.length &&
    members.every((zone) => last.set[zone.slug] === zone.master);
  const from = same ? last.from : Object.fromEntries(members.map((zone) => [zone.slug, zone.master]));
  const delta = clampDb(level) - Math.max(...Object.values(from));
  const set = Object.fromEntries(members.map((zone) => [zone.slug, clampDb(from[zone.slug] + delta)]));
  return {
    zones: zones.map((zone) => (zone.slug in set ? { ...zone, master: set[zone.slug] } : zone)),
    base: { from, set },
  };
}

/** The saved levels with only the changed zones replaced. */
export function mergeLevels(server: LevelsState, local: LevelsState, changed: string[]): LevelsState {
  const zones = { ...server.zones };
  for (const slug of changed) {
    const next = local.zones?.[slug];
    if (next) {
      // Keep trims of speakers this page does not know about.
      zones[slug] = { ...next, speakers: { ...zones[slug]?.speakers, ...next.speakers } };
    }
  }
  return { zones };
}

/** One line under a zone name. */
export function zoneStatus(zone: Zone): string {
  const track = zone.playing.spotify ?? zone.playing[zone.active];
  if (track) {
    const paused = zone.spotify?.status === "paused" ? "Paused · " : "";
    return `${paused}${track.title} · ${track.artist}`;
  }
  const count = zone.speakers.length;
  if (count === 0) return "No speakers mapped";
  return `Idle · ${count} ${count === 1 ? "speaker" : "speakers"}`;
}

/** The transmit channel(s) a speaker subscribes to, as Dante Controller shows them. */
export function txLabel(output: number | null | undefined, stereo: boolean): string {
  if (output === null || output === undefined) return "-";
  return stereo ? `TX ${output + 1} and ${output + 2}` : `TX ${output + 1}`;
}
