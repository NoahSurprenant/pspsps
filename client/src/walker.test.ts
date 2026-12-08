import { describe, expect, it } from "vitest";
import { Walker, type Walking } from "./walker";

/** A cat that gets wherever it is sent, at once; what it was asked is kept. */
function cat(reaches: (x: number, z: number) => boolean = () => true): Walking & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    move: (x, z) => {
      asked.push(`move ${x},${z}`);
      return Promise.resolve();
    },
    reached: (x, z) => {
      asked.push(`reached ${x},${z}`);
      return Promise.resolve(reaches(x, z));
    },
  };
}

describe("Walker", () => {
  it("sends one leg and waits for nothing: the cat is on its way", async () => {
    const how = cat();

    expect(await new Walker().walk([{ x: 3, z: 4 }], how)).toBe(true);
    expect(how.asked).toEqual(["move 3,4"]);
  });

  it("sends each leg once the cat stands at the end of the one before", async () => {
    const how = cat();

    expect(await new Walker().walk([{ x: 1, z: 0 }, { x: 1, z: 2 }, { x: 3, z: 2 }], how)).toBe(true);
    expect(how.asked).toEqual(["move 1,0", "reached 1,0", "move 1,2", "reached 1,2", "move 3,2"]);
  });

  it("stops where the cat didn't get to the end of a leg (sent elsewhere, or stopped short by the server)", async () => {
    const how = cat((x) => x !== 1);

    expect(await new Walker().walk([{ x: 1, z: 0 }, { x: 1, z: 2 }], how)).toBe(false);
    expect(how.asked).toEqual(["move 1,0", "reached 1,0"]);
  });

  it("sends no more legs once called off", async () => {
    const walker = new Walker();
    const how = cat();
    const reached = how.reached;
    how.reached = (x, z) => {
      walker.callOff();
      return reached(x, z);
    };

    expect(await walker.walk([{ x: 1, z: 0 }, { x: 1, z: 2 }], how)).toBe(false);
    expect(how.asked).toEqual(["move 1,0", "reached 1,0"]);
  });

  it("gives way to a walk started after it", async () => {
    const walker = new Walker();
    const first = cat();
    let second: Promise<boolean> | undefined;
    const reached = first.reached;
    const later = cat();
    first.reached = (x, z) => {
      second = walker.walk([{ x: 9, z: 9 }], later);
      return reached(x, z);
    };

    expect(await walker.walk([{ x: 1, z: 0 }, { x: 1, z: 2 }], first)).toBe(false);
    expect(await second).toBe(true);
    expect(first.asked).toEqual(["move 1,0", "reached 1,0"]);
    expect(later.asked).toEqual(["move 9,9"]);
  });
});
