// In-memory model for the test build (#66). It follows docs/gui-spec.md,
// but it is a mock: nothing here talks to a receiver, a Dante device or
// a database. Real state arrives in the v0.3 steps.
//
// Rx only: one patch row is one speaker.

export type Layout = "stereo" | "mono-lr" | "mono-l" | "mono-r";
export type SourceKind = "spotify" | "airplay" | "tidal" | "dante" | "all";

export const SOURCE_LABEL: Record<SourceKind, string> = {
  spotify: "Spotify",
  airplay: "AirPlay",
  tidal: "Tidal",
  dante: "Dante in",
  all: "All zones",
};

export const LAYOUT_LABEL: Record<Layout, string> = {
  stereo: "Stereo",
  "mono-lr": "Mono L+R",
  "mono-l": "Mono L",
  "mono-r": "Mono R",
};

export const MAX_CHANNELS = 256;

/** Slider 0..100 -> dB, -60..0 dB. Linear in dB means logarithmic gain. */
export function sliderToDb(value: number): number {
  return Math.round(-60 + value * 0.6);
}

export function dbLabel(value: number, muted: boolean): string {
  if (muted || value <= 0) return "Mute";
  const db = sliderToDb(value);
  return db >= 0 ? "0 dB" : `${db} dB`;
}

export interface NowPlaying {
  title: string;
  artist: string;
  album: string;
  hue: number;
}

export interface Speaker {
  id: string;
  patchId: string;
  label: string;
  device: string;
  layout: Layout;
  level: number;
  muted: boolean;
  signal: boolean;
}

export interface SourceState {
  kind: SourceKind;
  level: number;
  muted: boolean;
}

export interface Zone {
  slug: string;
  name: string;
  master: number;
  muted: boolean;
  active: SourceKind;
  sources: SourceState[];
  speakers: Speaker[];
  playing: Partial<Record<SourceKind, NowPlaying>>;
  /** Level per zone slug for a linked group (e.g. "All zones"). */
  sends?: Record<string, number>;
  /** Group slug this zone belongs to (linked zones). Empty = unlinked. */
  groupSlug?: string;
}

export interface Device {
  id: string;
  name: string;
  ip: string;
  rate: number;
  reachable: boolean;
  rxChannels: number;
}

/** A linked (combined) zone the owner named, e.g. "All zones". */
export interface ZoneGroup {
  slug: string;
  name: string;
  master: number;
  muted: boolean;
  active: SourceKind;
  sources: SourceState[];
  playing: Partial<Record<SourceKind, NowPlaying>>;
  sends: Record<string, number>;
}

export interface PatchRow {
  id: string;
  deviceId: string;
  channel: number;
  zoneSlug: string;
  label: string;
  layout: Layout;
}

export interface PatchRequest {
  deviceId: string;
  channel: number;
  zoneSlug: string;
  label: string;
  layout: Layout;
}

export function layoutChannels(layout: Layout): number {
  return layout === "stereo" ? 2 : 1;
}

export function speakerChannelCount(rows: PatchRow[]): number {
  return rows.reduce((total, row) => total + layoutChannels(row.layout), 0);
}

/**
 * Returns a reason when the patch is not allowed, or null when it is.
 * Mirrors the server rules in docs/gui-spec.md section 5.
 */
export function canPatch(rows: PatchRow[], request: PatchRequest, zoneCount: number): string | null {
  const added = layoutChannels(request.layout);
  if (speakerChannelCount(rows) + added > MAX_CHANNELS) {
    return `Speaker channels: ${MAX_CHANNELS} of ${MAX_CHANNELS} used. Remove a speaker first.`;
  }
  const deviceRows = rows.filter((row) => row.deviceId === request.deviceId);
  if (deviceRows.some((row) => row.channel === request.channel)) {
    return `Rx ${request.channel} is already patched. One source per Rx channel.`;
  }
  if (added === 2 && deviceRows.some((row) => row.channel === request.channel + 1)) {
    return `Rx ${request.channel + 1} is already patched; a stereo speaker needs two free channels.`;
  }
  if (zoneCount === 0) {
    return "Create a zone first.";
  }
  return null;
}

function nowPlaying(title: string, artist: string, album: string, hue: number): NowPlaying {
  return { title, artist, album, hue };
}

export function seedZones(): Zone[] {
  return [
    {
      slug: "showroom",
      name: "Showroom",
      groupSlug: "all-zones",
      master: -12,
      muted: false,
      active: "spotify",
      sources: [
        { kind: "spotify", level: -18, muted: false },
        { kind: "all", level: -24, muted: false },
        { kind: "dante", level: -48, muted: false },
      ],
      speakers: [
        {
          id: "sp-front",
          patchId: "p-front",
          label: "Front",
          device: "DANTE-S1",
          layout: "stereo",
          level: -20,
          muted: false,
          signal: true,
        },
        {
          id: "sp-sub",
          patchId: "p-sub",
          label: "Sub",
          device: "DANTE-S2",
          layout: "mono-lr",
          level: -16,
          muted: false,
          signal: true,
        },
        {
          id: "sp-ceiling",
          patchId: "p-ceiling",
          label: "Ceiling",
          device: "DANTE-S3",
          layout: "mono-lr",
          level: -30,
          muted: true,
          signal: false,
        },
      ],
      playing: {
        spotify: nowPlaying("Golden Hour", "Jazz Trio", "Room Sessions", 28),
        airplay: nowPlaying("Night Drive", "The Wave", "Coastline", 210),
      },
    },
    {
      slug: "kitchen",
      name: "Kitchen",
      groupSlug: "all-zones",
      master: -20,
      muted: false,
      active: "airplay",
      sources: [
        { kind: "airplay", level: -24, muted: false },
        { kind: "all", level: -34, muted: false },
      ],
      speakers: [
        {
          id: "sp-kitchen",
          patchId: "p-kitchen",
          label: "Ceiling",
          device: "DANTE-S1",
          layout: "mono-lr",
          level: -26,
          muted: false,
          signal: true,
        },
      ],
      playing: {
        airplay: nowPlaying("Slow Morning", "Mira Lane", "Open Windows", 145),
      },
    },
    {
      slug: "studio",
      name: "Studio",
      groupSlug: "all-zones",
      master: -18,
      muted: false,
      active: "all",
      sources: [{ kind: "all", level: -18, muted: false }],
      speakers: [],
      playing: {},
    },
  ];
}

export function seedDevices(): Device[] {
  return [
    { id: "dante-s1", name: "DANTE-S1", ip: "192.168.10.20", rate: 48000, reachable: true, rxChannels: 4 },
    { id: "dante-s2", name: "DANTE-S2", ip: "192.168.10.21", rate: 48000, reachable: true, rxChannels: 4 },
    { id: "dante-s3", name: "DANTE-S3", ip: "192.168.10.22", rate: 48000, reachable: true, rxChannels: 2 },
  ];
}

export function seedPatch(): PatchRow[] {
  return [
    { id: "p-front", deviceId: "dante-s1", channel: 1, zoneSlug: "showroom", label: "Front", layout: "stereo" },
    { id: "p-sub", deviceId: "dante-s2", channel: 1, zoneSlug: "showroom", label: "Sub", layout: "mono-lr" },
    { id: "p-ceiling", deviceId: "dante-s3", channel: 1, zoneSlug: "showroom", label: "Ceiling", layout: "mono-lr" },
    { id: "p-kitchen", deviceId: "dante-s1", channel: 3, zoneSlug: "kitchen", label: "Ceiling", layout: "mono-lr" },
  ];
}

export function seedGroups(): ZoneGroup[] {
  return [
    {
      slug: "all-zones",
      name: "All zones",
      master: -12,
      muted: false,
      active: "all",
      sources: [],
      playing: {},
      sends: { showroom: -12, kitchen: -18, studio: -12 },
    },
  ];
}

export function slugify(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return slug || "zone";
}

/** Zones in a group. "All zones" is every zone; other groups use zone.groupSlug. */
export function zonesInGroup(zones: Zone[], groupSlug: string): Zone[] {
  if (groupSlug === "all-zones") return zones.slice();
  return zones.filter((zone) => zone.groupSlug === groupSlug);
}

/** The zone itself plus every zone linked to the same group. */
export function linkedZones(zones: Zone[], slug: string): Zone[] {
  const zone = zones.find((item) => item.slug === slug);
  if (!zone?.groupSlug) return [];
  return zonesInGroup(zones, zone.groupSlug);
}

export function displayName(item: Zone | ZoneGroup): string {
  return item.name;
}

export interface FeatureStatus {
  name: string;
  state: "works" | "missing";
  note: string;
}

/** The status card in Settings. Keep it in step with the ! marks. */
export const FEATURE_STATUS: FeatureStatus[] = [
  { name: "Zones list and zone view", state: "works", note: "Mock data, in memory." },
  {
    name: "Max, source, speaker levels in dB",
    state: "works",
    note: "Mock data, lost on reload. Zone max limits sources and speakers.",
  },
  { name: "Dante Rx patch table and rules", state: "works", note: "Saved in /config/dante.json in the zone app; nothing is sent to a device yet." },
  { name: "Dante Tx (inputs into a zone)", state: "works", note: "Speaker mapped per Dante device; free zone grouping" },
  { name: "Zone structure editing", state: "works", note: "Name, Dante name, channels and speakers are saved in the zone app. YAML seeds the first start." },
  { name: "Zone groups (linked zones)", state: "works", note: "Any zones can link into a named combined zone. Saved in /config/groups.json in the zone app." },
  { name: "Real health and version", state: "works", note: "Read from zone at /api/health." },
  { name: "Login and first-run password", state: "missing", note: "Step 4 (zone) and step 11 (main)." },
  { name: "Dante discovery and pairing", state: "missing", note: "Step 3 (zone) and step 8 (controller)." },
  { name: "Audio playback and transport", state: "missing", note: "Steps 3 and 5 to 7." },
  {
    name: "Round spectrum",
    state: "missing",
    note: "Drawn in the browser; not the real audio signal.",
  },
  { name: "Spotify, AirPlay, Tidal receivers", state: "missing", note: "Steps 5 to 7." },
  { name: "License import", state: "missing", note: "Step 11." },
  { name: "Service restart and logs", state: "missing", note: "Step 11." },
];
