// Buildings, floors, rooms and zones: required fields, room maps, floor
// plans and the room layout. Pure helpers, tested in places.test.ts.

import type { FloorPlan, LinkDirection, PlaceZone } from "./api";
import { slugify } from "./mock";

export const DIRECTIONS: LinkDirection[] = ["north", "south", "east", "west"];

export const DIRECTION_LABEL: Record<LinkDirection, string> = {
  north: "North",
  south: "South",
  east: "East",
  west: "West",
};

/** The built-in "All zones" group plays everywhere; it does not sit rooms together. */
export const ALL_ZONES_GROUP = "all-zones";

/** One room, or linked rooms that sit next to each other with no gap. */
export interface LayoutUnit {
  key: string;
  linked: boolean;
  direction: LinkDirection;
  places: PlaceZone[];
}

/** The fields a zone place must have: building, floor, room and zone name. */
export function missingPlaceFields(place: PlaceZone): string[] {
  const missing: string[] = [];
  if (!place.building.trim()) missing.push("building");
  if (!place.floor.trim()) missing.push("floor");
  if (!place.room.trim()) missing.push("room");
  if (!place.zone.trim()) missing.push("zone name");
  return missing;
}

export function placeComplete(place: PlaceZone): boolean {
  return missingPlaceFields(place).length === 0;
}

/**
 * Groups the rooms on one floor: linked zones become one unit, other
 * rooms are units alone. The first room of a linked unit sets direction.
 */
export function layoutUnits(places: PlaceZone[], groupOf: (slug: string) => string | undefined): LayoutUnit[] {
  const units: LayoutUnit[] = [];
  const linked = new Map<string, LayoutUnit>();
  for (const place of places) {
    const group = groupOf(place.slug);
    if (!group || group === ALL_ZONES_GROUP) {
      units.push({ key: place.slug, linked: false, direction: place.direction, places: [place] });
      continue;
    }
    const unit = linked.get(group);
    if (unit) {
      unit.places.push(place);
    } else {
      const next: LayoutUnit = { key: `group-${group}`, linked: true, direction: place.direction, places: [place] };
      linked.set(group, next);
      units.push(next);
    }
  }
  return units;
}

/** East and west sit side by side; north and south go above and below. */
export function directionFlex(direction: LinkDirection): "row" | "row-reverse" | "column" | "column-reverse" {
  if (direction === "east") return "row";
  if (direction === "west") return "row-reverse";
  if (direction === "south") return "column";
  return "column-reverse";
}

/** URL for a saved map name. Mock mode keeps a session blob URL as is. */
export function mapUrl(name: string): string {
  if (!name) return "";
  if (name.startsWith("blob:") || name.startsWith("data:")) return name;
  return `/api/places/maps/${encodeURIComponent(name)}`;
}

/** One room map per room. */
export function roomMapKey(slug: string): string {
  return `room-${slug}`;
}

/** One floor plan per building and floor. */
export function floorMapKey(building: string, floor: string): string {
  return `floor-${slugify(building)}-${slugify(floor)}`;
}

/** The demo places used when the zone app does not answer. */
export function seedPlaces(): PlaceZone[] {
  return [
    { slug: "showroom", building: "Main building", floor: "Ground floor", room: "Showroom", zone: "Showroom", map: "", direction: "east", x: 12, y: 18 },
    { slug: "kitchen", building: "Main building", floor: "Ground floor", room: "Kitchen", zone: "Kitchen", map: "", direction: "east", x: 58, y: 22 },
    { slug: "studio", building: "Main building", floor: "Upstairs", room: "Studio", zone: "Studio", map: "", direction: "east", x: 20, y: 24 },
  ];
}

export function uniqueValues(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

export function floorPlanFor(plans: FloorPlan[], building: string, floor: string): FloorPlan | undefined {
  return plans.find((plan) => plan.building === building && plan.floor === floor);
}
