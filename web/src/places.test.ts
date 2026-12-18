import { describe, expect, it } from "vitest";
import type { PlaceZone } from "./api";
import {
  directionFlex,
  floorMapKey,
  floorPlanFor,
  layoutUnits,
  mapUrl,
  missingPlaceFields,
  placeComplete,
  roomMapKey,
  seedPlaces,
  uniqueValues,
} from "./places";

function place(slug: string, direction: PlaceZone["direction"] = "east"): PlaceZone {
  return {
    slug,
    building: "Main building",
    floor: "Ground floor",
    room: slug,
    zone: slug,
    map: "",
    direction,
    x: null,
    y: null,
  };
}

describe("place fields", () => {
  it("needs building, floor, room and zone name", () => {
    const empty: PlaceZone = { ...place("x"), building: "", floor: " ", room: "", zone: "" };
    expect(missingPlaceFields(empty)).toEqual(["building", "floor", "room", "zone name"]);
    expect(placeComplete(empty)).toBe(false);
    expect(placeComplete(place("showroom"))).toBe(true);
  });

  it("collects unique non-empty values", () => {
    expect(uniqueValues(["Main building", "", "Main building", "Annex"])).toEqual(["Main building", "Annex"]);
  });
});

describe("linked room layout", () => {
  it("puts linked zones in one unit and other rooms alone", () => {
    const places = [place("a", "south"), place("b", "south"), place("c")];
    const units = layoutUnits(places, (slug) => (slug === "c" ? "all-zones" : "party"));
    expect(units).toHaveLength(2);
    expect(units[0].linked).toBe(true);
    expect(units[0].places.map((item) => item.slug)).toEqual(["a", "b"]);
    expect(units[0].direction).toBe("south");
    expect(units[1].linked).toBe(false);
    expect(units[1].places.map((item) => item.slug)).toEqual(["c"]);
  });

  it("keeps unlinked rooms as single units", () => {
    const units = layoutUnits([place("a"), place("b")], () => undefined);
    expect(units.map((unit) => unit.key)).toEqual(["a", "b"]);
  });

  it("maps the direction to a flex direction with no gap", () => {
    expect(directionFlex("east")).toBe("row");
    expect(directionFlex("west")).toBe("row-reverse");
    expect(directionFlex("south")).toBe("column");
    expect(directionFlex("north")).toBe("column-reverse");
  });
});

describe("map helpers", () => {
  it("builds map URLs and keys", () => {
    expect(mapUrl("room-showroom.png")).toBe("/api/places/maps/room-showroom.png");
    expect(mapUrl("blob:demo")).toBe("blob:demo");
    expect(mapUrl("")).toBe("");
    expect(roomMapKey("showroom")).toBe("room-showroom");
    expect(floorMapKey("Main building", "Ground floor")).toBe("floor-main-building-ground-floor");
  });

  it("finds a floor plan for a building and floor", () => {
    const plans = [{ building: "Main building", floor: "Ground floor", map: "floor.png" }];
    expect(floorPlanFor(plans, "Main building", "Ground floor")?.map).toBe("floor.png");
    expect(floorPlanFor(plans, "Main building", "Upstairs")).toBeUndefined();
  });

  it("seeds the demo places complete", () => {
    expect(seedPlaces().every(placeComplete)).toBe(true);
  });
});
