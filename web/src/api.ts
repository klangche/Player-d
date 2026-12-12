export interface Health {
  status: string;
  version: string;
}

export interface ZoneSettings {
  name: string;
  danteName: string;
  channels: number;
  speakers: string[];
  port: number;
}

/** One Dante device = one speaker. Matches the zone app `DanteDevice`. */
export interface DanteDevice {
  id: string;
  name: string;
  ip: string;
  rate: number;
  reachable: boolean;
  rxChannels: number;
}

/** One speaker channel mapped to a zone. Matches the zone app `DanteMap`. */
export interface DanteMap {
  id: string;
  deviceId: string;
  channel: number;
  zoneName: string;
  label: string;
  layout: string;
}

export async function fetchHealth(fetcher: typeof fetch = fetch): Promise<Health> {
  const response = await fetcher("/api/health");
  if (!response.ok) {
    throw new Error(`Health check failed: ${response.status}`);
  }
  return (await response.json()) as Health;
}

export async function fetchZone(fetcher: typeof fetch = fetch): Promise<ZoneSettings> {
  const response = await fetcher("/api/zone");
  if (!response.ok) {
    throw new Error(`Zone check failed: ${response.status}`);
  }
  return (await response.json()) as ZoneSettings;
}

export async function saveZone(settings: ZoneSettings, fetcher: typeof fetch = fetch): Promise<ZoneSettings> {
  const response = await fetcher("/api/zone", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Save zone failed: ${response.status} – ${text}`);
  }
  return (await response.json()) as ZoneSettings;
}

export async function deleteZone(name: string, confirm: string, fetcher: typeof fetch = fetch): Promise<{deleted: boolean}> {
  const response = await fetcher("/api/zone", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "delete", name, confirm }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Delete zone failed: ${response.status} – ${text}`);
  }
  return (await response.json()) as {deleted: boolean};
}

/** The zone app error body is `{ "error": "..." }`; fall back to the status. */
async function failure(name: string, response: Response): Promise<Error> {
  let message = `${response.status}`;
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) message = body.error;
  } catch {
    // Not JSON: keep the status code.
  }
  return new Error(`${name} failed: ${message}`);
}

export async function fetchDanteDevices(fetcher: typeof fetch = fetch): Promise<DanteDevice[]> {
  const response = await fetcher("/api/dante/devices");
  if (!response.ok) throw await failure("Load Dante speakers", response);
  return (await response.json()) as DanteDevice[];
}

/** Adds a Dante speaker. Returns the full device list from the zone app. */
export async function addDanteDevice(
  device: { name: string; ip: string; rxChannels: number },
  fetcher: typeof fetch = fetch,
): Promise<DanteDevice[]> {
  const response = await fetcher("/api/dante/devices", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(device),
  });
  if (!response.ok) throw await failure("Add Dante speaker", response);
  return (await response.json()) as DanteDevice[];
}

export async function removeDanteDevice(id: string, fetcher: typeof fetch = fetch): Promise<void> {
  const response = await fetcher(`/api/dante/devices/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) throw await failure("Remove Dante speaker", response);
}

export async function fetchDantePatch(fetcher: typeof fetch = fetch): Promise<DanteMap[]> {
  const response = await fetcher("/api/dante/patch");
  if (!response.ok) throw await failure("Load speaker map", response);
  return (await response.json()) as DanteMap[];
}

/** Maps a speaker channel to a zone, or moves a mapped speaker. Returns the full map. */
export async function mapDanteSpeaker(
  map: { id?: string; deviceId: string; channel: number; zoneName: string; label: string; layout: string },
  fetcher: typeof fetch = fetch,
): Promise<DanteMap[]> {
  const response = await fetcher("/api/dante/patch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(map),
  });
  if (!response.ok) throw await failure("Map speaker", response);
  return (await response.json()) as DanteMap[];
}

export async function unmapDanteSpeaker(id: string, fetcher: typeof fetch = fetch): Promise<void> {
  const response = await fetcher(`/api/dante/patch/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) throw await failure("Unmap speaker", response);
}

/** One named combined zone. Matches the zone app `ZoneGroup`. */
export interface LinkedZone {
  slug: string;
  name: string;
  master: number;
  muted: boolean;
  active: string;
  sends: Record<string, number>;
}

/** A zone in a linked zone. Matches the zone app `ZoneLink`. */
export interface ZoneLink {
  zoneSlug: string;
  groupSlug: string;
}

/** Matches the zone app `ZoneGroupState`. */
export interface ZoneGroups {
  groups: LinkedZone[];
  links: ZoneLink[];
}

export async function fetchZoneGroups(fetcher: typeof fetch = fetch): Promise<ZoneGroups> {
  const response = await fetcher("/api/groups");
  if (!response.ok) throw await failure("Load linked zones", response);
  return (await response.json()) as ZoneGroups;
}

/** Replaces the whole linked-zone state. Returns the state from the zone app. */
export async function saveZoneGroups(state: ZoneGroups, fetcher: typeof fetch = fetch): Promise<ZoneGroups> {
  const response = await fetcher("/api/groups", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
  if (!response.ok) throw await failure("Save linked zones", response);
  return (await response.json()) as ZoneGroups;
}
