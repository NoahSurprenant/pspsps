import { describe, expect, it, vi } from "vitest";
import { openTourBooth, showsGiveTour, TourQuizSession, tourResultWords, tourSheet, wearsTourHat, type TourStep } from "./tourQuiz";
import type { TourBoothView, TourResultView } from "./types";

const questions = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, text: `Question ${i + 1}?`, choices: ["A", "B", "C", "D"] }));
const booth = (over: Partial<TourBoothView> = {}): TourBoothView => ({
  isGuide: false, daysLeft: 0, minimumAgeDays: 45, passMark: 7, questions, ...over,
});

describe("the tour guide quiz", () => {
  it("asks the questions one at a time, in the server's order, and hands in every answer after the last", () => {
    const quiz = new TourQuizSession(booth());
    const first = quiz.step();
    const handedIn = [0, 1, 2, 3, 0, 1, 2].map((choice) => quiz.answer(choice));
    const eighth = quiz.step();
    const all = quiz.answer(3);

    expect(first).toEqual({ kind: "question", number: 1, total: 8, passMark: 7, question: questions[0] });
    expect(handedIn).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
    expect(eighth).toMatchObject({ kind: "question", number: 8, question: questions[7] });
    expect(all).toEqual([0, 1, 2, 3, 0, 1, 2, 3].map((choice, i) => ({ question: i + 1, choice })));
    expect(quiz.step()).toEqual({ kind: "marking" });
    expect(quiz.answer(0)).toBeUndefined();
  });

  it("shows how it went once marked", () => {
    const quiz = new TourQuizSession(booth());
    for (let i = 0; i < 8; i++) quiz.answer(0);
    const result: TourResultView = { correct: 6, total: 8, passed: false, hatGiven: false };
    quiz.marked(result);

    expect(quiz.step()).toEqual({ kind: "result", result, passMark: 7 });
  });

  it("tells a guide it is one, and a cat too young how long to wait, with no quiz", () => {
    expect(new TourQuizSession(booth({ isGuide: true, questions: [] })).step()).toEqual({ kind: "guide" });
    expect(new TourQuizSession(booth({ daysLeft: 3, questions: [] })).step()).toEqual({ kind: "young", daysLeft: 3, minimumAgeDays: 45 });
  });

  it("says a pass, a pass that was close and a fail in words, and a fail says another try is open now", () => {
    expect(tourResultWords({ correct: 8, total: 8, passed: true, hatGiven: true }, 7)).toEqual({
      title: "You passed!",
      text: "8 of 8 right. You're a tour guide now, and the Tour guide hat is yours.",
    });
    expect(tourResultWords({ correct: 6, total: 8, passed: false, hatGiven: false }, 7)).toEqual({
      title: "Not quite",
      text: "6 of 8 right: 7 pass. Take the quiz again whenever you like.",
    });
  });
});

describe("the tour booth's sheet", () => {
  it("opens the quiz with how it works, then asks each question with its four choices", () => {
    const quiz = new TourQuizSession(booth());
    const first = tourSheet(quiz.step());
    quiz.answer(2);
    const second = tourSheet(quiz.step());

    expect(first).toEqual({
      title: "Tour guide quiz",
      lines: ["8 questions about the island: get 7 right to become a tour guide.", "Question 1 of 8", "Question 1?"],
      choices: ["A", "B", "C", "D"],
    });
    expect(second.lines).toEqual(["Question 2 of 8", "Question 2?"]);
  });

  it("offers the hat after a pass, another try after a fail, and nothing to answer while marking", () => {
    const passed = tourSheet({ kind: "result", result: { correct: 7, total: 8, passed: true, hatGiven: true }, passMark: 7 });
    const failed = tourSheet({ kind: "result", result: { correct: 5, total: 8, passed: false, hatGiven: false }, passMark: 7 });
    const marking = tourSheet({ kind: "marking" });

    expect(passed.title).toBe("You passed!");
    expect(passed.action).toEqual({ kind: "wear", label: "Put on the hat" });
    expect(passed.lines.at(-1)).toContain("Give a tour");
    expect(failed.action).toEqual({ kind: "again", label: "Try again" });
    expect(failed.choices).toEqual([]);
    expect(marking.choices).toEqual([]);
    expect(marking.action).toBeUndefined();
  });

  it("tells a cat too young how many days are left, and a guide how to give a tour", () => {
    expect(tourSheet({ kind: "young", daysLeft: 1, minimumAgeDays: 45 }).lines).toEqual([
      "Tour guides know the island well. Cats take the quiz from 45 days old.", "Yours can in 1 day.",
    ]);
    expect(tourSheet({ kind: "young", daysLeft: 12, minimumAgeDays: 45 }).lines[1]).toBe("Yours can in 12 days.");
    const guide = tourSheet({ kind: "guide" });
    expect(guide.lines[0]).toContain("Give a tour under Emotes");
    expect(guide.action?.kind).toBe("wear");
  });
});

describe("opening the tour booth", () => {
  it("shows the first question, then each answer's next step, the marking, and the result", async () => {
    const shown: TourStep[] = [];
    let mark: (result: TourResultView) => void = () => {};
    const answer = vi.fn(() => new Promise<TourResultView>((resolve) => { mark = resolve; }));
    const flow = await openTourBooth({ open: () => Promise.resolve(booth()), answer, show: (step) => shown.push(step), said: vi.fn() });

    for (let i = 0; i < 8; i++) flow.choose(i % 4);
    mark({ correct: 8, total: 8, passed: true, hatGiven: true });
    await vi.waitFor(() => expect(shown.at(-1)?.kind).toBe("result"));

    expect(shown.map((step) => step.kind)).toEqual([...Array<string>(8).fill("question"), "marking", "result"]);
    expect(answer).toHaveBeenCalledOnce();
  });

  it("goes back to the last question when the answers couldn't be handed in, and says why", async () => {
    const shown: TourStep[] = [];
    const said = vi.fn();
    const refused = new Error("You aren't in a room.");
    const flow = await openTourBooth({
      open: () => Promise.resolve(booth()), answer: () => Promise.reject(refused), show: (step) => shown.push(step), said,
    });

    for (let i = 0; i < 8; i++) flow.choose(0);
    await vi.waitFor(() => expect(shown.at(-1)).toMatchObject({ kind: "question", number: 8 }));

    expect(said).toHaveBeenCalledWith(refused);
    expect(shown.map((step) => step.kind).slice(-2)).toEqual(["marking", "question"]);
  });
});

describe("Give a tour", () => {
  it("shows only for a cat wearing the tour guide hat", () => {
    expect(wearsTourHat({ hat: "tour-guide-hat" })).toBe(true);
    expect(wearsTourHat({ hat: "top-hat" })).toBe(false);
    expect(wearsTourHat({ hat: null })).toBe(false);
    expect(wearsTourHat(undefined)).toBe(false);
  });

  it("is never offered in a home, which has no tour", () => {
    expect(showsGiveTour({ hat: "tour-guide-hat" }, false)).toBe(true);
    expect(showsGiveTour({ hat: "tour-guide-hat" }, true)).toBe(false);
    expect(showsGiveTour({ hat: "beanie" }, false)).toBe(false);
  });
});
