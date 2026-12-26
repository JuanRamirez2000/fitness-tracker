import { describe, expect, it } from "vitest";
import { featuresSchema, visibleKpis } from "./features";

describe("features", () => {
  it("has the bike off and everything else on by default", () => {
    expect(featuresSchema.parse({})).toEqual({ run: true, swim: true, ride: false, lift: true, weight: true, recovery: true });
  });

  it("hides a card when any feature it needs is off", () => {
    const features = featuresSchema.parse({});
    expect(visibleKpis(["ftp", "climb-gain", "weekly-miles", "load-ratio"], features)).toEqual(["weekly-miles", "load-ratio"]);
    expect(visibleKpis(["ftp", "climb-gain"], { ...features, ride: true })).toEqual(["ftp", "climb-gain"]);
  });
});
