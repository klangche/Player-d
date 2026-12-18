// Dante matrix helpers: 1-based RX inputs (1..256) to 1-based TX outputs
// (1..256), the 32-channel matrix window and the test-build mock desk.

import type { MixerResponse, MixerRoute, SpeakerOut } from "./api";
import { clampDb } from "./volume";

/** The matrix shows this many rows and columns at once. */
export const MIXER_WINDOW = 32;

export function routeKey(input: number, output: number): string {
  return `${input}:${output}`;
}

export function findRoute(routes: MixerRoute[], input: number, output: number): MixerRoute | undefined {
  return routes.find((route) => route.input === input && route.output === output);
}

/** Keeps routes inside the layout, clamps levels, drops repeats and sorts. */
export function normalizeMatrix(routes: MixerRoute[], rxChannels: number, txChannels: number): MixerRoute[] {
  const unique = new Map<string, MixerRoute>();
  for (const route of routes) {
    if (!Number.isInteger(route.input) || !Number.isInteger(route.output)) continue;
    if (route.input < 1 || route.input > rxChannels || route.output < 1 || route.output > txChannels) continue;
    unique.set(routeKey(route.input, route.output), {
      input: route.input,
      output: route.output,
      level: clampDb(route.level),
      muted: route.muted === true,
    });
  }
  return [...unique.values()].sort((a, b) => a.input - b.input || a.output - b.output);
}

/** Adds a route or replaces the route at the same input and output. */
export function upsertRoute(routes: MixerRoute[], route: MixerRoute): MixerRoute[] {
  return normalizeMatrix(
    [...routes.filter((item) => !(item.input === route.input && item.output === route.output)), route],
    256,
    256,
  );
}

export function removeRoute(routes: MixerRoute[], input: number, output: number): MixerRoute[] {
  return routes.filter((route) => !(route.input === input && route.output === output));
}

/** Names for TX channels 1..txChannels from the speaker slots. */
export function outputLabels(speakers: SpeakerOut[], txChannels: number): string[] {
  const labels = Array.from({ length: txChannels }, (_, index) => `Out ${index + 1}`);
  for (const speaker of speakers) {
    const name = speaker.label.trim() || `Out ${speaker.startChannel + 1}`;
    if (speaker.channels >= 2) {
      if (speaker.startChannel >= 0 && speaker.startChannel < txChannels) labels[speaker.startChannel] = `${name} L`;
      if (speaker.startChannel + 1 >= 0 && speaker.startChannel + 1 < txChannels) {
        labels[speaker.startChannel + 1] = `${name} R`;
      }
    } else if (speaker.startChannel >= 0 && speaker.startChannel < txChannels) {
      labels[speaker.startChannel] = name;
    }
  }
  return labels;
}

export function pageCount(total: number, size = MIXER_WINDOW): number {
  return Math.max(1, Math.ceil(Math.max(1, total) / size));
}

export function clampPage(page: number, total: number, size = MIXER_WINDOW): number {
  return Math.max(0, Math.min(page, pageCount(total, size) - 1));
}

/** 1-based inclusive first and last channel in one page. */
export function pageRange(page: number, total: number, size = MIXER_WINDOW): [number, number] {
  const first = clampPage(page, total, size) * size + 1;
  return [first, Math.min(Math.max(1, total), first + size - 1)];
}

export function pageOf(channel: number, size = MIXER_WINDOW): number {
  return Math.floor((Math.max(1, channel) - 1) / size);
}

/** The test-build desk: a 256 x 256 device with routes in every part of the field. */
export function seedMixer(): MixerResponse {
  const routes: MixerRoute[] = [
    { input: 1, output: 1, level: -6, muted: false },
    { input: 2, output: 2, level: -6, muted: false },
    { input: 1, output: 3, level: -12, muted: false },
    { input: 3, output: 4, level: -9, muted: true },
    { input: 4, output: 1, level: -18, muted: false },
    { input: 8, output: 2, level: -15, muted: false },
    { input: 40, output: 5, level: -6, muted: false },
    { input: 33, output: 9, level: -12, muted: false },
    { input: 64, output: 31, level: -3, muted: false },
    { input: 140, output: 140, level: -12, muted: false },
    { input: 129, output: 160, level: -20, muted: false },
    { input: 5, output: 256, level: -12, muted: false },
    { input: 256, output: 256, level: -1, muted: false },
  ];
  const speakers: SpeakerOut[] = [
    { id: "mock-front", label: "Front", channels: 2, startChannel: 0 },
    { id: "mock-sub", label: "Sub", channels: 1, startChannel: 2 },
    { id: "mock-ceiling", label: "Ceiling", channels: 1, startChannel: 3 },
  ];
  return {
    state: {
      master: -12,
      muted: false,
      sources: {
        dante: { level: -12, muted: false },
        spotify: { level: -18, muted: false },
        airplay: { level: -18, muted: false },
      },
      speakers: {},
      matrix: normalizeMatrix(routes, 256, 256),
    },
    layout: {
      speakers,
      zones: [{ slug: "mock", name: "Mock zone", primary: true, speakers }],
      txChannels: 256,
      rxChannels: 256,
      deviceName: "pd-mock",
      sampleRate: 48000,
    },
    audio: { running: false, error: null },
  };
}
