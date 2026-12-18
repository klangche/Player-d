import { useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { FloorPlan, LinkDirection, PlaceZone } from "../api";
import {
  DIRECTIONS,
  DIRECTION_LABEL,
  directionFlex,
  floorMapKey,
  floorPlanFor,
  layoutUnits,
  mapUrl,
  missingPlaceFields,
  placeComplete,
  roomMapKey,
  uniqueValues,
  type LayoutUnit,
} from "../places";
import { slugify } from "../mock";
import { useStore } from "../store";
import { Link } from "../ui";

const ACCEPT = "image/png,image/jpeg,image/webp";

interface ZoneForm {
  building: string;
  floor: string;
  room: string;
  zone: string;
  direction: LinkDirection;
}

function RoomTile({ place, onEdit }: { place: PlaceZone; onEdit: (place: PlaceZone) => void }) {
  const map = mapUrl(place.map);
  const missing = missingPlaceFields(place);
  return (
    <article className={`room-tile ${missing.length === 0 ? "" : "is-unset"}`.trim()}>
      <div className="room-map">
        {map ? (
          <img src={map} alt={`Map of ${place.room || place.zone || place.slug}`} draggable={false} />
        ) : (
          <span>{place.room || "Room"}</span>
        )}
      </div>
      <div className="room-text">
        <Link to={`/z/${place.slug}`} className="room-zone">
          {place.zone || place.room || place.slug}
        </Link>
        <small>{missing.length === 0 ? place.room : `Missing: ${missing.join(", ")}`}</small>
      </div>
      <button type="button" className="button room-edit" onClick={() => onEdit(place)}>
        Edit
      </button>
    </article>
  );
}

function unitPosition(
  unit: LayoutUnit,
  index: number,
  preview: { key: string; x: number; y: number } | null,
): { x: number; y: number } {
  if (preview?.key === unit.key) return { x: preview.x, y: preview.y };
  const first = unit.places[0];
  if (typeof first.x === "number" && typeof first.y === "number") return { x: first.x, y: first.y };
  return { x: 6 + (index % 3) * 30, y: 8 + Math.floor(index / 3) * 30 };
}

export function Places() {
  const store = useStore();
  const buildings = useMemo(() => uniqueValues(store.places.map((place) => place.building.trim())), [store.places]);
  const [buildingPick, setBuildingPick] = useState("");
  const building = buildings.includes(buildingPick) ? buildingPick : (buildings[0] ?? "");
  const floors = useMemo(
    () => uniqueValues(store.places.filter((place) => place.building === building).map((place) => place.floor.trim())),
    [store.places, building],
  );
  const [floorPick, setFloorPick] = useState("");
  const floor = floors.includes(floorPick) ? floorPick : (floors[0] ?? "");

  const unset = store.places.filter((place) => !placeComplete(place));
  const floorPlaces = store.places.filter((place) => place.building === building && place.floor === floor);
  const units = layoutUnits(floorPlaces, (slug) => store.zone(slug)?.groupSlug);
  const plan = floorPlanFor(store.plans, building, floor);

  const [editing, setEditing] = useState<PlaceZone | "new" | null>(null);
  const [form, setForm] = useState<ZoneForm>({ building: "", floor: "", room: "", zone: "", direction: "east" });
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [roomFile, setRoomFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteName, setDeleteName] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [floorMsg, setFloorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ key: string; x: number; y: number } | null>(null);
  const floorRef = useRef<HTMLDivElement>(null);

  function openNew() {
    setEditing("new");
    setForm({ building, floor, room: "", zone: "", direction: "east" });
    setRoomFile(null);
    setFormMsg(null);
    setDeleting(false);
    setDeleteName("");
    setDeleteConfirm("");
  }

  function openEdit(place: PlaceZone) {
    setEditing(place);
    setForm({ building: place.building, floor: place.floor, room: place.room, zone: place.zone, direction: place.direction });
    setRoomFile(null);
    setFormMsg(null);
    setDeleting(false);
    setDeleteName("");
    setDeleteConfirm("");
  }

  function closeForm() {
    setEditing(null);
    setFormMsg(null);
    setRoomFile(null);
  }

  async function save() {
    if (!editing) return;
    const isNew = editing === "new";
    const base: PlaceZone = {
      slug: isNew ? slugify(form.zone) : editing.slug,
      building: form.building,
      floor: form.floor,
      room: form.room,
      zone: form.zone,
      map: isNew ? "" : editing.map,
      direction: form.direction,
      x: isNew ? null : editing.x,
      y: isNew ? null : editing.y,
    };
    const missing = missingPlaceFields(base);
    if (missing.length > 0) {
      setFormMsg(`Required: ${missing.join(", ")}.`);
      return;
    }
    if (isNew && store.places.some((place) => place.slug === base.slug)) {
      setFormMsg("A zone with this name already exists.");
      return;
    }
    setBusy(true);
    setFormMsg(null);
    let map = base.map;
    if (roomFile) {
      const uploaded = await store.uploadMap(roomMapKey(base.slug), roomFile);
      if (uploaded.error || !uploaded.name) {
        setBusy(false);
        setFormMsg(uploaded.error ?? "Map upload failed.");
        return;
      }
      map = uploaded.name;
    }
    const error = await store.savePlace({ ...base, map });
    setBusy(false);
    if (error) {
      setFormMsg(error);
      return;
    }
    setBuildingPick(base.building.trim());
    setFloorPick(base.floor.trim());
    closeForm();
  }

  async function remove() {
    if (!editing || editing === "new") return;
    setBusy(true);
    setFormMsg(null);
    const error = await store.deletePlace(editing.slug, deleteName, deleteConfirm);
    setBusy(false);
    if (error) {
      setFormMsg(error);
      return;
    }
    closeForm();
  }

  async function uploadFloorPlan(file: File) {
    if (!building || !floor) return;
    setFloorMsg(null);
    const uploaded = await store.uploadMap(floorMapKey(building, floor), file);
    if (uploaded.error || !uploaded.name) {
      setFloorMsg(uploaded.error ?? "Upload failed.");
      return;
    }
    const error = await store.savePlan({ building, floor, map: uploaded.name });
    setFloorMsg(error ?? "Floor plan saved.");
  }

  function beginDrag(event: ReactPointerEvent<HTMLDivElement>, unit: LayoutUnit, x: number, y: number) {
    const rect = floorRef.current?.getBoundingClientRect();
    if (!rect || event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    let next = { x, y };
    const move = (moveEvent: PointerEvent) => {
      next = {
        x: Math.round(Math.min(92, Math.max(0, x + ((moveEvent.clientX - startX) / rect.width) * 100))),
        y: Math.round(Math.min(90, Math.max(0, y + ((moveEvent.clientY - startY) / rect.height) * 100))),
      };
      setPreview({ key: unit.key, x: next.x, y: next.y });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setPreview(null);
      if (next.x !== x || next.y !== y) {
        store.movePlaces(
          unit.places.map((place) => place.slug),
          next.x,
          next.y,
        );
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function unitStyle(unit: LayoutUnit, pos?: { x: number; y: number }): CSSProperties {
    const style: CSSProperties = { flexDirection: directionFlex(unit.direction) };
    if (pos) {
      style.left = `${pos.x}%`;
      style.top = `${pos.y}%`;
    }
    return style;
  }

  const editingPlace = editing && editing !== "new" ? editing : null;

  return (
    <section className="screen places-screen">
      <header className="screen-head">
        <h1>Places</h1>
        <button type="button" className="button primary" onClick={openNew}>
          Add zone
        </button>
      </header>

      <p className="hint places-hint">
        Building, floor, room and zone name are required for every new or edited zone. Linked zones sit next to each other
        with no gap in the chosen direction. Upload a floor plan and drag the rooms to their place, or upload a room map per
        room.
      </p>
      {store.placesLive === true && store.placesError ? <p className="error">Places are not saved: {store.placesError}</p> : null}
      {store.placesLive === false ? <p className="hint">Zone app not reachable: changes stay in this browser only.</p> : null}

      {buildings.length > 0 ? (
        <>
          <div className="chips" role="group" aria-label="Building">
            {buildings.map((item) => (
              <button
                key={item}
                type="button"
                className={`chip ${item === building ? "active" : ""}`.trim()}
                onClick={() => {
                  setBuildingPick(item);
                  setFloorPick("");
                  setFloorMsg(null);
                }}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="chips places-floors" role="group" aria-label="Floor">
            {floors.map((item) => (
              <button
                key={item}
                type="button"
                className={`chip ${item === floor ? "active" : ""}`.trim()}
                onClick={() => {
                  setFloorPick(item);
                  setFloorMsg(null);
                }}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="places-floor-head">
            <h2 className="section-title">
              {building} · {floor}
            </h2>
            {building && floor ? (
              <label className="button">
                {plan ? "Replace floor plan" : "Upload floor plan"}
                <input
                  className="file-input"
                  type="file"
                  accept={ACCEPT}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadFloorPlan(file);
                    event.target.value = "";
                  }}
                />
              </label>
            ) : null}
          </div>
          {floorMsg ? <p className="hint">{floorMsg}</p> : null}

          {plan ? (
            <div className="floor-plan" ref={floorRef} style={{ backgroundImage: `url(${mapUrl(plan.map)})` }}>
              {units.map((unit, index) => {
                const pos = unitPosition(unit, index, preview);
                return (
                  <div
                    key={unit.key}
                    className={`floor-unit ${unit.linked ? "is-linked" : ""}`.trim()}
                    style={unitStyle(unit, pos)}
                    onPointerDown={(event) => beginDrag(event, unit, pos.x, pos.y)}
                  >
                    {unit.places.map((place) => (
                      <RoomTile key={place.slug} place={place} onEdit={openEdit} />
                    ))}
                  </div>
                );
              })}
              {units.length === 0 ? <p className="hint">No rooms on this floor yet.</p> : null}
            </div>
          ) : (
            <div className="floor-flow">
              {units.map((unit) => (
                <div key={unit.key} className={`floor-unit ${unit.linked ? "is-linked" : ""}`.trim()} style={unitStyle(unit)}>
                  {unit.places.map((place) => (
                    <RoomTile key={place.slug} place={place} onEdit={openEdit} />
                  ))}
                </div>
              ))}
              {units.length === 0 ? <p className="hint">No rooms on this floor yet. Add a zone to place one here.</p> : null}
            </div>
          )}
          {plan ? (
            <p className="hint">
              Drag a room to its place on the floor plan. Linked rooms move together with no gap; change the direction in
              Edit.
            </p>
          ) : (
            <p className="hint">No floor plan on this floor: rooms wrap side by side or underneath, and linked rooms sit together with no gap.</p>
          )}
        </>
      ) : null}

      {unset.length > 0 ? (
        <section className="places-unset">
          <h2 className="section-title">Not set — edit to add building, floor, room and zone name</h2>
          <div className="floor-flow">
            {unset.map((place) => (
              <RoomTile key={place.slug} place={place} onEdit={openEdit} />
            ))}
          </div>
        </section>
      ) : null}

      {buildings.length === 0 && unset.length === 0 ? <p className="hint">No zones yet. Add a zone to start.</p> : null}

      {editing ? (
        <div className="modal-backdrop" onClick={closeForm}>
          <div
            className="modal place-form"
            role="dialog"
            aria-modal="true"
            aria-label={editing === "new" ? "Add zone" : `Edit ${editing.zone}`}
            onClick={(event) => event.stopPropagation()}
          >
            <h2>{editing === "new" ? "Add zone" : "Edit zone"}</h2>
            <label className="field">
              Building (required)
              <input
                value={form.building}
                list="places-buildings"
                onChange={(event) => setForm({ ...form, building: event.target.value })}
              />
            </label>
            <datalist id="places-buildings">
              {buildings.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
            <label className="field">
              Floor (required)
              <input
                value={form.floor}
                list="places-floors-input"
                onChange={(event) => setForm({ ...form, floor: event.target.value })}
              />
            </label>
            <datalist id="places-floors-input">
              {floors.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
            <label className="field">
              Room (required)
              <input value={form.room} onChange={(event) => setForm({ ...form, room: event.target.value })} />
            </label>
            <label className="field">
              Zone name (required)
              <input value={form.zone} onChange={(event) => setForm({ ...form, zone: event.target.value })} />
            </label>
            <label className="field">
              Linked room direction (north, south, east or west)
              <select
                value={form.direction}
                onChange={(event) => setForm({ ...form, direction: event.target.value as LinkDirection })}
              >
                {DIRECTIONS.map((item) => (
                  <option key={item} value={item}>
                    {DIRECTION_LABEL[item]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Room map (PNG, JPG or WebP, up to 5 MB)
              <input
                className="file-input-visible"
                type="file"
                accept={ACCEPT}
                onChange={(event) => setRoomFile(event.target.files?.[0] ?? null)}
              />
            </label>
            {editingPlace?.map ? <p className="hint">Saved map: {editingPlace.map}</p> : null}
            {formMsg ? <p className="error">{formMsg}</p> : null}
            {deleting && editingPlace ? (
              <div className="place-delete">
                <p className="hint">
                  Delete zone "{editingPlace.zone}"? Type <strong>delete</strong> and the exact zone name.
                </p>
                <label className="field">
                  Zone name (exact)
                  <input value={deleteName} onChange={(event) => setDeleteName(event.target.value)} placeholder={editingPlace.zone} />
                </label>
                <label className="field">
                  Type delete to confirm
                  <input value={deleteConfirm} onChange={(event) => setDeleteConfirm(event.target.value)} placeholder="delete" />
                </label>
                <div className="modal-actions">
                  <button type="button" className="button" onClick={() => setDeleting(false)} disabled={busy}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="button danger"
                    onClick={remove}
                    disabled={busy || deleteConfirm !== "delete" || deleteName !== editingPlace.zone}
                  >
                    {busy ? "Deleting..." : "Delete zone"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="modal-actions">
                <button type="button" className="button" onClick={closeForm} disabled={busy}>
                  Cancel
                </button>
                {editingPlace ? (
                  <button type="button" className="button danger" onClick={() => setDeleting(true)} disabled={busy}>
                    Delete...
                  </button>
                ) : null}
                <button type="button" className="button primary" onClick={save} disabled={busy}>
                  {busy ? "Saving..." : "Save zone"}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
