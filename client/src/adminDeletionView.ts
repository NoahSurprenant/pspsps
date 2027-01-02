// The confirmation before players are deleted (adminDeletion.ts has the words): exactly who would go and what with them.

import { button, messageOf } from "./adminParts";
import {
  cappedText, carefulText, confirmed, doomedHas, doomedWhen, friendWarnings, goesWith, keptText, losingText, planTitle, typedCareful,
  type DeletionPlan, type DoomedPlayer, type Selection,
} from "./adminDeletion";
import { count } from "./adminPlayers";
import { el } from "./dom";

const previewUrl = "/api/admin/players/deletion/preview";
const deleteUrl = "/api/admin/players/deletion";

interface Answer { ok: boolean; status: number; body: { message?: string; plan?: DeletionPlan; deleted?: number } | null }

async function post(url: string, body: unknown): Promise<Answer> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const read = (await response.json().catch(() => null)) as Answer["body"];
  return { ok: response.ok, status: response.status, body: read };
}

const refusal = (answer: Answer): string => answer.body?.message ?? `That didn't work (${answer.status}).`;

/** Shows what deleting <selection> would take, and deletes it if confirmed; <done> is told how many went. */
export async function askToDelete(selection: Selection, say: (message: string) => void, done: (deleted: number) => void): Promise<void> {
  let answer: Answer;
  try {
    answer = await post(previewUrl, selection);
  } catch (error) {
    say(messageOf(error));
    return;
  }
  if (!answer.ok) {
    say(refusal(answer));
    return;
  }
  open(selection, answer.body as unknown as DeletionPlan, say, done);
}

function open(selection: Selection, first: DeletionPlan, say: (message: string) => void, done: (deleted: number) => void): void {
  const dialog = el("dialog", { className: "doom" });
  dialog.setAttribute("aria-labelledby", "doom-title");
  dialog.addEventListener("close", () => dialog.remove());
  const show = (plan: DeletionPlan, message = ""): void => {
    const remove = async (careful: number, pressed: HTMLButtonElement): Promise<void> => {
      pressed.disabled = true;
      try {
        const answer = await post(deleteUrl, { ...selection, token: plan.token, careful });
        if (answer.ok) {
          dialog.close();
          done(answer.body?.deleted ?? 0);
        } else if (answer.body?.plan) {
          show(answer.body.plan, refusal(answer));
        } else {
          show(plan, refusal(answer));
        }
      } catch (error) {
        say(messageOf(error));
        dialog.close();
      }
    };
    dialog.replaceChildren(...contents(plan, message, () => dialog.close(), (careful, pressed) => void remove(careful, pressed)));
    dialog.scrollTop = 0;
  };
  document.body.append(dialog);
  show(first);
  dialog.showModal();
}

function contents(
  plan: DeletionPlan, message: string, cancel: () => void, remove: (careful: number, pressed: HTMLButtonElement) => void,
): HTMLElement[] {
  const note = (text: string, className = ""): HTMLElement[] => (text ? [el("p", { text, className })] : []);
  const title = el("h2", { text: planTitle(plan), id: "doom-title" });
  const typed = el("input", { id: "doom-careful" });
  typed.inputMode = "numeric";
  typed.autocomplete = "off";
  const careful = el("label", { text: carefulText(plan.careful) });
  careful.htmlFor = typed.id;
  const go = button(`Delete ${count(plan.players.length, "cat")} for good`, () => remove(typedCareful(typed.value), go), "danger");
  go.disabled = !confirmed(plan, "");
  typed.addEventListener("input", () => (go.disabled = !confirmed(plan, typed.value)));
  return [
    title,
    ...note(message, "warning"),
    ...note(cappedText(plan)),
    ...note(losingText(plan), "warning"),
    ...note(goesWith(plan.counts)),
    ...note(plan.players.length > 0 ? keptText(plan.counts) : "", "quiet"),
    ...(plan.players.length > 0 ? [el("ul", { className: "list doomed" }, ...plan.players.map(doomedRow))] : []),
    ...(plan.spared.length > 0
      ? [el("h3", { text: `Staying (${plan.spared.length})` }),
        el("ul", { className: "list spared" }, ...plan.spared.map((s) => el("li", { text: `${s.displayName}: ${s.why}` })))]
      : []),
    el("div", { className: "doom-foot" },
      ...(plan.careful > 0 ? [el("div", { className: "field warning" }, careful, typed)] : []),
      el("div", { className: "row" }, button("Cancel", cancel, "quiet"), ...(plan.players.length > 0 ? [go] : []))),
  ];
}

function doomedRow(player: DoomedPlayer): HTMLElement {
  return el("li", {},
    el("h3", {}, el("span", { text: player.displayName }), ...player.care.map((why) => el("span", { className: "badge", text: why }))),
    el("p", { text: doomedWhen(player) }),
    el("p", { className: "quiet", text: doomedHas(player) }),
    ...friendWarnings(player).map((text) => el("p", { className: "warning", text })));
}
