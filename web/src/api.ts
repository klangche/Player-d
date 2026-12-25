export interface Health {
  status: string;
  version: string;
}

export interface ZoneSettings {
  name: string;
  danteName: string;
  channels: number;
  speakers: string[];
  port: number;
}

export interface NetworkInterfaceInfo {
  name: string;
  address: string;
  status: string;
}

export interface NetworkSettings {
  danteNic: string;
  interfaces: NetworkInterfaceInfo[];
}

/** One Dante device = one speaker. Matches the zone app `DanteDevice`. */
export interface DanteDevice {
  id: string;
  name: string;
  ip: string;
  rate: number;
  reachable: boolean;
  rxChannels: number;
}

/** One speaker channel mapped to a zone. Matches the zone app `DanteMap`. */
export interface DanteMap {
  id: string;
  deviceId: string;
  channel: number;
  zoneName: string;
  label: string;
  layout: string;
  /** Zero-based transmit channel on the Player-d device. */
  output?: number | null;
}

export interface SpotifyTrack {
  name: string;
  /** One artist per line. */
  artists: string;
  album: string;
  cover: string;
}

/** One zone's Spotify receiver, from /api/spotify. */
export interface SpotifyZone {
  slug: string;
  /** The primary zone also has the AirPlay receiver, when it is on. */
  primary?: boolean;
  running: boolean;
  status: string;
  nowPlaying: SpotifyTrack | null;
}

export async function fetchAirPlay(fetcher: typeof fetch = fetch): Promise<boolean> {
  const response = await fetcher("/api/airplay");
  if (!response.ok) throw await failure("Load AirPlay state", response);
  return ((await response.json()) as { running?: boolean }).running === true;
}

export async function fetchSpotify(fetcher: typeof fetch = fetch): Promise<SpotifyZone[]> {
  const response = await fetcher("/api/spotify");
  if (!response.ok) throw await failure("Load Spotify state", response);
  const body = (await response.json()) as { zones?: SpotifyZone[] };
  return body.zones ?? [];
}

export type Role = "user" | "userplus" | "admin" | "superadmin";

const RANK: Role[] = ["user", "userplus", "admin", "superadmin"];

/** True when the role can do what `needed` can. */
export function atLeast(role: Role, needed: Role): boolean {
  return RANK.indexOf(role) >= RANK.indexOf(needed);
}

export const ROLE_LABEL: Record<Role, string> = {
  superadmin: "Super admin",
  admin: "Admin",
  userplus: "User+",
  user: "User",
};

export interface AuthStatus {
  required: boolean;
  /** No account yet: show the setup. */
  setupNeeded: boolean;
  setupCodeRequired: boolean;
  signedIn: boolean;
  /** The password was given by somebody else and must be replaced. */
  mustChange: boolean;
  /** No recovery questions and key yet. */
  needsRecovery: boolean;
  username: string;
  role: Role;
}

export interface QuestionAnswer {
  question: string;
  answer: string;
}

/** Asks the zone app who we are. Throws when the app is not reachable. */
export async function fetchAuthStatus(fetcher: typeof fetch = fetch): Promise<AuthStatus> {
  const response = await fetcher("/api/auth/status");
  if (!response.ok) throw await failure("Check login", response);
  const body = (await response.json()) as Partial<AuthStatus>;
  if (body.required !== true) throw new Error("The zone app did not answer the login check.");
  return {
    required: true,
    setupNeeded: body.setupNeeded === true,
    setupCodeRequired: body.setupCodeRequired === true,
    signedIn: body.signedIn === true,
    mustChange: body.mustChange === true,
    needsRecovery: body.needsRecovery === true,
    username: body.username ?? "",
    role: body.role ?? "user",
  };
}

/** A JSON call. Throws the zone app's own error text. */
async function send<T>(
  name: string,
  method: string,
  path: string,
  body: unknown,
  fetcher: typeof fetch,
): Promise<T> {
  const response = await fetcher(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await failure(name, response);
  return (await response.json()) as T;
}

interface KeyResult {
  username: string;
  recoveryKey: string;
}

/** Creates the first super admin and signs in. */
export function setUpFirstUser(
  request: { code: string; username: string; password: string; questions: QuestionAnswer[] },
  fetcher: typeof fetch = fetch,
): Promise<KeyResult> {
  return send("Setup", "POST", "/api/auth/setup", request, fetcher);
}

/** Signs in. The zone app sets an HttpOnly cookie. */
export async function signIn(username: string, password: string, fetcher: typeof fetch = fetch): Promise<void> {
  await send("Sign in", "POST", "/api/auth/login", { username, password }, fetcher);
}

/** The first sign-in of an account somebody else made. */
export function completeAccount(
  request: { newPassword: string; questions: QuestionAnswer[] },
  fetcher: typeof fetch = fetch,
): Promise<KeyResult> {
  return send("Account setup", "POST", "/api/auth/complete", request, fetcher);
}

/** Sets an own new password. Other sessions of this user are signed out. */
export async function changePassword(
  currentPassword: string,
  newPassword: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  await send("Change password", "POST", "/api/auth/change", { currentPassword, newPassword }, fetcher);
}

export function newRecovery(
  password: string,
  questions: QuestionAnswer[],
  fetcher: typeof fetch = fetch,
): Promise<KeyResult> {
  return send("New recovery key", "POST", "/api/auth/recovery", { password, questions }, fetcher);
}

export async function fetchRecoveryQuestions(username: string, fetcher: typeof fetch = fetch): Promise<string[]> {
  const body = await send<{ questions: string[] }>(
    "Recovery", "POST", "/api/auth/forgot/questions", { username }, fetcher);
  return body.questions;
}

export function resetWithAnswers(
  username: string,
  answers: string[],
  newPassword: string,
  fetcher: typeof fetch = fetch,
): Promise<KeyResult> {
  return send("Recovery", "POST", "/api/auth/forgot/answers", { username, answers, newPassword }, fetcher);
}

export function resetWithKey(
  recoveryKey: string,
  newPassword: string,
  fetcher: typeof fetch = fetch,
): Promise<KeyResult> {
  return send("Recovery", "POST", "/api/auth/forgot/key", { recoveryKey, newPassword }, fetcher);
}

export interface UserView {
  name: string;
  role: Role;
  effectiveRole: Role;
  groups: string[];
  /** Has not signed in and set up the account yet. */
  pending: boolean;
}

export interface UserGroup {
  name: string;
  role: Role;
}

export function fetchUsers(fetcher: typeof fetch = fetch): Promise<UserView[]> {
  return send("Load users", "GET", "/api/users", undefined, fetcher);
}

export async function addUser(
  user: { username: string; password: string; role: Role },
  fetcher: typeof fetch = fetch,
): Promise<void> {
  await send("Add user", "POST", "/api/users", user, fetcher);
}

export async function editUser(
  name: string,
  change: { role?: Role; groups?: string[]; password?: string },
  fetcher: typeof fetch = fetch,
): Promise<void> {
  await send("Change user", "PUT", `/api/users/${encodeURIComponent(name)}`, change, fetcher);
}

export async function removeUser(name: string, fetcher: typeof fetch = fetch): Promise<void> {
  await send("Delete user", "DELETE", `/api/users/${encodeURIComponent(name)}`, undefined, fetcher);
}

export function fetchUserGroups(fetcher: typeof fetch = fetch): Promise<UserGroup[]> {
  return send("Load user groups", "GET", "/api/usergroups", undefined, fetcher);
}

export async function saveUserGroup(name: string, role: Role, fetcher: typeof fetch = fetch): Promise<void> {
  await send("Save user group", "PUT", `/api/usergroups/${encodeURIComponent(name)}`, { role }, fetcher);
}

export async function removeUserGroup(name: string, fetcher: typeof fetch = fetch): Promise<void> {
  await send("Delete user group", "DELETE", `/api/usergroups/${encodeURIComponent(name)}`, undefined, fetcher);
}

/** Signs this device out. */
export async function signOut(fetcher: typeof fetch = fetch): Promise<void> {
  const response = await fetcher("/api/auth/logout", { method: "POST" });
  if (!response.ok) throw await failure("Sign out", response);
}

/** Signs every device out. */
export async function signOutAll(fetcher: typeof fetch = fetch): Promise<void> {
  const response = await fetcher("/api/auth/logout-all", { method: "POST" });
  if (!response.ok) throw await failure("Sign out", response);
}

/** `active`: PANIC is on. `button`: this page shows the PANIC button. */
export interface PanicState {
  active: boolean;
  button: boolean;
}

/** `page` is login, zones, mixer, places, speakers, settings, z/<slug> or g/<slug>. */
export async function fetchPanic(page: string, fetcher: typeof fetch = fetch): Promise<PanicState> {
  const response = await fetcher(`/api/panic?page=${encodeURIComponent(page)}`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw await failure("Check PANIC", response);
  const body = (await response.json()) as Partial<PanicState>;
  return { active: body.active === true, button: body.button !== false };
}

/** The pages an admin took the PANIC button away from. */
export async function fetchPanicHidden(fetcher: typeof fetch = fetch): Promise<string[]> {
  const response = await fetcher("/api/panic/pages");
  if (!response.ok) throw await failure("Load PANIC pages", response);
  return ((await response.json()) as { hidden: string[] }).hidden;
}

export async function savePanicPage(page: string, button: boolean, fetcher: typeof fetch = fetch): Promise<string[]> {
  const response = await fetcher("/api/panic/pages", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ page, button }),
  });
  if (!response.ok) throw await failure("Save PANIC pages", response);
  return ((await response.json()) as { hidden: string[] }).hidden;
}

/** true stops all sound; false turns it back on. Neither needs a sign-in. */
export async function setPanic(active: boolean, fetcher: typeof fetch = fetch): Promise<boolean> {
  const response = await fetcher("/api/panic", {
    method: active ? "POST" : "DELETE",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw await failure(active ? "PANIC" : "Resume sound", response);
  return ((await response.json()) as { active?: boolean }).active === true;
}

export async function fetchHealth(fetcher: typeof fetch = fetch): Promise<Health> {
  const response = await fetcher("/api/health");
  if (!response.ok) {
    throw new Error(`Health check failed: ${response.status}`);
  }
  return (await response.json()) as Health;
}

export async function fetchZone(fetcher: typeof fetch = fetch): Promise<ZoneSettings> {
  const response = await fetcher("/api/zone");
  if (!response.ok) {
    throw new Error(`Zone check failed: ${response.status}`);
  }
  return (await response.json()) as ZoneSettings;
}

export async function saveZone(settings: ZoneSettings, fetcher: typeof fetch = fetch): Promise<ZoneSettings> {
  const response = await fetcher("/api/zone", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Save zone failed: ${response.status} – ${text}`);
  }
  return (await response.json()) as ZoneSettings;
}

export async function fetchNetwork(fetcher: typeof fetch = fetch): Promise<NetworkSettings> {
  const response = await fetcher("/api/network");
  if (!response.ok) throw await failure("Check Dante NIC", response);
  return (await response.json()) as NetworkSettings;
}

export async function saveNetwork(danteNic: string, fetcher: typeof fetch = fetch): Promise<NetworkSettings> {
  const response = await fetcher("/api/network", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ danteNic }),
  });
  if (!response.ok) throw await failure("Save Dante NIC", response);
  return (await response.json()) as NetworkSettings;
}

export async function deleteZone(name: string, confirm: string, fetcher: typeof fetch = fetch): Promise<{deleted: boolean}> {
  const response = await fetcher("/api/zone", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "delete", name, confirm }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Delete zone failed: ${response.status} – ${text}`);
  }
  return (await response.json()) as {deleted: boolean};
}

/** The zone app error body is `{ "error": "..." }`; fall back to the status. */
async function failure(name: string, response: Response): Promise<Error> {
  let message = `${response.status}`;
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) message = body.error;
  } catch {
    // Not JSON: keep the status code.
  }
  return new Error(`${name} failed: ${message}`);
}

export async function fetchDanteDevices(fetcher: typeof fetch = fetch): Promise<DanteDevice[]> {
  const response = await fetcher("/api/dante/devices");
  if (!response.ok) throw await failure("Load Dante speakers", response);
  return (await response.json()) as DanteDevice[];
}

/** Adds a Dante speaker. Returns the full device list from the zone app. */
export async function addDanteDevice(
  device: { name: string; ip: string; rxChannels: number },
  fetcher: typeof fetch = fetch,
): Promise<DanteDevice[]> {
  const response = await fetcher("/api/dante/devices", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(device),
  });
  if (!response.ok) throw await failure("Add Dante speaker", response);
  return (await response.json()) as DanteDevice[];
}

export async function removeDanteDevice(id: string, fetcher: typeof fetch = fetch): Promise<void> {
  const response = await fetcher(`/api/dante/devices/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) throw await failure("Remove Dante speaker", response);
}

export async function fetchDantePatch(fetcher: typeof fetch = fetch): Promise<DanteMap[]> {
  const response = await fetcher("/api/dante/patch");
  if (!response.ok) throw await failure("Load speaker map", response);
  return (await response.json()) as DanteMap[];
}

/** Maps a speaker channel to a zone, or moves a mapped speaker. Returns the full map. */
export async function mapDanteSpeaker(
  map: { id?: string; deviceId: string; channel: number; zoneName: string; label: string; layout: string },
  fetcher: typeof fetch = fetch,
): Promise<DanteMap[]> {
  const response = await fetcher("/api/dante/patch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(map),
  });
  if (!response.ok) throw await failure("Map speaker", response);
  return (await response.json()) as DanteMap[];
}

export async function unmapDanteSpeaker(id: string, fetcher: typeof fetch = fetch): Promise<void> {
  const response = await fetcher(`/api/dante/patch/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) throw await failure("Unmap speaker", response);
}

/** One named combined zone. Matches the zone app `ZoneGroup`. */
export interface LinkedZone {
  slug: string;
  name: string;
  master: number;
  muted: boolean;
  active: string;
  sends: Record<string, number>;
}

/** A zone in a linked zone. Matches the zone app `ZoneLink`. */
export interface ZoneLink {
  zoneSlug: string;
  groupSlug: string;
}

/** Matches the zone app `ZoneGroupState`. */
export interface ZoneGroups {
  groups: LinkedZone[];
  links: ZoneLink[];
}

export async function fetchZoneGroups(fetcher: typeof fetch = fetch): Promise<ZoneGroups> {
  const response = await fetcher("/api/groups");
  if (!response.ok) throw await failure("Load linked zones", response);
  return (await response.json()) as ZoneGroups;
}

/** One source or speaker level. Matches the zone app `MixerLevel`. */
export interface MixerLevel {
  level: number;
  muted: boolean;
}

/** Levels and active source for one zone. Matches the zone app `ZoneLevels`. */
export interface ZoneLevels {
  master: number;
  muted: boolean;
  active: string;
  sources: Record<string, MixerLevel>;
  speakers: Record<string, MixerLevel>;
}

/** Matches the zone app `LevelsState`. */
export interface LevelsState {
  zones: Record<string, ZoneLevels>;
}

export async function fetchLevels(fetcher: typeof fetch = fetch): Promise<LevelsState> {
  const response = await fetcher("/api/levels", { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw await failure("Load levels", response);
  return (await response.json()) as LevelsState;
}

/** Replaces the zone levels. Returns the state from the zone app. */
export async function saveLevels(state: LevelsState, fetcher: typeof fetch = fetch): Promise<LevelsState> {
  const response = await fetcher("/api/levels", {
    method: "PUT",
    signal: AbortSignal.timeout(5000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
  if (!response.ok) throw await failure("Save levels", response);
  return (await response.json()) as LevelsState;
}

/** Replaces the whole linked-zone state. Returns the state from the zone app. */
export async function saveZoneGroups(state: ZoneGroups, fetcher: typeof fetch = fetch): Promise<ZoneGroups> {
  const response = await fetcher("/api/groups", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
  if (!response.ok) throw await failure("Save linked zones", response);
  return (await response.json()) as ZoneGroups;
}

/** Where the next linked zone sits: north, south, east or west. */
export type LinkDirection = "north" | "south" | "east" | "west";

/** One zone with its place in the building. Matches the zone app `PlaceZone`. */
export interface PlaceZone {
  slug: string;
  building: string;
  floor: string;
  room: string;
  zone: string;
  /** Room map file name in the maps folder. Empty = no map. */
  map: string;
  direction: LinkDirection;
  /** Position on the floor plan in percent (0..100). Null = auto place. */
  x: number | null;
  y: number | null;
}

/** One floor plan image. Matches the zone app `FloorPlan`. */
export interface FloorPlan {
  building: string;
  floor: string;
  map: string;
}

/** Matches the zone app `PlaceState`. */
export interface PlaceState {
  zones: PlaceZone[];
  plans: FloorPlan[];
}

export async function fetchPlaces(fetcher: typeof fetch = fetch): Promise<PlaceState> {
  const response = await fetcher("/api/places");
  if (!response.ok) throw await failure("Load places", response);
  const body = (await response.json()) as Partial<PlaceState>;
  return { zones: body.zones ?? [], plans: body.plans ?? [] };
}

/** Replaces the whole place state. Returns the state from the zone app. */
export async function savePlaces(state: PlaceState, fetcher: typeof fetch = fetch): Promise<PlaceState> {
  const response = await fetcher("/api/places", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
  if (!response.ok) throw await failure("Save places", response);
  return (await response.json()) as PlaceState;
}

/** Uploads one room map or floor plan. Returns the saved file name. */
export async function uploadPlaceMap(
  key: string,
  file: File,
  fetcher: typeof fetch = fetch,
): Promise<{ name: string }> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetcher(`/api/places/maps?key=${encodeURIComponent(key)}`, {
    method: "POST",
    body: form,
  });
  if (!response.ok) throw await failure("Upload map", response);
  return (await response.json()) as { name: string };
}

/** One crosspoint in the Dante matrix: input (RX) feeds output (TX), 1..256. */
export interface MixerRoute {
  input: number;
  output: number;
  level: number;
  muted: boolean;
}

/** Mixer state from /api/mixer. Matches the zone app `MixerState`. */
export interface MixerState {
  master: number;
  muted: boolean;
  sources: Record<string, MixerLevel>;
  speakers: Record<string, MixerLevel>;
  matrix: MixerRoute[];
}

/** One speaker output slot on the zone's Dante device. */
export interface SpeakerOut {
  id: string;
  label: string;
  channels: number;
  startChannel: number;
}

/** One zone's speaker slots on the shared Dante device. Matches `ZoneAudio`. */
export interface ZoneAudio {
  slug: string;
  name: string;
  primary: boolean;
  speakers: SpeakerOut[];
}

/** Channel layout from /api/mixer. Matches the zone app `SiteLayout`. */
export interface MixerLayout {
  speakers: SpeakerOut[];
  zones?: ZoneAudio[];
  txChannels: number;
  rxChannels: number;
  deviceName: string;
  sampleRate: number;
}

/** Levels, layout and audio status from /api/mixer. */
export interface MixerResponse {
  state: MixerState;
  layout: MixerLayout;
  audio: { running: boolean; error: string | null };
}

export async function fetchMixer(fetcher: typeof fetch = fetch): Promise<MixerResponse> {
  const response = await fetcher("/api/mixer");
  if (!response.ok) throw await failure("Load mixer", response);
  const body = (await response.json()) as Partial<MixerResponse>;
  if (!body.state || !body.layout) throw new Error("The zone app did not answer the mixer check.");
  const state = body.state;
  const layout = body.layout;
  return {
    state: {
      master: state.master ?? -12,
      muted: state.muted === true,
      sources: state.sources ?? {},
      speakers: state.speakers ?? {},
      matrix: Array.isArray(state.matrix) ? state.matrix : [],
    },
    layout: {
      speakers: Array.isArray(layout.speakers) ? layout.speakers : [],
      zones: Array.isArray(layout.zones) ? layout.zones : undefined,
      txChannels: layout.txChannels ?? 2,
      rxChannels: layout.rxChannels ?? 2,
      deviceName: layout.deviceName ?? "",
      sampleRate: layout.sampleRate ?? 48000,
    },
    audio: { running: body.audio?.running === true, error: body.audio?.error ?? null },
  };
}

/** Replaces the whole mixer state. Returns the state from the zone app. */
export async function saveMixer(state: MixerState, fetcher: typeof fetch = fetch): Promise<MixerState> {
  const response = await fetcher("/api/mixer", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state),
  });
  if (!response.ok) throw await failure("Save mixer", response);
  return (await response.json()) as MixerState;
}

/** What one zone link offers without a sign-in. Matches `ZoneShare`. */
export interface ZoneShare {
  open: boolean;
  volume: boolean;
  sources: boolean;
  speakers: boolean;
}

export async function fetchShares(fetcher: typeof fetch = fetch): Promise<Record<string, ZoneShare>> {
  const response = await fetcher("/api/share");
  if (!response.ok) throw await failure("Load zone link", response);
  return (await response.json()) as Record<string, ZoneShare>;
}

/** `link` is z/<slug> or g/<slug>, like the web address. */
function linkPath(link: string): string {
  return link.split("/").map(encodeURIComponent).join("/");
}

export async function saveShare(link: string, share: ZoneShare, fetcher: typeof fetch = fetch): Promise<ZoneShare> {
  const response = await fetcher(`/api/share/${linkPath(link)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(share),
  });
  if (!response.ok) throw await failure("Save zone link", response);
  return (await response.json()) as ZoneShare;
}

export interface GuestLevel extends MixerLevel {
  id: string;
  /** Speakers only. */
  label?: string;
}

/** A zone as seen without a sign-in. A closed part is null. */
export interface GuestZone {
  slug: string;
  name: string;
  linked: boolean;
  track: SpotifyTrack | null;
  volume: { master: number; muted: boolean } | null;
  sources: GuestLevel[] | null;
  speakers: GuestLevel[] | null;
}

export interface GuestChange {
  master?: number;
  muted?: boolean;
  source?: GuestLevel;
  speaker?: GuestLevel;
}

/** null = the link is closed: sign in. */
export async function fetchGuestZone(link: string, fetcher: typeof fetch = fetch): Promise<GuestZone | null> {
  const response = await fetcher(`/api/public/${linkPath(link)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw await failure("Load zone", response);
  return (await response.json()) as GuestZone;
}

export async function changeGuestZone(
  link: string,
  change: GuestChange,
  fetcher: typeof fetch = fetch,
): Promise<GuestZone> {
  const response = await fetcher(`/api/public/${linkPath(link)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(change),
  });
  if (!response.ok) throw await failure("Change zone", response);
  return (await response.json()) as GuestZone;
}
