// The tour guide quiz at Peakside Village's tour booth, as the browser walks a cat through it: the server deals the
// questions (never their answers) and marks the quiz; this only asks them one at a time and hands every answer in.
import type { TourAnswerView, TourBoothView, TourQuestionView, TourResultView } from "./types";

/** What the booth shows now: a guide's page, a wait, a question, the marking, or how the quiz went. */
export type TourStep =
  | { kind: "guide" }
  | { kind: "young"; daysLeft: number; minimumAgeDays: number }
  | { kind: "question"; number: number; total: number; passMark: number; question: TourQuestionView }
  | { kind: "marking" }
  | { kind: "result"; result: TourResultView; passMark: number };

/** One sitting of the quiz: the questions the server dealt, the answers so far, and the marks once handed in. */
export class TourQuizSession {
  private readonly answers: TourAnswerView[] = [];
  private result: TourResultView | undefined;

  constructor(private readonly booth: TourBoothView) {}

  step(): TourStep {
    const { booth } = this;
    if (booth.isGuide) return { kind: "guide" };
    if (booth.daysLeft > 0) return { kind: "young", daysLeft: booth.daysLeft, minimumAgeDays: booth.minimumAgeDays };
    if (this.result) return { kind: "result", result: this.result, passMark: booth.passMark };
    const question = booth.questions.at(this.answers.length);
    if (!question) return { kind: "marking" };
    return { kind: "question", number: this.answers.length + 1, total: booth.questions.length, passMark: booth.passMark, question };
  }

  /** Answers the question asked with <choice>: every answer, to hand in, after the last question; else undefined. */
  answer(choice: number): TourAnswerView[] | undefined {
    const step = this.step();
    if (step.kind !== "question") return undefined;
    this.answers.push({ question: step.question.id, choice });
    return this.answers.length === this.booth.questions.length ? [...this.answers] : undefined;
  }

  /** The answers couldn't be handed in: the last question is asked again. */
  unanswerLast(): void {
    this.answers.pop();
  }

  /** The server marked the quiz. */
  marked(result: TourResultView): void {
    this.result = result;
  }
}

/** How a quiz went, in words: a heading and a line. */
export function tourResultWords(result: TourResultView, passMark: number): { title: string; text: string } {
  const right = `${result.correct} of ${result.total} right`;
  return result.passed
    ? { title: "You passed!", text: `${right}. You're a tour guide now, and the Tour guide hat is yours.` }
    : { title: "Not quite", text: `${right}: ${passMark} pass. Take the quiz again whenever you like.` };
}

/** The tour guide hat's item ID (ShopCatalog.TourGuideHatId): a cat wearing it can give tours. */
export const tourGuideHat = "tour-guide-hat";

/** Whether a cat dressed in <outfit> wears the tour guide hat, so Give a tour shows under Emotes. */
export function wearsTourHat(outfit: { hat?: string | null } | undefined): boolean {
  return outfit?.hat === tourGuideHat;
}

/** Whether Give a tour shows under Emotes: for a cat in the tour guide hat, anywhere but a home (a home has no tour). */
export function showsGiveTour(outfit: { hat?: string | null } | undefined, inHome: boolean): boolean {
  return wearsTourHat(outfit) && !inHome;
}

/** What the booth's sheet shows for a step: a heading, lines of text, the choices to answer with, and a button after them. */
export interface TourSheet {
  title: string;
  lines: string[];
  choices: string[];
  /** "again": take the quiz again; "wear": put the hat on. */
  action?: { kind: "again" | "wear"; label: string };
}

const quizTitle = "Tour guide quiz";
const giveATour = "Wear it, then pick Give a tour under Emotes to tell the cats around you about the room you're in.";

/** The booth's sheet for <step>. */
export function tourSheet(step: TourStep): TourSheet {
  switch (step.kind) {
    case "guide":
      return {
        title: "Tour guide",
        lines: [
          "You're a tour guide! Wear your Tour guide hat, then pick Give a tour under Emotes to tell the cats around you about the room you're in.",
          "Good guides greet new cats, walk with them from room to room, and wait for them to catch up.",
        ],
        choices: [],
        action: { kind: "wear", label: "Put on the hat" },
      };
    case "young":
      return {
        title: quizTitle,
        lines: [
          `Tour guides know the island well. Cats take the quiz from ${step.minimumAgeDays} days old.`,
          `Yours can in ${step.daysLeft} ${step.daysLeft === 1 ? "day" : "days"}.`,
        ],
        choices: [],
      };
    case "question":
      return {
        title: quizTitle,
        lines: [
          ...(step.number === 1 ? [`${step.total} questions about the island: get ${step.passMark} right to become a tour guide.`] : []),
          `Question ${step.number} of ${step.total}`,
          step.question.text,
        ],
        choices: step.question.choices,
      };
    case "marking":
      return { title: quizTitle, lines: ["Marking your answers…"], choices: [] };
    default:
      return resultSheet(step.result, step.passMark);
  }
}

function resultSheet(result: TourResultView, passMark: number): TourSheet {
  const words = tourResultWords(result, passMark);
  return result.passed
    ? { title: words.title, lines: [words.text, giveATour], choices: [], action: { kind: "wear", label: "Put on the hat" } }
    : { title: words.title, lines: [words.text], choices: [], action: { kind: "again", label: "Try again" } };
}

/** What the booth needs: the server's booth and marking, a way to show a step, and a way to say what went wrong (the error). */
export interface TourBoothDeps {
  open: () => Promise<TourBoothView>;
  answer: (answers: readonly TourAnswerView[]) => Promise<TourResultView>;
  /** Shows <step>; a choice made on it goes to <choose>. */
  show: (step: TourStep, choose: (choice: number) => void) => void;
  said: (error: unknown) => void;
}

/** The booth open: <choose> answers the question showing with a choice. */
export interface TourBoothFlow {
  choose: (choice: number) => void;
}

/**
 * Opens the tour booth: asks the server for it, shows its first step, and walks through the quiz, each choice showing the
 * next question, and after the last the marking and then how it went. Answers that can't be handed in go back to the last
 * question, saying why.
 */
export async function openTourBooth(deps: TourBoothDeps): Promise<TourBoothFlow> {
  const quiz = new TourQuizSession(await deps.open());
  const choose = (choice: number): void => {
    const all = quiz.answer(choice);
    deps.show(quiz.step(), choose);
    if (!all) return;
    deps.answer(all)
      .then((result) => quiz.marked(result))
      .catch((error: unknown) => {
        quiz.unanswerLast();
        deps.said(error);
      })
      .finally(() => deps.show(quiz.step(), choose));
  };
  deps.show(quiz.step(), choose);
  return { choose };
}
