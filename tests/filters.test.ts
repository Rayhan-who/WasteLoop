import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { collectByDate, effectiveSort, marketplaceHref, parseMarketplaceFilters } from "@/lib/listings/filters";

describe("parseMarketplaceFilters", () => {
  it("accepts valid values", () => {
    const f = parseMarketplaceFilters({
      type: "edible_food",
      offer: "free",
      radius: "5",
      collect: "today",
      verified: "1",
      sort: "ending",
      lat: "23.80",
      lng: "90.37",
      near: "Mirpur",
      view: "map",
      page: "2",
    });
    assert.deepEqual(f, {
      type: "edible_food",
      offer: "free",
      radius: 5,
      collect: "today",
      verified: true,
      sort: "ending",
      lat: 23.8,
      lng: 90.37,
      near: "Mirpur",
      view: "map",
      page: 2,
    });
  });

  it("drops invalid and out-of-country values", () => {
    const f = parseMarketplaceFilters({ type: "gold", radius: "7", sort: "random", lat: "51.5", lng: "-0.12", near: "London", page: "-3" });
    assert.equal(f.type, undefined);
    assert.equal(f.radius, undefined);
    assert.equal(f.sort, undefined);
    assert.equal(f.lat, undefined);
    assert.equal(f.near, undefined);
    assert.equal(f.page, 1);
  });

  it("requires both coordinates", () => {
    assert.equal(parseMarketplaceFilters({ lat: "23.8" }).lat, undefined);
  });
});

describe("marketplaceHref", () => {
  const base = parseMarketplaceFilters({ type: "edible_food", radius: "5", lat: "23.8", lng: "90.37", page: "3" });

  it("keeps other filters and resets the page when a filter changes", () => {
    assert.equal(marketplaceHref(base, { offer: "free" }), "/marketplace?type=edible_food&offer=free&radius=5&lat=23.8000&lng=90.3700");
  });

  it("can clear a filter", () => {
    assert.equal(marketplaceHref(base, { type: undefined, radius: undefined, lat: undefined, lng: undefined }), "/marketplace");
  });

  it("paginates", () => {
    assert.match(marketplaceHref(base, { page: 4 }), /page=4$/);
  });
});

describe("collectByDate", () => {
  it("'today' ends at midnight Dhaka time", () => {
    const now = new Date("2026-11-28T06:00:00Z"); // 12:00 Dhaka
    assert.equal(collectByDate("today", now)?.toISOString(), "2026-11-28T17:59:59.999Z");
  });
  it("3d and 7d add days", () => {
    const now = new Date("2026-11-28T06:00:00Z");
    assert.equal(collectByDate("3d", now)?.toISOString(), "2026-12-01T06:00:00.000Z");
    assert.equal(collectByDate(undefined, now), undefined);
  });
});

describe("effectiveSort", () => {
  it("defaults to nearest with a centre and newest without", () => {
    assert.equal(effectiveSort(undefined, true), "nearest");
    assert.equal(effectiveSort(undefined, false), "newest");
    assert.equal(effectiveSort("nearest", false), "newest");
    assert.equal(effectiveSort("ending", false), "ending");
  });
});
