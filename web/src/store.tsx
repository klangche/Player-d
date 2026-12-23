// The app state. With the zone app running, every value comes from it and
// changes are saved there. Without it (README screenshots), the demo data
// in mock.ts is shown and nothing is saved.

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  addDanteDevice,
  fetchDanteDevices,
  fetchDantePatch,
  fetchLevels,
  fetchPlaces,
  fetchSpotify,
  fetchAirPlay,
  fetchZoneGroups,
  mapDanteSpeaker,
  removeDanteDevice,
  saveLevels,
  savePlaces,
  saveZoneGroups,
  unmapDanteSpeaker,
  uploadPlaceMap,
  type DanteDevice,
  type DanteMap,
  type FloorPlan,
  type LevelsState,
  type LinkedZone,
  type PlaceZone,
  type ZoneGroups,
  type ZoneLevels,
  type ZoneLink,
} from "./api";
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
  type Layout,
  type PatchRequest,
  type PatchRow,
  type SourceKind,
  type Speaker,
  type Zone,
  type ZoneGroup,
} from "./mock";
import { clampDb } from "./volume";
import { missingPlaceFields, seedPlaces } from "./places";
import { applyPlaces, applyReceivers, groupLevel, mergeLevels, shiftGroup, type GroupBase } from "./live";

export type AnyZone = Zone | ZoneGroup;

export interface Store {
  /** true = the zone app did not answer: demo data, nothing saved. */
  demo: boolean;
  /** false until the first load has finished. */
  ready: boolean;
  zones: Zone[];
  groups: ZoneGroup[];
  devices: Device[];
  patch: PatchRow[];
  /** true = reading and saving in the zone app. false = mock only. null = checking. */
  danteLive: boolean | null;
  /** Why the zone app is not reachable, when danteLive is false. */
  danteError: string | null;
  /** Same as danteLive, for the linked zones in /config/groups.json. */
  groupsLive: boolean | null;
  /** Why the linked zones are not saved in the zone app. */
  groupsError: string | null;
  /** true = levels and active source save in /config/levels.json. */
  levelsLive: boolean | null;
  /** Why the levels are not saved in the zone app. */
  levelsError: string | null;
  /** Every zone with its building, floor, room, map and floor position. */
  places: PlaceZone[];
  /** One floor plan per building and floor. */
  plans: FloorPlan[];
  /** true = places save in places.json in the zone app. */
  placesLive: boolean | null;
  /** Why the places are not saved in the zone app. */
  placesError: string | null;
  zone(slug: string): Zone | undefined;
  group(slug: string): ZoneGroup | undefined;
  /** The saved place for a zone slug. */
  place(slug: string): PlaceZone | undefined;
  /** Real zones plus named groups ("All zones" first), for lists. */
  allZones(): AnyZone[];
  isGroup(slug: string): boolean;
  setZone(slug: string, change: Partial<Zone>): void;
  /** Moves every zone in a linked zone by the same step. */
  setGroupLevel(slug: string, level: number): void;
  setGroupMuted(slug: string, muted: boolean): void;
  renameZone(slug: string, name: string): Promise<string | null>;
  renameGroup(slug: string, name: string): void;
  /** Saves a place, new or edited. Building, floor, room and zone name are required. */
  savePlace(next: PlaceZone): Promise<string | null>;
  /** Deletes a zone place. The typed name and "delete" must match. */
  deletePlace(slug: string, typedName: string, confirm: string): Promise<string | null>;
  /** Saves the floor plan for one building and floor. */
  savePlan(plan: FloorPlan): Promise<string | null>;
  /** Uploads one room map or floor plan. Returns the saved name, or an error. */
  uploadMap(key: string, file: File): Promise<{ name?: string; error?: string }>;
  /** Moves a layout unit (one room or linked rooms) on the floor plan, in percent. */
  movePlaces(slugs: string[], x: number, y: number): void;
  setZoneGroup(zoneSlug: string, groupSlug: string): void;
  createGroup(name: string, zoneSlugs: string[]): string;
  unlinkGroup(groupSlug: string): void;
  setSource(slug: string, kind: SourceKind, change: Partial<Zone["sources"][number]>): void;
  setSpeaker(zoneSlug: string, speakerId: string, change: Partial<Speaker>): void;
  patchChannel(request: PatchRequest): Promise<string | null>;
  movePatch(rowId: string, zoneSlug: string): Promise<string | null>;
  removePatch(rowId: string): Promise<string | null>;
  addDevice(name: string, ip: string, rxChannels: number): Promise<string>;
  removeDevice(deviceId: string): Promise<string | null>;
  linked(slug: string): Zone[];
  zonesIn(groupSlug: string): Zone[];
}

const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) {
    throw new Error("useStore needs StoreProvider");
  }
  return store;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const SOURCE_KINDS: SourceKind[] = ["spotify", "airplay", "tidal", "dante", "all"];

/** Applies the saved levels and active source; a zone with none keeps its seed. */
function applyLevels(zones: Zone[], levels: LevelsState): Zone[] {
  return zones.map((zone) => {
    const saved = levels.zones?.[zone.slug];
    if (!saved) {
      return zone;
    }
    return {
        ...zone,
        master: clampDb(saved.master),
        muted: saved.muted,
        active: SOURCE_KINDS.includes(saved.active as SourceKind) ? (saved.active as SourceKind) : zone.active,
        sources: zone.sources.map((source) => {
          const level = saved.sources?.[source.kind];
          return level ? { ...source, level: clampDb(level.level), muted: level.muted } : source;
        }),
        speakers: zone.speakers.map((speaker) => {
          const level = saved.speakers?.[speaker.id];
          return level ? { ...speaker, level: clampDb(level.level), muted: level.muted } : speaker;
        }),
    };
  });
}

/** The zone levels in the shape the zone app saves. */
function levelsPayload(zones: Zone[]): LevelsState {
  const saved: Record<string, ZoneLevels> = {};
  for (const zone of zones) {
    saved[zone.slug] = {
      master: zone.master,
      muted: zone.muted,
      active: zone.active,
      sources: Object.fromEntries(
        zone.sources.map((source) => [source.kind, { level: source.level, muted: source.muted }] as const),
      ),
      speakers: Object.fromEntries(
        zone.speakers.map((speaker) => [speaker.id, { level: speaker.level, muted: speaker.muted }] as const),
      ),
    };
  }
  return { zones: saved };
}

function deviceFromApi(device: DanteDevice): Device {
  return {
    id: device.id,
    name: device.name,
    ip: device.ip ?? "",
    rate: device.rate || 48000,
    reachable: device.reachable ?? true,
    rxChannels: device.rxChannels || 2,
  };
}

/** The zone app stores the zone name; the web UI uses the zone slug. */
function rowFromApi(map: DanteMap, zones: Zone[]): PatchRow {
  const name = map.zoneName ?? "";
  const zone = zones.find((item) => item.name === name || item.slug === name);
  return {
    id: map.id,
    deviceId: map.deviceId,
    channel: map.channel,
    zoneSlug: zone?.slug ?? (name ? slugify(name) : ""),
    label: map.label || `Rx ${map.channel}`,
    layout: (map.layout as Layout) || "mono-lr",
    output: map.output,
  };
}

/** Rebuilds zone speakers from the map, and keeps the saved levels. */
function syncSpeakers(zones: Zone[], devices: Device[], patch: PatchRow[]): Zone[] {
  return zones.map((zone) => {
    const speakers: Speaker[] = patch
      .filter((row) => row.zoneSlug === zone.slug)
      .map((row) => {
        const old = zone.speakers.find((speaker) => speaker.patchId === row.id);
        return {
          id: old?.id ?? `sp-${row.id}`,
          patchId: row.id,
          label: row.label,
          device: devices.find((item) => item.id === row.deviceId)?.name ?? row.deviceId,
          layout: row.layout,
          level: old?.level ?? 0,
          muted: old?.muted ?? false,
          signal: old?.signal ?? false,
        };
      });
    return { ...zone, speakers };
  });
}

/** The zone app stores linked zones and links; sources stay in memory. */
function groupsPayload(groups: ZoneGroup[], zones: Zone[]): ZoneGroups {
  return {
    groups: groups.map((group) => ({
      slug: group.slug,
      name: group.name,
      master: group.master,
      muted: group.muted,
      active: group.active,
      sends: group.sends ?? {},
    })),
    links: zones
      .filter((zone) => Boolean(zone.groupSlug))
      .map((zone) => ({ zoneSlug: zone.slug, groupSlug: zone.groupSlug! })),
  };
}

function groupFromApi(entry: LinkedZone, old: ZoneGroup | undefined): ZoneGroup {
  return {
    slug: entry.slug,
    name: entry.name,
    master: entry.master ?? 70,
    muted: entry.muted ?? false,
    active: (entry.active as SourceKind) || "all",
    sources: old?.sources ?? [],
    playing: old?.playing ?? {},
    sends: entry.sends ?? {},
  };
}

/** Sets each zone's linked group from the saved links. */
function applyLinks(zones: Zone[], links: ZoneLink[]): Zone[] {
  return zones.map((zone) => {
    const link = links.find((item) => item.zoneSlug === zone.slug);
    return { ...zone, groupSlug: link?.groupSlug || undefined };
  });
}

let nextId = 100;

export function StoreProvider({ demo, children }: { demo: boolean; children: ReactNode }) {
  const [zones, setZones] = useState<Zone[]>(demo ? seedZones : []);
  const [groups, setGroups] = useState<ZoneGroup[]>(demo ? seedGroups : []);
  const [devices, setDevices] = useState<Device[]>(demo ? seedDevices : []);
  const [patch, setPatch] = useState<PatchRow[]>(demo ? seedPatch : []);
  const [ready, setReady] = useState(demo);
  // A level change is on its way: do not overwrite it with an older read.
  const levelsChanges = useRef(0);
  const levelsSaving = useRef(0);
  const dirtyZones = useRef(new Set<string>());
  const saveChain = useRef(Promise.resolve());
  const groupBase = useRef<GroupBase | null>(null);
  const [danteLive, setDanteLive] = useState<boolean | null>(null);
  const [danteError, setDanteError] = useState<string | null>(null);
  const [groupsLive, setGroupsLive] = useState<boolean | null>(null);
  const [groupsError, setGroupsError] = useState<string | null>(null);
  const [levelsLive, setLevelsLive] = useState<boolean | null>(null);
  const [levelsError, setLevelsError] = useState<string | null>(null);
  const [places, setPlaces] = useState<PlaceZone[]>(demo ? seedPlaces : []);
  const [plans, setPlans] = useState<FloorPlan[]>([]);
  const [placesLive, setPlacesLive] = useState<boolean | null>(null);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const placesRef = useRef(places);
  placesRef.current = places;
  const plansRef = useRef(plans);
  plansRef.current = plans;
  const zonesRef = useRef(zones);
  zonesRef.current = zones;
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const levelsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const placesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Saves the places in the zone app. Floor drags are batched. */
  function queueSavePlaces(nextPlaces: PlaceZone[], nextPlans: FloorPlan[]) {
    if (placesLive !== true) return;
    if (placesTimer.current) clearTimeout(placesTimer.current);
    placesTimer.current = setTimeout(() => {
      void savePlaces({ zones: nextPlaces, plans: nextPlans })
        .then(() => setPlacesError(null))
        .catch((error) => setPlacesError(messageOf(error)));
    }, 300);
  }

  /** Saves the linked zones in the zone app. Slider moves are batched. */
  function queueSaveGroups(nextGroups: ZoneGroup[], nextZones: Zone[]) {
    if (groupsLive !== true) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveZoneGroups(groupsPayload(nextGroups, nextZones)).catch((error) => setGroupsError(messageOf(error)));
    }, 300);
  }

  /**
   * Saves the changed zones. Slider moves are batched, and the other
   * zones are read first so a change from another phone is kept.
   */
  function queueSaveLevels(nextZones: Zone[]) {
    zonesRef.current.forEach((zone) => {
      if (nextZones.find((item) => item.slug === zone.slug) !== zone) dirtyZones.current.add(zone.slug);
    });
    zonesRef.current = nextZones;
    if (levelsLive !== true) return;
    levelsChanges.current += 1;
    if (levelsTimer.current) clearTimeout(levelsTimer.current);
    else levelsSaving.current += 1;
    levelsTimer.current = setTimeout(() => {
      levelsTimer.current = null;
      saveChain.current = saveChain.current.then(async () => {
        const slugs = [...dirtyZones.current];
        dirtyZones.current.clear();
        try {
          const server = await fetchLevels();
          await saveLevels(mergeLevels(server, levelsPayload(zonesRef.current), slugs));
          setLevelsError(null);
        } catch (error) {
          slugs.forEach((slug) => dirtyZones.current.add(slug));
          setLevelsError(messageOf(error));
        } finally {
          levelsSaving.current -= 1;
        }
      });
    }, 300);
  }

  async function loadPlaces() {
    try {
      const state = await fetchPlaces();
      const nextZones = applyPlaces(state.zones, zonesRef.current);
      zonesRef.current = nextZones;
      setPlaces(state.zones);
      setPlans(state.plans);
      setZones(nextZones);
      setPlacesLive(true);
      setPlacesError(null);
    } catch (error) {
      setPlacesLive(false);
      setPlacesError(messageOf(error));
    }
  }

  async function loadLevels() {
    try {
      const state = await fetchLevels();
      setZones((current) => applyLevels(current, state));
      setLevelsLive(true);
      setLevelsError(null);
    } catch (error) {
      setLevelsLive(false);
      setLevelsError(messageOf(error));
    }
  }

  async function loadGroups() {
    try {
      const state = await fetchZoneGroups();
      const nextGroups = state.groups.map((entry) =>
        groupFromApi(entry, groupsRef.current.find((group) => group.slug === entry.slug)),
      );
      setGroups(nextGroups);
      setZones((current) => applyLinks(current, state.links));
      setGroupsLive(true);
      setGroupsError(null);
    } catch (error) {
      setGroupsLive(false);
      setGroupsError(messageOf(error));
    }
  }

  async function loadDante() {
    try {
      const [apiDevices, apiPatch] = await Promise.all([fetchDanteDevices(), fetchDantePatch()]);
      const nextDevices = apiDevices.map(deviceFromApi);
      const nextPatch = apiPatch.map((map) => rowFromApi(map, zonesRef.current));
      setDevices(nextDevices);
      setPatch(nextPatch);
      setZones((current) => syncSpeakers(current, nextDevices, nextPatch));
      setDanteLive(true);
      setDanteError(null);
    } catch (error) {
      setDanteLive(false);
      setDanteError(messageOf(error));
    }
  }

  useEffect(() => {
    if (demo) return;
    void (async () => {
      // The places give the zone list; levels, groups and Dante map onto it.
      await loadPlaces();
      // Dante first: it creates the speakers the saved levels belong to.
      await loadDante();
      await Promise.all([loadGroups(), loadLevels()]);
      setReady(true);
    })();
    // Run once on load; the loaders read the current zones through zonesRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Now playing, and level changes made on other phones.
  useEffect(() => {
    if (demo || !ready) return;
    let alive = true;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      const seen = levelsChanges.current;
      try {
        const [spotify, airplay, levels] = await Promise.all([fetchSpotify(), fetchAirPlay(), fetchLevels()]);
        if (!alive) return;
        setZones((current) =>
          applyReceivers(
            seen === levelsChanges.current && levelsSaving.current === 0 ? applyLevels(current, levels) : current,
            spotify,
            airplay,
          ),
        );
      } catch {
        // The next tick tries again; saves report their own errors.
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [demo, ready]);

  const store = useMemo<Store>(() => {
    const updateZone = (slug: string, change: Partial<Zone>) => {
      const next = zones.map((zone) => {
        if (zone.slug !== slug) {
          return zone;
        }
        return { ...zone, ...change, master: clampDb(change.master ?? zone.master) };
      });
      setZones(next);
      queueSaveLevels(next);
    };

    const findZone = (slug: string) => zones.find((zone) => zone.slug === slug);
    const findGroup = (slug: string) => groups.find((group) => group.slug === slug);

    /** Saves the whole place state in the zone app (or in memory in the mock). */
    const writePlaces = async (nextPlaces: PlaceZone[], nextPlans: FloorPlan[]): Promise<string | null> => {
      if (placesLive === true) {
        try {
          const saved = await savePlaces({ zones: nextPlaces, plans: nextPlans });
          setPlaces(saved.zones ?? []);
          setPlans(saved.plans ?? []);
          setZones((current) => applyPlaces(saved.zones ?? [], current));
          setPlacesError(null);
          return null;
        } catch (error) {
          const message = messageOf(error);
          setPlacesError(message);
          return message;
        }
      }
      setPlaces(nextPlaces);
      setPlans(nextPlans);
      setZones((current) => applyPlaces(nextPlaces, current));
      return null;
    };

    /** Apply a device + map change, and rebuild the speaker lists. */
    const applyDante = (nextDevices: Device[], nextPatch: PatchRow[]) => {
      setDevices(nextDevices);
      setPatch(nextPatch);
      setZones((current) => syncSpeakers(current, nextDevices, nextPatch));
    };

    const members = (slug: string) => zonesInGroup(zones, slug);

    return {
      demo,
      ready,
      zones,
      groups,
      devices,
      patch,
      danteLive,
      danteError,
      groupsLive,
      groupsError,
      levelsLive,
      levelsError,
      places,
      plans,
      placesLive,
      placesError,
      zone: findZone,
      group: findGroup,
      place: (slug) => places.find((item) => item.slug === slug),
      allZones: () => [...groups, ...zones],
      isGroup: (slug) => Boolean(findGroup(slug)),
      setZone: updateZone,
      setGroupLevel: (slug, level) => {
        if (clampDb(level) === groupLevel(members(slug))) return;
        const { zones: next, base } = shiftGroup(zones, members(slug), level, groupBase.current);
        groupBase.current = base;
        setZones(next);
        queueSaveLevels(next);
      },
      setGroupMuted: (slug, muted) => {
        const slugs = new Set(members(slug).map((zone) => zone.slug));
        const next = zones.map((zone) => (slugs.has(zone.slug) ? { ...zone, muted } : zone));
        setZones(next);
        queueSaveLevels(next);
      },
      renameZone: async (slug, name) => {
        const clean = name.trim();
        if (!clean) return "Zone name is required.";
        const place = places.find((item) => item.slug === slug);
        if (!place) {
          setZones((current) => current.map((zone) => (zone.slug === slug ? { ...zone, name: clean } : zone)));
          return null;
        }
        if (place.zone === clean) return null;
        if (places.some((item) => item.slug !== slug && item.zone.trim().toLowerCase() === clean.toLowerCase())) {
          return "A zone with this name already exists.";
        }
        return writePlaces(places.map((item) => (item.slug === slug ? { ...item, zone: clean } : item)), plans);
      },
      savePlace: async (next) => {
        const missing = missingPlaceFields(next);
        if (missing.length > 0) return `Required: ${missing.join(", ")}.`;
        const clean: PlaceZone = {
          ...next,
          building: next.building.trim(),
          floor: next.floor.trim(),
          room: next.room.trim(),
          zone: next.zone.trim(),
        };
        const exists = places.some((item) => item.slug === clean.slug);
        if (places.some((item) => item.slug !== clean.slug && item.zone.trim().toLowerCase() === clean.zone.toLowerCase())) {
          return "A zone with this name already exists.";
        }
        // Linked zones share one direction: it sets where the next room sits.
        const group = zones.find((zone) => zone.slug === clean.slug)?.groupSlug;
        const linked = group && group !== "all-zones"
          ? new Set(zones.filter((zone) => zone.groupSlug === group).map((zone) => zone.slug))
          : new Set<string>();
        linked.add(clean.slug);
        const nextPlaces = exists
          ? places.map((item) =>
              item.slug === clean.slug
                ? clean
                : linked.has(item.slug)
                  ? { ...item, direction: clean.direction }
                  : item,
            )
          : [...places.map((item) => (linked.has(item.slug) ? { ...item, direction: clean.direction } : item)), clean];
        return writePlaces(nextPlaces, plans);
      },
      deletePlace: async (slug, typedName, confirm) => {
        const target = places.find((item) => item.slug === slug);
        if (!target) return "Zone not found.";
        if (confirm !== "delete") return "Type delete to confirm.";
        if (typedName.trim() !== target.zone) return "Zone name does not match. The zone was not deleted.";
        return writePlaces(places.filter((item) => item.slug !== slug), plans);
      },
      savePlan: async (plan) => {
        if (!plan.building.trim() || !plan.floor.trim() || !plan.map) return "A floor plan needs a building, a floor and an image.";
        const clean = { building: plan.building.trim(), floor: plan.floor.trim(), map: plan.map };
        const nextPlans = [...plans.filter((item) => !(item.building === clean.building && item.floor === clean.floor)), clean];
        return writePlaces(places, nextPlans);
      },
      uploadMap: async (key, file) => {
        if (placesLive === true) {
          try {
            const { name } = await uploadPlaceMap(key, file);
            return { name };
          } catch (error) {
            return { error: messageOf(error) };
          }
        }
        return { name: URL.createObjectURL(file) };
      },
      movePlaces: (slugs, x, y) => {
        const nextPlaces = places.map((item) => (slugs.includes(item.slug) ? { ...item, x, y } : item));
        setPlaces(nextPlaces);
        queueSavePlaces(nextPlaces, plans);
      },
      renameGroup: (slug, name) => {
        const clean = name.trim();
        if (!clean) return;
        const next = groups.map((group) => (group.slug === slug ? { ...group, name: clean } : group));
        setGroups(next);
        queueSaveGroups(next, zones);
      },
      setZoneGroup: (zoneSlug, groupSlug) => {
        const nextZones = zones.map((zone) =>
          zone.slug === zoneSlug ? { ...zone, groupSlug: groupSlug || undefined } : zone,
        );
        setZones(nextZones);
        queueSaveGroups(groups, nextZones);
      },
      createGroup: (name, zoneSlugs) => {
        const clean = name.trim() || "Linked zones";
        let slug = slugify(clean);
        if (groups.some((group) => group.slug === slug) || zones.some((zone) => zone.slug === slug)) {
          slug = `${slug}-${nextId++}`;
        }
        const nextGroups: ZoneGroup[] = [
          ...groups,
          { slug, name: clean, master: 0, muted: false, active: "all", sources: [], playing: {}, sends: {} },
        ];
        const nextZones = zones.map((zone) => (zoneSlugs.includes(zone.slug) ? { ...zone, groupSlug: slug } : zone));
        setGroups(nextGroups);
        setZones(nextZones);
        queueSaveGroups(nextGroups, nextZones);
        return slug;
      },
      unlinkGroup: (groupSlug) => {
        const nextZones = zones.map((zone) =>
          zone.groupSlug === groupSlug ? { ...zone, groupSlug: undefined } : zone,
        );
        const nextGroups = groups.filter((group) => group.slug !== groupSlug);
        setZones(nextZones);
        setGroups(nextGroups);
        queueSaveGroups(nextGroups, nextZones);
      },
      setSource: (slug, kind, change) => {
        const nextZones = zones.map((zone) =>
          zone.slug !== slug
            ? zone
            : {
                ...zone,
                sources: zone.sources.map((source) => (source.kind === kind ? { ...source, ...change } : source)),
              },
        );
        setZones(nextZones);
        queueSaveLevels(nextZones);
      },
      setSpeaker: (zoneSlug, speakerId, change) => {
        const nextZones = zones.map((zone) =>
          zone.slug !== zoneSlug
            ? zone
            : {
                ...zone,
                speakers: zone.speakers.map((speaker) =>
                  speaker.id === speakerId ? { ...speaker, ...change } : speaker,
                ),
              },
        );
        setZones(nextZones);
        queueSaveLevels(nextZones);
      },
      patchChannel: async (request) => {
        const reason = canPatch(patch, request, zones.length);
        if (reason) {
          return reason;
        }
        if (danteLive) {
          try {
            const rows = await mapDanteSpeaker({
              deviceId: request.deviceId,
              channel: request.channel,
              zoneName: request.zoneSlug,
              label: request.label,
              layout: request.layout,
            });
            applyDante(devices, rows.map((row) => rowFromApi(row, zones)));
          } catch (error) {
            return messageOf(error);
          }
          return null;
        }
        applyDante(devices, [...patch, { id: `p-${nextId++}`, ...request }]);
        return null;
      },
      movePatch: async (rowId, zoneSlug) => {
        const row = patch.find((item) => item.id === rowId);
        if (!row || row.zoneSlug === zoneSlug) return null;
        if (!zones.some((zone) => zone.slug === zoneSlug)) return "Zone not found.";
        if (danteLive) {
          try {
            const rows = await mapDanteSpeaker({
              id: row.id,
              deviceId: row.deviceId,
              channel: row.channel,
              zoneName: zoneSlug,
              label: row.label,
              layout: row.layout,
            });
            applyDante(devices, rows.map((item) => rowFromApi(item, zones)));
          } catch (error) {
            return messageOf(error);
          }
          return null;
        }
        applyDante(devices, patch.map((item) => (item.id === rowId ? { ...item, zoneSlug } : item)));
        return null;
      },
      removePatch: async (rowId) => {
        if (danteLive) {
          try {
            await unmapDanteSpeaker(rowId);
          } catch (error) {
            return messageOf(error);
          }
        }
        applyDante(devices, patch.filter((item) => item.id !== rowId));
        return null;
      },
      addDevice: async (name, ip, rxChannels) => {
        const clean = name.trim();
        if (!clean) return "Device name is required.";
        if (danteLive) {
          try {
            const rows = await addDanteDevice({ name: clean, ip: ip.trim(), rxChannels: rxChannels || 2 });
            applyDante(rows.map(deviceFromApi), patch);
          } catch (error) {
            return messageOf(error);
          }
          return "";
        }
        if (devices.some((device) => device.name.toLowerCase() === clean.toLowerCase())) {
          return `A Dante speaker named ${clean} already exists.`;
        }
        const channels = Math.max(1, Math.min(256, rxChannels || 2));
        applyDante(
          [...devices, { id: `dante-${nextId++}`, name: clean, ip: ip.trim(), rate: 48000, reachable: true, rxChannels: channels }],
          patch,
        );
        return "";
      },
      removeDevice: async (deviceId) => {
        if (danteLive) {
          try {
            await removeDanteDevice(deviceId);
          } catch (error) {
            return messageOf(error);
          }
        }
        applyDante(
          devices.filter((device) => device.id !== deviceId),
          patch.filter((row) => row.deviceId !== deviceId),
        );
        return null;
      },
      linked: (slug) => linkedZones(zones, slug),
      zonesIn: members,
    };
  }, [demo, ready, zones, groups, devices, patch, danteLive, danteError, groupsLive, groupsError, levelsLive, levelsError, places, plans, placesLive, placesError]);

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
