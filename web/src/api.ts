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