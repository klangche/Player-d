// In-memory model for the test build (#66). It follows docs/gui-spec.md,
// but it is a mock: nothing here talks to a receiver, a Dante device or
// a database. Real state arrives in the v0.3 steps.

export type Layout = "stereo" | "mono-lr" | "mono-l" | "mono-r";
export type SourceKind = "spotify" | "airplay" | "tidal" | "dante" | "all";
export type Direction = "rx" | "tx";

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
  /** "All zones" only: level per zone slug. */
  sends?: Record<string, number>;
}

export interface Device {
  id: string;
  name: string;
  ip: string;
  rate: number;
  reachable: boolean;
  rxChannels: number;
  txChannels: number;
}

export interface PatchRow {
  id: string;
  deviceId: string;
  channel: number;
  direction: Direction;
  zoneSlug: string;
  label: string;
  layout: Layout;
}

export interface PatchRequest {
  deviceId: string;
  channel: number;
  direction: Direction;
  zoneSlug: string;
  label: string;
  layout: Layout;
}

export function layoutChannels(layout: Layout): number {
  return layout === "stereo" ? 2 : 1;
}

export function speakerChannelCount(rows: PatchRow[]): number {
  return rows
    .filter((row) => row.direction === "rx")
    .reduce((total, row) => total + layoutChannels(row.layout), 0);
}

export function inputChannelCount(rows: PatchRow[]): number {
  return rows.filter((row) => row.direction === "tx").length;
}

/**
 * Returns a reason when the patch is not allowed, or null when it is.
 * Mirrors the server rules in docs/gui-spec.md section 5.
 */
export function canPatch(rows: PatchRow[], request: PatchRequest, zoneCount: number): string | null {
  const deviceRows = rows.filter(
    (row) => row.deviceId === request.deviceId && row.direction === request.direction,
  );

  if (request.direction === "rx") {
    const added = layoutChannels(request.layout);
    if (speakerChannelCount(rows) + added > MAX_CHANNELS) {
      return `Speaker channels: ${MAX_CHANNELS} of ${MAX_CHANNELS} used. Remove a speaker first.`;
    }
    const used = deviceRows.some((row) => row.channel === request.channel);
    if (used) {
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

  const added = 1;
  if (inputChannelCount(rows) + added > MAX_CHANNELS) {
    return `Input channels: ${MAX_CHANNELS} of ${MAX_CHANNELS} used. Remove an input first.`;
  }
  return null;
}

function nowPlaying(title: string, artist: string, album: string, hue: number): NowPlaying {
  return { title, artist, album, hue };
}

export function seedZones(): Zone[] {
  return [
    {
      slug: "all-zones",
      name: "All zones",
      master: 65,
      muted: false,
      active: "all",
      sources: [],
      speakers: [],
      playing: {},
      sends: { showroom: 70, kitchen: 55, studio: 0 },
    },
    {
      slug: "showroom",
      name: "Showroom",
      master: 72,
      muted: false,
      active: "spotify",
      sources: [
        { kind: "spotify", level: 80, muted: false },
        { kind: "all", level: 60, muted: false },
        { kind: "dante", level: 20, muted: false },
      ],
      speakers: [
        {
          id: "sp-front",
          patchId: "p-front",
          label: "Front",
          device: "Amp-1",
          layout: "stereo",
          level: 70,
          muted: false,
          signal: true,
        },
        {
          id: "sp-sub",
          patchId: "p-sub",
          label: "Sub",
          device: "Amp-2",
          layout: "mono-lr",
          level: 85,
          muted: false,
          signal: true,
        },
        {
          id: "sp-ceiling",
          patchId: "p-ceiling",
          label: "Ceiling",
          device: "Amp-3",
          layout: "mono-lr",
          level: 55,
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
      master: 48,
      muted: false,
      active: "airplay",
      sources: [
        { kind: "airplay", level: 65, muted: false },
        { kind: "all", level: 40, muted: false },
      ],
      speakers: [
        {
          id: "sp-kitchen",
          patchId: "p-kitchen",
          label: "Ceiling",
          device: "Amp-1",
          layout: "mono-lr",
          level: 62,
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
      master: 50,
      muted: false,
      active: "all",
      sources: [{ kind: "all", level: 50, muted: false }],
      speakers: [],
      playing: {},
    },
  ];
}

export function seedDevices(): Device[] {
  return [
    { id: "amp-1", name: "Amp-1", ip: "192.168.10.20", rate: 48000, reachable: true, rxChannels: 4, txChannels: 0 },
    { id: "amp-2", name: "Amp-2", ip: "192.168.10.21", rate: 48000, reachable: true, rxChannels: 4, txChannels: 0 },
    { id: "amp-3", name: "Amp-3", ip: "192.168.10.22", rate: 48000, reachable: true, rxChannels: 2, txChannels: 0 },
    { id: "mic-in", name: "Mic-in", ip: "192.168.10.40", rate: 48000, reachable: true, rxChannels: 0, txChannels: 2 },
  ];
}

export function seedPatch(): PatchRow[] {
  return [
    { id: "p-front", deviceId: "amp-1", channel: 1, direction: "rx", zoneSlug: "showroom", label: "Front", layout: "stereo" },
    { id: "p-sub", deviceId: "amp-2", channel: 1, direction: "rx", zoneSlug: "showroom", label: "Sub", layout: "mono-lr" },
    { id: "p-ceiling", deviceId: "amp-3", channel: 1, direction: "rx", zoneSlug: "showroom", label: "Ceiling", layout: "mono-lr" },
    { id: "p-kitchen", deviceId: "amp-1", channel: 3, direction: "rx", zoneSlug: "kitchen", label: "Ceiling", layout: "mono-lr" },
    { id: "p-line-1", deviceId: "mic-in", channel: 1, direction: "tx", zoneSlug: "showroom", label: "Dante in 1", layout: "mono-lr" },
    { id: "p-line-2", deviceId: "mic-in", channel: 2, direction: "tx", zoneSlug: "kitchen", label: "Dante in 1", layout: "mono-lr" },
  ];
}

export interface FeatureStatus {
  name: string;
  state: "works" | "missing";
  note: string;
}

/** The status card in Settings. Keep it in step with the ! marks. */
export const FEATURE_STATUS: FeatureStatus[] = [
  { name: "Zones list and zone view", state: "works", note: "Mock data, in memory." },
  { name: "Master, source, speaker levels", state: "works", note: "Mock data, lost on reload." },
  { name: "Dante patch table and rules", state: "works", note: "Mock data; nothing is sent to a device." },
  { name: "Zone structure editing", state: "missing", note: "Step 2: zones are set in the stack YAML." },
  { name: "Real health and version", state: "works", note: "Read from core at /api/health." },
  { name: "Login and first-run password", state: "missing", note: "Step 4 (zone) and step 11 (main)." },
  { name: "Dante discovery and pairing", state: "missing", note: "Step 3 (zone) and step 8 (controller)." },
  { name: "Audio playback and transport", state: "missing", note: "Steps 3 and 5 to 7." },
  { name: "Spotify, AirPlay, Tidal receivers", state: "missing", note: "Steps 5 to 7." },
  { name: "License import", state: "missing", note: "Step 11." },
  { name: "Service restart and logs", state: "missing", note: "Step 11." },
];
