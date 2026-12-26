import { describe, expect, it } from "vitest";
import { SurfRide } from "./surf";
import { balanceTip, Lesson, lessonSteps } from "./surfTips";

describe("the surf lesson", () => {
  it("starts with steering, says to balance while the cat is off balance, and moves on once a step is done", () => {
    const lesson = new Lesson();
    const ride = new SurfRide("lesson", 1);
    expect(lesson.tip(ride)).toMatch(/under your cat/);
    ride.balance = 150;
    expect(lesson.tip(ride)).toBe(balanceTip);
    ride.balance = 200;
    ride.vy = 2000;
    for (let n = 0; n < 401; n++) lesson.watch(ride);
    expect(lesson.step).toBe(1);
    expect(lesson.tip(ride)).toMatch(/lean in and speed up/);
  });

  it("has fourteen steps", () => {
    expect(lessonSteps).toBe(14);
  });
});
