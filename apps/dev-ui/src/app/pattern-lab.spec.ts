// Pattern Lab's ?p= on the start page: the route the name forwards to, from /api/pattern-lab, and the search without
// it; nothing for a name the map doesn't have, without ?p=, or when the route answers 404 (the setting is off).
import { afterEach, describe, expect, it, vi } from "vitest";
import { PD_ROUTES } from "@pattern-dump/contracts";
import { patternLabRoute } from "./pattern-lab.js";

const answer = (status: number, body: unknown = {}) => vi.fn(async (url: string) => {
  expect(url).toBe(PD_ROUTES.patternLab);
  return new Response(JSON.stringify(body), { status });
});
const names = { names: { "atoms-button": "/atoms/button", "atoms-button-ghost": "/atoms/button#ghost", all: "/" } };
afterEach(() => { vi.unstubAllGlobals(); });

describe("patternLabRoute", () => {
  it("gives the route a name forwards to, and keeps the rest of the search", async () => {
    vi.stubGlobal("fetch", answer(200, names));
    expect(await patternLabRoute("?p=atoms-button")).toEqual({ route: "/atoms/button", search: "" });
    expect(await patternLabRoute("?p=atoms-button-ghost&viewport=mobile")).toEqual({ route: "/atoms/button#ghost", search: "?viewport=mobile" });
    expect(await patternLabRoute("?p=all")).toEqual({ route: "/", search: "" });
  });

  it("gives nothing without ?p=, for a name it doesn't know, or one inherited from Object", async () => {
    const fetch = answer(200, names);
    vi.stubGlobal("fetch", fetch);
    expect(await patternLabRoute("")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(await patternLabRoute("?p=atoms-nothing")).toBeNull();
    expect(await patternLabRoute("?p=toString")).toBeNull();
  });

  it("gives nothing when the workbench has no Pattern Lab addresses (404) or the request fails", async () => {
    vi.stubGlobal("fetch", answer(404));
    expect(await patternLabRoute("?p=atoms-button")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await patternLabRoute("?p=atoms-button")).toBeNull();
  });
});
