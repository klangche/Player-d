import { describe, expect, it } from "vitest";
import {
  atLeast,
  changePassword,
  fetchAuthStatus,
  fetchDantePatch,
  fetchHealth,
  fetchLevels,
  fetchNetwork,
  fetchPlaces,
  fetchZoneGroups,
  mapDanteSpeaker,
  saveLevels,
  saveNetwork,
  savePlaces,
  saveUserGroup,
  saveZoneGroups,
  signIn,
  uploadPlaceMap,
} from "./api";

describe("login API", () => {
  /** Records the call and answers with the given body. */
  function fake(body: unknown, status = 200) {
    const calls: { url: string; method?: string; body?: unknown }[] = [];
    const fetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
    return { calls, fetcher };
  }

  it("reads the session status with the role", async () => {
    const { fetcher } = fake({ required: true, signedIn: true, username: "anna", role: "userplus" });
    await expect(fetchAuthStatus(fetcher)).resolves.toMatchObject({
      signedIn: true,
      setupNeeded: false,
      mustChange: false,
      username: "anna",
      role: "userplus",
    });
  });

  it("signs in with username and password", async () => {
    const { calls, fetcher } = fake({ username: "anna" });
    await signIn("anna", "secret-pass-1", fetcher);
    expect(calls[0].body).toEqual({ username: "anna", password: "secret-pass-1" });
  });

  it("shows the zone app error on a wrong password", async () => {
    const { fetcher } = fake({ error: "Wrong username or password." }, 401);
    await expect(signIn("anna", "nope", fetcher)).rejects.toThrow("Wrong username or password.");
  });

  it("posts both passwords on a change", async () => {
    const { calls, fetcher } = fake({});
    await changePassword("old-password", "new-password-1", fetcher);
    expect(calls[0].body).toEqual({ currentPassword: "old-password", newPassword: "new-password-1" });
  });

  it("escapes a user group name in the address", async () => {
    const { calls, fetcher } = fake({});
    await saveUserGroup("Floor 1/2", "userplus", fetcher);
    expect(calls[0]).toMatchObject({ url: "/api/usergroups/Floor%201%2F2", method: "PUT" });
  });

  it("orders the roles", () => {
    expect(atLeast("superadmin", "admin")).toBe(true);
    expect(atLeast("userplus", "admin")).toBe(false);
  });
});

describe("network API", () => {
  it("reads the Dante NIC and the interfaces", async () => {
    const fetcher = async () =>
      new Response(
        JSON.stringify({
          danteNic: "eth0",
          interfaces: [{ name: "ens19", address: "192.168.10.20", status: "Up" }],
        }),
        { status: 200 },
      );
    const network = await fetchNetwork(fetcher as typeof fetch);
    expect(network.danteNic).toBe("eth0");
    expect(network.interfaces[0].name).toBe("ens19");
  });

  it("puts the selected Dante NIC", async () => {
    let body: unknown;
    const fetcher = async (_url: RequestInfo | URL, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ danteNic: "ens19", interfaces: [] }), { status: 200 });
    };
    await saveNetwork("ens19", fetcher as typeof fetch);
    expect(body).toEqual({ danteNic: "ens19" });
  });
});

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

describe("zone levels API", () => {
  const state = {
    zones: {
      showroom: {
        master: -20,
        muted: false,
        active: "airplay",
        sources: { airplay: { level: -30, muted: true } },
        speakers: { "sp-front": { level: -40, muted: false } },
      },
    },
  };

  it("reads the saved levels and active source", async () => {
    const fetcher = async () => new Response(JSON.stringify(state), { status: 200 });
    const loaded = await fetchLevels(fetcher as typeof fetch);
    expect(loaded.zones.showroom.active).toBe("airplay");
    expect(loaded.zones.showroom.sources.airplay.muted).toBe(true);
  });

  it("puts the whole level state", async () => {
    let body: unknown;
    const fetcher = async (_url: RequestInfo | URL, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify(state), { status: 200 });
    };
    await saveLevels(state, fetcher as typeof fetch);
    expect(body).toEqual(state);
  });

  it("uses the zone app error text", async () => {
    const fetcher = async () => new Response(JSON.stringify({ error: "Sign in first." }), { status: 401 });
    await expect(fetchLevels(fetcher as typeof fetch)).rejects.toThrow("Sign in first.");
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

describe("places API", () => {
  const place = {
    slug: "showroom",
    building: "Main building",
    floor: "Ground floor",
    room: "Showroom",
    zone: "Showroom",
    map: "room-showroom.png",
    direction: "east" as const,
    x: 12,
    y: 18,
  };
  const state = {
    zones: [place],
    plans: [{ building: "Main building", floor: "Ground floor", map: "floor-main-building-ground-floor.png" }],
  };

  it("reads places and floor plans from the zone app", async () => {
    const fetcher = async () => new Response(JSON.stringify(state), { status: 200 });
    const loaded = await fetchPlaces(fetcher as typeof fetch);
    expect(loaded.zones[0].building).toBe("Main building");
    expect(loaded.plans[0].map).toBe("floor-main-building-ground-floor.png");
  });

  it("puts the whole place state", async () => {
    let body: unknown;
    const fetcher = async (_url: RequestInfo | URL, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify(state), { status: 200 });
    };
    await savePlaces(state, fetcher as typeof fetch);
    expect(body).toEqual(state);
  });

  it("shows the zone app error when a required field is missing", async () => {
    const fetcher = async () =>
      new Response(JSON.stringify({ error: "Building is required for Showroom." }), { status: 400 });
    await expect(savePlaces(state, fetcher as typeof fetch)).rejects.toThrow("Building is required for Showroom.");
  });

  it("uploads a map with its key", async () => {
    let url = "";
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
      url = String(input);
      expect(init?.method).toBe("POST");
      expect(init?.body).toBeInstanceOf(FormData);
      return new Response(JSON.stringify({ name: "room-showroom.png" }), { status: 200 });
    };
    const file = new File([new Uint8Array([1, 2, 3])], "room.png", { type: "image/png" });
    const uploaded = await uploadPlaceMap("room-showroom", file, fetcher as typeof fetch);
    expect(url).toBe("/api/places/maps?key=room-showroom");
    expect(uploaded.name).toBe("room-showroom.png");
  });
});
