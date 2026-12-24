import { describe, expect, it } from "vitest";
import {
  MIXER_WINDOW,
  clampPage,
  findRoute,
  normalizeMatrix,
  outputLabels,
  pageCount,
  pageOf,
  pageRange,
  removeRoute,
  seedMixer,
  upsertRoute,
} from "./mixer";

describe("Dante matrix helpers", () => {
  it("keeps routes inside the layout, clamps levels and drops repeats", () => {
    const routes = normalizeMatrix(
      [
        { input: 2, output: 3, level: -6, muted: false },
        { input: 0, output: 1, level: -6, muted: false },
        { input: 1, output: 9, level: -6, muted: false },
        { input: 1, output: 1, level: 20, muted: false },
        { input: 1, output: 1, level: -100, muted: true },
        { input: 4, output: 2, level: -3, muted: false },
      ],
      4,
      4,
    );

    expect(routes).toEqual([
      { input: 1, output: 1, level: -60, muted: true },
      { input: 2, output: 3, level: -6, muted: false },
      { input: 4, output: 2, level: -3, muted: false },
    ]);
  });

  it("adds, replaces and removes one crosspoint", () => {
    const start = [{ input: 1, output: 2, level: -12, muted: false }];
    const added = upsertRoute(start, { input: 2, output: 1, level: -6, muted: false });
    expect(added).toHaveLength(2);
    expect(findRoute(added, 2, 1)?.level).toBe(-6);

    const replaced = upsertRoute(added, { input: 1, output: 2, level: -20, muted: true });
    expect(replaced).toHaveLength(2);
    expect(findRoute(replaced, 1, 2)).toEqual({ input: 1, output: 2, level: -20, muted: true });

    expect(removeRoute(replaced, 1, 2)).toEqual([{ input: 2, output: 1, level: -6, muted: false }]);
  });

  it("names output channels from the speaker slots", () => {
    const labels = outputLabels(
      [
        { id: "a", label: "Front", channels: 2, startChannel: 0 },
        { id: "b", label: "Sub", channels: 1, startChannel: 2 },
      ],
      5,
    );
    expect(labels).toEqual(["Front L", "Front R", "Sub", "Out 4", "Out 5"]);
  });

  it("pages a 256 channel matrix in windows of 32", () => {
    expect(MIXER_WINDOW).toBe(32);
    expect(pageCount(256)).toBe(8);
    expect(pageCount(2)).toBe(1);
    expect(pageRange(0, 256)).toEqual([1, 32]);
    expect(pageRange(7, 256)).toEqual([225, 256]);
    expect(pageRange(1, 40)).toEqual([33, 40]);
    expect(pageOf(32)).toBe(0);
    expect(pageOf(33)).toBe(1);
    expect(clampPage(99, 256)).toBe(7);
    expect(clampPage(-2, 256)).toBe(0);
  });

  it("seeds a full 256 x 256 test desk with routes in several blocks", () => {
    const desk = seedMixer();
    expect(desk.layout.rxChannels).toBe(256);
    expect(desk.layout.txChannels).toBe(256);
    expect(desk.state.matrix.length).toBeGreaterThan(8);
    expect(findRoute(desk.state.matrix, 256, 256)?.level).toBe(-1);
    expect(findRoute(desk.state.matrix, 3, 4)?.muted).toBe(true);
    expect(desk.layout.zones).toHaveLength(1);
    expect(desk.layout.zones?.[0].speakers).toEqual(desk.layout.speakers);
  });
});
