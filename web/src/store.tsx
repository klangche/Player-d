// Test-build store (#66): zones, Dante speakers and patch live in memory.
// Every action here is local; nothing is sent to a Dante device yet.
// Dante only: every Dante device is a speaker. No amps.

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import {
  canPatch,
  layoutChannels,
  linkedZones,
  seedDevices,
  seedGroups,
  seedPatch,
  seedZones,
  slugify,
  zonesInGroup,
  type Device,
  type PatchRequest,
  type PatchRow,
  type SourceKind,
  type Speaker,
  type Zone,
  type ZoneGroup,
} from "./mock";

export type AnyZone = Zone | ZoneGroup;

export interface Store {
  zones: Zone[];
  groups: ZoneGroup[];
  devices: Device[];
  patch: PatchRow[];
  zone(slug: string): Zone | undefined;
  group(slug: string): ZoneGroup | undefined;
  /** Real zones plus named groups ("All zones" first), for lists. */
  allZones(): AnyZone[];
  isGroup(slug: string): boolean;
  setZone(slug: string, change: Partial<Zone>): void;
  setGroup(slug: string, change: Partial<ZoneGroup>): void;
  renameZone(slug: string, name: string): void;
  renameGroup(slug: string, name: string): void;
  setZoneGroup(zoneSlug: string, groupSlug: string): void;
  createGroup(name: string, zoneSlugs: string[]): string;
  unlinkGroup(groupSlug: string): void;
  setSource(slug: string, kind: SourceKind, change: Partial<Zone["sources"][number]>): void;
  setSpeaker(zoneSlug: string, speakerId: string, change: Partial<Speaker>): void;
  setSend(groupSlug: string, targetSlug: string, level: number): void;
  patchChannel(request: PatchRequest): string | null;
  movePatch(rowId: string, zoneSlug: string): string | null;
  removePatch(rowId: string): void;
  addDevice(name: string, ip: string, rxChannels: number): string;
  removeDevice(deviceId: string): void;
  linked(slug: string): Zone[];
  zonesIn(groupSlug: string): Zone[];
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
  const [groups, setGroups] = useState<ZoneGroup[]>(seedGroups);
  const [devices, setDevices] = useState<Device[]>(seedDevices);
  const [patch, setPatch] = useState<PatchRow[]>(seedPatch);

  const store = useMemo<Store>(() => {
    const findZone = (slug: string) => zones.find((zone) => zone.slug === slug);
    const findGroup = (slug: string) => groups.find((group) => group.slug === slug);

    return {
      zones,
      groups,
      devices,
      patch,
      zone: findZone,
      group: findGroup,
      allZones: () => [...groups, ...zones],
      isGroup: (slug) => Boolean(findGroup(slug)),
      setZone: (slug, change) => {
        setZones((current) => current.map((zone) => (zone.slug === slug ? { ...zone, ...change } : zone)));
      },
      setGroup: (slug, change) => {
        setGroups((current) => current.map((group) => (group.slug === slug ? { ...group, ...change } : group)));
      },
      renameZone: (slug, name) => {
        const clean = name.trim();
        if (!clean) return;
        setZones((current) => current.map((zone) => (zone.slug === slug ? { ...zone, name: clean } : zone)));
      },
      renameGroup: (slug, name) => {
        const clean = name.trim();
        if (!clean) return;
        setGroups((current) => current.map((group) => (group.slug === slug ? { ...group, name: clean } : group)));
      },
      setZoneGroup: (zoneSlug, groupSlug) => {
        setZones((current) =>
          current.map((zone) =>
            zone.slug === zoneSlug ? { ...zone, groupSlug: groupSlug || undefined } : zone,
          ),
        );
      },
      createGroup: (name, zoneSlugs) => {
        const clean = name.trim() || "Linked zones";
        let slug = slugify(clean);
        if (groups.some((group) => group.slug === slug) || zones.some((zone) => zone.slug === slug)) {
          slug = `${slug}-${nextId++}`;
        }
        const sends: Record<string, number> = {};
        for (const zoneSlug of zoneSlugs) sends[zoneSlug] = 70;
        setGroups((current) => [
          ...current,
          { slug, name: clean, master: 70, muted: false, active: "all", sources: [], playing: {}, sends },
        ]);
        setZones((current) =>
          current.map((zone) => (zoneSlugs.includes(zone.slug) ? { ...zone, groupSlug: slug } : zone)),
        );
        return slug;
      },
      unlinkGroup: (groupSlug) => {
        setZones((current) =>
          current.map((zone) => (zone.groupSlug === groupSlug ? { ...zone, groupSlug: undefined } : zone)),
        );
        setGroups((current) => current.filter((group) => group.slug !== groupSlug));
      },
      setSource: (slug, kind, change) => {
        const apply = <T extends AnyZone>(item: T): T => ({
          ...item,
          sources: item.sources.map((source) => (source.kind === kind ? { ...source, ...change } : source)),
        });
        setZones((current) => current.map((zone) => (zone.slug === slug ? apply(zone) : zone)));
        setGroups((current) => current.map((group) => (group.slug === slug ? apply(group) : group)));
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
      setSend: (groupSlug, targetSlug, level) => {
        setGroups((current) =>
          current.map((group) =>
            group.slug !== groupSlug
              ? group
              : { ...group, sends: { ...group.sends, [targetSlug]: clampLevel(level) } },
          ),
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
          level: 60,
          muted: false,
          signal: false,
        };
        setZones((current) =>
          current.map((zone) =>
            zone.slug === request.zoneSlug ? { ...zone, speakers: [...zone.speakers, speaker] } : zone,
          ),
        );
        return null;
      },
      movePatch: (rowId, zoneSlug) => {
        const row = patch.find((item) => item.id === rowId);
        if (!row || row.zoneSlug === zoneSlug) return null;
        if (!zones.some((zone) => zone.slug === zoneSlug)) return "Zone not found.";
        setPatch((current) => current.map((item) => (item.id === rowId ? { ...item, zoneSlug } : item)));
        setZones((current) =>
          current.map((zone) => {
            if (zone.slug === row.zoneSlug) {
              return { ...zone, speakers: zone.speakers.filter((speaker) => speaker.patchId !== rowId) };
            }
            if (zone.slug === zoneSlug) {
              const speaker = rowSpeaker(zones, row);
              return speaker ? { ...zone, speakers: [...zone.speakers, speaker] } : zone;
            }
            return zone;
          }),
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
      addDevice: (name, ip, rxChannels) => {
        const clean = name.trim();
        if (!clean) return "Device name is required.";
        if (devices.some((device) => device.name.toLowerCase() === clean.toLowerCase())) {
          return `A Dante speaker named ${clean} already exists.`;
        }
        const channels = Math.max(1, Math.min(256, rxChannels || 2));
        setDevices((current) => [
          ...current,
          { id: `dante-${nextId++}`, name: clean, ip: ip.trim(), rate: 48000, reachable: true, rxChannels: channels },
        ]);
        return "";
      },
      removeDevice: (deviceId) => {
        const rows = patch.filter((row) => row.deviceId === deviceId);
        setPatch((current) => current.filter((row) => row.deviceId !== deviceId));
        setZones((current) =>
          current.map((zone) => ({
            ...zone,
            speakers: zone.speakers.filter(
              (speaker) => !rows.some((row) => row.id === speaker.patchId),
            ),
          })),
        );
        setDevices((current) => current.filter((device) => device.id !== deviceId));
      },
      linked: (slug) => linkedZones(zones, slug),
      zonesIn: (groupSlug) => zonesInGroup(zones, groupSlug),
      reset: () => {
        nextId = 100;
        setZones(seedZones());
        setGroups(seedGroups());
        setDevices(seedDevices());
        setPatch(seedPatch());
      },
    };
  }, [zones, groups, devices, patch]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

function rowSpeaker(zones: Zone[], row: PatchRow): Speaker | undefined {
  for (const zone of zones) {
    const speaker = zone.speakers.find((item) => item.patchId === row.id);
    if (speaker) return speaker;
  }
  return undefined;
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
