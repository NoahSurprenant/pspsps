import { describe, expect, it } from "vitest";
import { mergeParts, packed } from "./props";

describe("packed", () => {
  const box = () => mergeParts([{ shape: "box", width: 1, height: 1, depth: 1, at: [0, 0.5, 0], colour: "#ffffff" }]);

  it("puts a shape's numbers in typed arrays, the same numbers", () => {
    const plain = box();
    const small = packed(box());

    expect(small?.positions).toBeInstanceOf(Float32Array);
    expect(small?.colors).toBeInstanceOf(Float32Array);
    expect(small?.indices).toBeInstanceOf(Uint32Array);
    expect(Array.from(small?.indices ?? [])).toEqual(Array.from(plain?.indices ?? []));
    expect(small?.positions?.length).toBe(plain?.positions?.length);
  });

  it("leaves no shape as it is", () => {
    expect(packed(undefined)).toBeUndefined();
  });
});
