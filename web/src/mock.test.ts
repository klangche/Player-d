import { describe, expect, it } from "vitest";
import {
  canPatch,
  inputChannelCount,
  layoutChannels,
  MAX_CHANNELS,
  seedPatch,
  speakerChannelCount,
  type PatchRow,
  type PatchRequest,
} from "./mock";

const base: PatchRequest = {
  deviceId: "amp-1",
  channel: 2,
  direction: "rx",
  zoneSlug: "studio",
  label: "Front",
  layout: "mono-lr",
};

describe("channel counts", () => {
  it("counts a stereo speaker as two channels", () => {
    expect(layoutChannels("stereo")).toBe(2);
    expect(layoutChannels("mono-lr")).toBe(1);
  });

  it("counts rx and tx rows apart", () => {
    const rows = seedPatch();
    expect(speakerChannelCount(rows)).toBe(5);
    expect(inputChannelCount(rows)).toBe(2);
  });
});

describe("canPatch", () => {
  it("accepts a free Rx channel", () => {
    expect(canPatch(seedPatch(), base, 4)).toBeNull();
  });

  it("refuses an Rx channel that is already patched", () => {
    expect(canPatch(seedPatch(), { ...base, channel: 1 }, 4)).toMatch(/already patched/);
  });

  it("refuses a stereo speaker when the next channel is used", () => {
    const reason = canPatch(seedPatch(), { ...base, channel: 2, layout: "stereo" }, 4);
    expect(reason).toMatch(/two free channels/);
  });

  it("accepts the same Tx channel in several zones", () => {
    const request: PatchRequest = {
      deviceId: "mic-in",
      channel: 1,
      direction: "tx",
      zoneSlug: "studio",
      label: "Dante in 1",
      layout: "mono-lr",
    };
    expect(canPatch(seedPatch(), request, 4)).toBeNull();
  });

  it("refuses more speaker channels than the cap", () => {
    const rows: PatchRow[] = Array.from({ length: MAX_CHANNELS }, (_, i) => ({
      id: `p${i}`,
      deviceId: "amp-1",
      channel: i + 1,
      direction: "rx",
      zoneSlug: "showroom",
      label: "S",
      layout: "mono-lr",
    }));
    expect(canPatch(rows, base, 4)).toMatch(/256 of 256/);
  });

  it("refuses a patch without a zone", () => {
    expect(canPatch(seedPatch(), base, 0)).toMatch(/Create a zone/);
  });
});
