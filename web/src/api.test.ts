import { describe, expect, it } from "vitest";
import { fetchDantePatch, fetchHealth, fetchZoneGroups, mapDanteSpeaker, saveZoneGroups } from "./api";

describe("fetchHealth", () => {
  it("returns the parsed health body", async () => {
    const fetcher = async () =>
      new Response(JSON.stringify({ status: "ok", version: "0.2.0" }), { status: 200 });
    await expect(fetchHealth(fetcher as typeof fetch)).resolves.toEqual({
      status: "ok",
      version: "0.2.0",
    });
  });

  it("throws on a non-OK response", async () => {
    const fetcher = async () => new Response("", { status: 503 });
    await expect(fetchHealth(fetcher as typeof fetch)).rejects.toThrow("503");
  });
});

describe("Dante manager API", () => {
  it("reads the speaker map from the zone app", async () => {
    const fetcher = async () =>
      new Response(
        JSON.stringify([{ id: "m1", deviceId: "d1", channel: 1, zoneName: "showroom", label: "Front", layout: "stereo" }]),
        { status: 200 },
      );
    const patch = await fetchDantePatch(fetcher as typeof fetch);
    expect(patch).toHaveLength(1);
    expect(patch[0].zoneName).toBe("showroom");
  });

  it("posts a map row with the zone name and layout", async () => {
    let body: unknown;
    const fetcher = async (_url: RequestInfo | URL, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify([]), { status: 200 });
    };
    await mapDanteSpeaker(
      { deviceId: "d1", channel: 2, zoneName: "kitchen", label: "Ceiling", layout: "mono-lr" },
      fetcher as typeof fetch,
    );
    expect(body).toEqual({ deviceId: "d1", channel: 2, zoneName: "kitchen", label: "Ceiling", layout: "mono-lr" });
  });

  it("uses the zone app error text", async () => {
    const fetcher = async () => new Response(JSON.stringify({ error: "Rx 1 is already mapped." }), { status: 400 });
    await expect(
      mapDanteSpeaker(
        { deviceId: "d1", channel: 1, zoneName: "showroom", label: "Front", layout: "mono-lr" },
        fetcher as typeof fetch,
      ),
    ).rejects.toThrow("Rx 1 is already mapped.");
  });
});

describe("linked zones API", () => {
  const state = {
    groups: [{ slug: "garden", name: "Garden", master: 60, muted: false, active: "all", sends: { showroom: 55 } }],
    links: [{ zoneSlug: "showroom", groupSlug: "garden" }],
  };

  it("reads linked zones and links from the zone app", async () => {
    const fetcher = async () => new Response(JSON.stringify(state), { status: 200 });
    const loaded = await fetchZoneGroups(fetcher as typeof fetch);
    expect(loaded.groups[0].name).toBe("Garden");
    expect(loaded.links[0].groupSlug).toBe("garden");
  });

  it("puts the whole linked-zone state", async () => {
    let body: unknown;
    const fetcher = async (_url: RequestInfo | URL, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify(state), { status: 200 });
    };
    await saveZoneGroups(state, fetcher as typeof fetch);
    expect(body).toEqual(state);
  });
});
