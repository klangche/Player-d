import { describe, expect, it } from "vitest";
import {
  canPatch,
  layoutChannels,
  MAX_CHANNELS,
  seedPatch,
  speakerChannelCount,
  type PatchRequest,
  type PatchRow,
} from "./mock";

const base: PatchRequest = {
  deviceId: "dante-s1",
  channel: 2,
  zoneSlug: "studio",
  label: "Front",
  layout: "mono-lr",
};

describe("channel counts", () => {
  it("counts a stereo speaker as two channels", () => {
    expect(layoutChannels("stereo")).toBe(2);
    expect(layoutChannels("mono-lr")).toBe(1);
  });

  it("adds the seeded speakers", () => {
    expect(speakerChannelCount(seedPatch())).toBe(5);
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

  it("refuses more speaker channels than the cap", () => {
    const rows: PatchRow[] = Array.from({ length: MAX_CHANNELS }, (_, i) => ({
      id: `p${i}`,
      deviceId: "dante-s1",
      channel: i + 1,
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
