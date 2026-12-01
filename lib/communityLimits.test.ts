import { describe, expect, it } from "vitest";
import { communityNameError, MIN_COMMUNITY_NAME_LENGTH } from "./communityLimits";

describe("communityNameError", () => {
  it("requires at least four characters", () => {
    expect(MIN_COMMUNITY_NAME_LENGTH).toBe(4);
    expect(communityNameError("abc")).toMatch(/at least 4 characters/);
    expect(communityNameError("abcd")).toBeNull();
  });

  it("ignores surrounding spaces", () => {
    expect(communityNameError("  ab  ")).not.toBeNull();
    expect(communityNameError("  Book  ")).toBeNull();
  });
});
