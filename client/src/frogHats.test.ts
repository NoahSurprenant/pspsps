import { describe, expect, it } from "vitest";
import { hatBlobs } from "./frogHats";

// The hats the server sells (Domain PetCare.Hats).
const hats = ["frog-hat-party", "frog-hat-top", "frog-hat-crown", "frog-hat-flower", "frog-hat-beanie", "frog-hat-cowboy", "frog-hat-pirate", "frog-hat-headphones"];

describe("the frogs' hats", () => {
  it("draws every hat the machine sells", () => {
    for (const id of hats) expect(hatBlobs(id).length, id).toBeGreaterThan(0);
  });

  it("sits each hat on the head, behind the eyes, never over the face", () => {
    for (const id of hats) {
      for (const blob of hatBlobs(id)) {
        expect(blob.at[1] - blob.half[1], id).toBeGreaterThan(0.1);
        expect(blob.at[2] - blob.half[2], id).toBeLessThan(0.06);
      }
    }
  });

  it("draws nothing for a hat this client doesn't know (one sold by a newer server)", () => {
    expect(hatBlobs("frog-hat-sombrero")).toEqual([]);
  });
});
