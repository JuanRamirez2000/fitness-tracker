import { afterEach, describe, expect, it, vi } from "vitest";
import { GarminError, describeFailure, mintToken } from "./client";

afterEach(() => vi.unstubAllGlobals());

describe("describeFailure", () => {
  it("keeps Garmin's body on one line and the Cloudflare ray", async () => {
    const res = new Response('{"message":"Internal\n error"}', { status: 500, headers: { "cf-ray": "abc123-SFO" } });
    expect(await describeFailure(res)).toBe('body: {"message":"Internal error"}; cf-ray: abc123-SFO');
  });

  it("returns undefined when there is nothing to report", async () => {
    expect(await describeFailure(new Response(null, { status: 500 }))).toBeUndefined();
  });
});

describe("mintToken", () => {
  it("keeps the body of a failed token request on the error instead of throwing it away", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("upstream timeout", { status: 500, headers: { "cf-ray": "ray-1" } })),
    );
    const err = await mintToken("key").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GarminError);
    expect(err).toMatchObject({
      message: "Garmin's token endpoint failed (500).",
      status: 500,
      detail: "body: upstream timeout; cf-ray: ray-1",
    });
  });

  it("still names an expired key on 401", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 401 })));
    await expect(mintToken("key")).rejects.toThrow(/expired or been deleted/);
  });
});
