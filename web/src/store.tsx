// Test-build store (#66): zones and patch live in memory.
// Every action here is local; nothing is sent to core.
//
// Volume: the zone master is the max. A source or speaker level stays at
// or below it. The "All zones" master sets every zone's max.

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import {
  canPatch,
  layoutChannels,
  seedDevices,
  seedPatch,
  seedZones,
  type Device,
  type PatchRequest,
  type PatchRow,
  type Speaker,
  type Zone,
} from "./mock";
import { clampDb } from "./volume";

export interface Store {
  zones: Zone[];
  devices: Device[];
  patch: PatchRow[];
  zone(slug: string): Zone | undefined;
  setZone(slug: string, change: Partial<Zone>): void;
  setSource(slug: string, kind: Zone["active"], change: Partial<Zone["sources"][number]>): void;
  setSpeaker(zoneSlug: string, speakerId: string, change: Partial<Speaker>): void;
  patchChannel(request: PatchRequest): string | null;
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

/** Set a zone max and pull its sources and speakers down to it. */
function limitToMaster(zone: Zone, master: number): Zone {
  return {
    ...zone,
    master,
    sources: zone.sources.map((source) => (source.level > master ? { ...source, level: master } : source)),
    speakers: zone.speakers.map((speaker) => (speaker.level > master ? { ...speaker, level: master } : speaker)),
  };
}

let nextId = 100;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [zones, setZones] = useState<Zone[]>(seedZones);
  const [devices, setDevices] = useState<Device[]>(seedDevices);
  const [patch, setPatch] = useState<PatchRow[]>(seedPatch);

  const store = useMemo<Store>(() => {
    const updateZone = (slug: string, change: Partial<Zone>) => {
      setZones((current) => {
        const master = change.master === undefined ? undefined : clampDb(change.master);
        const next = current.map((zone) => {
          if (zone.slug !== slug) {
            return zone;
          }
          if (master === undefined) {
            return { ...zone, ...change };
          }
          return limitToMaster({ ...zone, ...change, master }, master);
        });
        if (master === undefined) {
          return next;
        }
        if (slug === "all-zones") {
          // One group max: it applies to every zone.
          return next.map((zone) =>
            zone.slug === "all-zones" ? zone : limitToMaster({ ...zone, muted: change.muted ?? zone.muted }, master),
          );
        }
        // A real zone changed: the group shows the loudest zone.
        const loudest = Math.max(
          ...next.filter((zone) => zone.slug !== "all-zones").map((zone) => zone.master),
        );
        return next.map((zone) => (zone.slug === "all-zones" ? { ...zone, master: loudest } : zone));
      });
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
          current.map((zone) => {
            if (zone.slug !== slug) {
              return zone;
            }
            const level = change.level === undefined ? undefined : Math.min(clampDb(change.level), zone.master);
            return {
              ...zone,
              sources: zone.sources.map((source) =>
                source.kind === kind ? { ...source, ...change, ...(level === undefined ? {} : { level }) } : source,
              ),
            };
          }),
        );
      },
      setSpeaker: (zoneSlug, speakerId, change) => {
        setZones((current) =>
          current.map((zone) => {
            if (zone.slug !== zoneSlug) {
              return zone;
            }
            const level = change.level === undefined ? undefined : Math.min(clampDb(change.level), zone.master);
            return {
              ...zone,
              speakers: zone.speakers.map((speaker) =>
                speaker.id === speakerId
                  ? { ...speaker, ...change, ...(level === undefined ? {} : { level }) }
                  : speaker,
              ),
            };
          }),
        );
      },
      patchChannel: (request) => {
        const reason = canPatch(patch, request, zones.length);
        if (reason) {
          return reason;
        }
        const id = `p-${nextId++}`;
        setPatch((current) => [...current, { id, ...request }]);
        const device = devices.find((item) => item.id === request.deviceId);
        const speaker: Speaker = {
          id: `sp-${id}`,
          patchId: id,
          label: request.label,
          device: device?.name ?? request.deviceId,
          layout: request.layout,
          level: -24,
          muted: false,
          signal: false,
        };
        setZones((current) =>
          current.map((zone) =>
            zone.slug === request.zoneSlug
              ? { ...zone, speakers: [...zone.speakers, { ...speaker, level: Math.min(speaker.level, zone.master) }] }
              : zone,
          ),
        );
        return null;
      },
      removePatch: (rowId) => {
        setPatch((current) => current.filter((item) => item.id !== rowId));
        setZones((current) =>
          current.map((zone) => ({
            ...zone,
            speakers: zone.speakers.filter((speaker) => speaker.patchId !== rowId),
          })),
        );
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

/** Which channels of a device are used. A stereo row uses two. */
export function usedChannels(patch: PatchRow[], deviceId: string): Map<number, PatchRow> {
  const map = new Map<number, PatchRow>();
  for (const row of patch) {
    if (row.deviceId !== deviceId) {
      continue;
    }
    for (let channel = row.channel; channel < row.channel + layoutChannels(row.layout); channel += 1) {
      map.set(channel, row);
    }
  }
  return map;
}
