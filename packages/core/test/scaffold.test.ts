import { describe, expect, it } from "vitest";
import { GUILDMARK_VERSION } from "../src/index";

describe("@guildmark/core scaffold", () => {
  it("exports version string", () => {
    expect(GUILDMARK_VERSION).toBe("0.1.0");
  });
});
