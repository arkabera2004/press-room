import { describe, expect, it } from "vitest";
import { validateBriefing } from "../route";

describe("validateBriefing", () => {
  it("accepts and trims valid input", () => {
    const result = validateBriefing({ country: "  Brazil  ", agenda: " Veto reform " });
    expect(result).toEqual({ country: "Brazil", agenda: "Veto reform" });
  });

  it("rejects missing fields", () => {
    expect(validateBriefing({})).toEqual({ error: "country and agenda are required." });
    expect(validateBriefing({ country: "Brazil" })).toEqual({ error: "country and agenda are required." });
  });

  it("rejects empty-after-trim fields", () => {
    expect(validateBriefing({ country: "   ", agenda: "Veto reform" })).toEqual({
      error: "country and agenda are required.",
    });
  });

  it("rejects a country over 60 characters", () => {
    const result = validateBriefing({ country: "x".repeat(61), agenda: "Veto reform" });
    expect(result).toEqual({ error: "country must be 60 characters or fewer." });
  });

  it("rejects an agenda over 200 characters", () => {
    const result = validateBriefing({ country: "Brazil", agenda: "x".repeat(201) });
    expect(result).toEqual({ error: "agenda must be 200 characters or fewer." });
  });

  it("rejects non-string fields (treated as data, never executed)", () => {
    expect(validateBriefing({ country: 123, agenda: "Veto reform" })).toEqual({
      error: "country and agenda are required.",
    });
  });

  it("rejects a null or non-object body", () => {
    expect(validateBriefing(null)).toEqual({ error: "country and agenda are required." });
    expect(validateBriefing("not an object")).toEqual({ error: "country and agenda are required." });
  });
});
