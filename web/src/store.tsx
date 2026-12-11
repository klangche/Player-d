// Test-build store (#66): zones, patch and devices live in memory.
// Every action here is local; nothing is sent to core.

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import {
  canPatch,
  layoutChannels,
  seedDevices,
  seedPatch,
  seedZones,
  type Device,
  type Layout,
  type PatchRequest,
  type PatchRow,
  type Speaker,
  type Zone,
} from "./mock";

export interface Store {
  zones: Zone[];
  devices: Device[];
  patch: PatchRow[];
  zone(slug: string): Zone | undefined;
  setZone(slug: string, change: Partial<Zone>): void;
  setSource(slug: string, kind: Zone["active"], change: Partial<Zone["sources"][number]>): void;
  setSpeaker(zoneSlug: string, speakerId: string, change: Partial<Speaker>): void;
  setSend(zoneSlug: string, targetSlug: string, level: number): void;
  patchChannel(request: PatchRequest): string | null;
  updatePatch(rowId: string, change: Partial<PatchRow>): void;
  removePatch(rowId: string): void;
  reset(): void;
}

const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) {
    throw new Error("useStore needs StoreProvider");
  }
  return store;
}

function clampLevel(level: number): number {
  return Math.max(0, Math.min(100, Math.round(level)));
}

let nextId = 100;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [zones, setZones] = useState<Zone[]>(seedZones);
  const [devices, setDevices] = useState<Device[]>(seedDevices);
  const [patch, setPatch] = useState<PatchRow[]>(seedPatch);

  const store = useMemo<Store>(() => {
    const updateZone = (slug: string, change: Partial<Zone>) => {
      setZones((current) => current.map((zone) => (zone.slug === slug ? { ...zone, ...change } : zone)));
    };

    const findZone = (slug: string) => zones.find((zone) => zone.slug === slug);

    return {
      zones,
      devices,
      patch,
      zone: findZone,
      setZone: updateZone,
      setSource: (slug, kind, change) => {
        setZones((current) =>
          current.map((zone) =>
            zone.slug !== slug
              ? zone
              : {
                  ...zone,
                  sources: zone.sources.map((source) =>
                    source.kind === kind ? { ...source, ...change } : source,
                  ),
                },
          ),
        );
      },
      setSpeaker: (zoneSlug, speakerId, change) => {
        setZones((current) =>
          current.map((zone) =>
            zone.slug !== zoneSlug
              ? zone
              : {
                  ...zone,
                  speakers: zone.speakers.map((speaker) =>
                    speaker.id === speakerId
                      ? { ...speaker, ...change, level: change.level === undefined ? speaker.level : clampLevel(change.level) }
                      : speaker,
                  ),
                },
          ),
        );
      },
      setSend: (zoneSlug, targetSlug, level) => {
        setZones((current) =>
          current.map((zone) =>
            zone.slug !== zoneSlug
              ? zone
              : { ...zone, sends: { ...zone.sends, [targetSlug]: clampLevel(level) } },
          ),
        );
      },
      patchChannel: (request) => {
        const reason = canPatch(patch, request, zones.length);
        if (reason) {
          return reason;
        }
        const id = `p-${nextId++}`;
        const row: PatchRow = { id, ...request };
        setPatch((current) => [...current, row]);
        if (request.direction === "rx") {
          const device = devices.find((item) => item.id === request.deviceId);
          const speaker: Speaker = {
            id: `sp-${id}`,
            patchId: id,
            label: request.label,
            device: device?.name ?? request.deviceId,
            layout: request.layout,
            level: 60,
            muted: false,
            signal: false,
          };
          setZones((current) =>
            current.map((zone) =>
              zone.slug === request.zoneSlug
                ? { ...zone, speakers: [...zone.speakers, speaker] }
                : zone,
            ),
          );
        }
        return null;
      },
      updatePatch: (rowId, change) => {
        setPatch((current) =>
          current.map((row) => (row.id === rowId ? { ...row, ...change } : row)),
        );
        setZones((current) =>
          current.map((zone) => ({
            ...zone,
            speakers: zone.speakers.map((speaker) =>
              speaker.patchId === rowId
                ? {
                    ...speaker,
                    label: change.label ?? speaker.label,
                    layout: change.layout ?? speaker.layout,
                  }
                : speaker,
            ),
          })),
        );
      },
      removePatch: (rowId) => {
        const row = patch.find((item) => item.id === rowId);
        setPatch((current) => current.filter((item) => item.id !== rowId));
        if (row?.direction === "rx") {
          setZones((current) =>
            current.map((zone) => ({
              ...zone,
              speakers: zone.speakers.filter((speaker) => speaker.patchId !== rowId),
            })),
          );
        }
      },
      reset: () => {
        nextId = 100;
        setZones(seedZones());
        setDevices(seedDevices());
        setPatch(seedPatch());
      },
    };
  }, [zones, devices, patch]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

/** Which channels of a device are used, by direction. */
export function usedChannels(patch: PatchRow[], deviceId: string, direction: "rx" | "tx"): Map<number, PatchRow> {
  const map = new Map<number, PatchRow>();
  for (const row of patch) {
    if (row.deviceId !== deviceId || row.direction !== direction) {
      continue;
    }
    const count = direction === "rx" ? layoutChannels(row.layout) : 1;
    for (let channel = row.channel; channel < row.channel + count; channel += 1) {
      map.set(channel, row);
    }
  }
  return map;
}

export type { Layout };
