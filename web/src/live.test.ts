import { describe, expect, it } from "vitest";
import { applyPlaces, applyReceivers, groupLevel, groupMuted, newZone, shiftGroup, txLabel, zoneStatus } from "./live";

const zones = () => [
  { ...newZone("bar", "Bar"), master: -6 },
  { ...newZone("patio", "Patio"), master: -20 },
  newZone("office", "Office"),
];

describe("live zones", () => {
  it("builds zones only from the places, with no demo data", () => {
    const list = applyPlaces([{ slug: "bar", zone: "Bar" } as never], []);
    expect(list.map((zone) => zone.name)).toEqual(["Bar"]);
    expect(list[0].speakers).toEqual([]);
    expect(list[0].playing).toEqual({});
    expect(list[0].sources.every((source) => source.level === 0)).toBe(true);
  });

  it("puts the Spotify track on its own zone only", () => {
    const [bar, patio] = applyReceivers(zones(), [
      {
        slug: "bar",
        running: true,
        status: "paused",
        nowPlaying: { name: "Song", artists: "A\nB", album: "Record", cover: "" },
      },
    ], true);
    expect(bar.airplay).toBe(false);
    expect(zoneStatus(bar)).toBe("Paused · Song · A, B");
    expect(zoneStatus(patio)).toBe("No speakers mapped");
  });

  it("moves linked zones by the same step and keeps their balance", () => {
    const all = zones();
    const members = all.slice(0, 2);
    expect(groupLevel(members)).toBe(-6);
    const next = shiftGroup(all, members, -16);
    expect(next.map((zone) => zone.master)).toEqual([-16, -30, -12]);
  });

  it("is muted only when every member is muted", () => {
    const [bar, patio] = zones();
    expect(groupMuted([{ ...bar, muted: true }, patio])).toBe(false);
    expect(groupMuted([{ ...bar, muted: true }])).toBe(true);
  });

  it("names the transmit channel from one", () => {
    expect(txLabel(0, false)).toBe("TX 1");
    expect(txLabel(2, true)).toBe("TX 3 and 4");
    expect(txLabel(undefined, false)).toBe("-");
  });
});
