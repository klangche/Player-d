import { describe, expect, it } from "vitest";
import { applyPlaces, applyReceivers, groupLevel, groupMuted, mergeLevels, newZone, shiftGroup, txLabel, zoneStatus } from "./live";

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
    expect(groupLevel(all.slice(0, 2))).toBe(-6);
    const down = shiftGroup(all, all.slice(0, 2), -60, null);
    expect(down.zones.map((zone) => zone.master)).toEqual([-60, -60, -12]);
    const back = shiftGroup(down.zones, down.zones.slice(0, 2), -6, down.base);
    expect(back.zones.map((zone) => zone.master)).toEqual([-6, -20, -12]);
  });

  it("saves only the changed zones and keeps the others", () => {
    const zone = (master: number, speakers = {}) => ({ master, muted: false, active: "dante", sources: {}, speakers });
    const merged = mergeLevels(
      { zones: { bar: zone(-6, { a: { level: -3, muted: false } }), patio: zone(-30) } },
      { zones: { bar: zone(-10), patio: zone(-12) } },
      ["bar"],
    );
    expect(merged.zones?.bar.master).toBe(-10);
    expect(merged.zones?.bar.speakers).toHaveProperty("a");
    expect(merged.zones?.patio.master).toBe(-30);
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
