import { ChangeDetectionStrategy, Component, computed, type ElementRef, inject, type OnDestroy, signal, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { addPart, designFrom, designText, duplicatePart, editableShapes, type EditableShape, filterKinds, type PartField, removePart, sameDesign, withPart, withShape } from "../../src/designForm";
import type { DesignPreview } from "../../src/designPreview";
import type { Part, PropDesign } from "../../src/props";
import { messageOf } from "./http";
import { RoomsApi } from "./roomsApi";

/** What each kind of prop looks like: the shapes it is drawn from, changed here and seen in 3D before saving. */
@Component({
  selector: "app-designs",
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .designs { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1rem; align-items: start; }
    .designs[hidden] { display: none; }
    @media (max-width: 60rem) { .designs { grid-template-columns: minmax(0, 1fr); } }
    canvas { width: 100%; height: 24rem; border: 2px solid var(--ink); border-radius: 0.6rem; touch-action: none; }
    .view { position: sticky; top: 0.5rem; }
    .part { display: flex; flex-wrap: wrap; gap: 0.4rem 0.8rem; align-items: center; margin-bottom: 0.5rem; }
    input[type="number"] { width: 6rem; }
  `,
  template: `
    <p><a routerLink="/rooms">&larr; All rooms</a></p>
    <h1>Prop designs</h1>
    <p class="quiet">A change here shows in every room that has the prop. It is kept until the file in the repository changes that design.</p>
    @if (message()) {
      <p class="message" role="status">{{ message() }}</p>
    }
    <section class="card actions">
      <label>Search <input type="search" [value]="search()" (input)="search.set(text($event))" /></label>
      <label>
        Prop
        <select aria-label="Prop" (change)="pick(text($event))">
          <option value="" [selected]="!design()">Choose one ({{ found().length }})</option>
          @for (kind of found(); track kind) {
            <option [value]="kind" [selected]="design()?.kind === kind">{{ kind }}</option>
          }
        </select>
      </label>
    </section>
    <div class="designs" [hidden]="!design()">
      <div class="view">
        <canvas #view aria-label="3D view of the prop design: drag to turn it"></canvas>
        <div class="actions">
          <button type="button" class="primary" [disabled]="busy() || !changed() || unread()" (click)="save()">Save</button>
          <button type="button" [disabled]="busy() || (!changed() && !unread())" (click)="undo()">Undo changes</button>
        </div>
      </div>
      @if (design(); as shown) {
        <div>
          <label>Size (the radius it fits in) <input type="number" step="0.05" min="0.1" [value]="shown.size" (change)="size($event)" /></label>
          @for (part of shown.parts; track $index) {
            <fieldset class="card part">
              <legend>Part {{ $index + 1 }}</legend>
              @if (part.shape === "model") {
                <span>model {{ part.model }}</span>
              } @else {
                <label>Shape
                  <select aria-label="Shape" (change)="shape($index, $event)">
                    @for (name of shapes; track name) {
                      <option [value]="name" [selected]="part.shape === name">{{ name }}</option>
                    }
                  </select>
                </label>
              }
              <label>Colour <input type="color" [value]="part.colour" (input)="set($index, 'colour', $event)" /></label>
              @for (field of fields(part); track field.name) {
                <label>{{ field.label }} <input type="number" step="0.05" [value]="field.value" (change)="set($index, field.name, $event)" /></label>
              }
              <button type="button" (click)="duplicate($index)">Copy</button>
              <button type="button" (click)="remove($index)">Remove</button>
            </fieldset>
          }
          <button type="button" (click)="add()">Add part</button>
          <details>
            <summary>Design as JSON (turns, outlines and growth are here)</summary>
            <textarea rows="18" spellcheck="false" aria-label="Design as JSON" [value]="json()" (change)="typed($event)"></textarea>
          </details>
        </div>
      }
    </div>
  `,
})
export class DesignsPage implements OnDestroy {
  private readonly api = inject(RoomsApi);
  private readonly view = viewChild.required<ElementRef<HTMLCanvasElement>>("view");
  protected readonly shapes = editableShapes;
  private readonly designs = signal<PropDesign[]>([]);
  protected readonly design = signal<PropDesign | null>(null);
  protected readonly search = signal("");
  protected readonly message = signal("");
  protected readonly busy = signal(false);
  /** Whether the JSON box holds text that isn't a design: saving would drop it. */
  protected readonly unread = signal(false);
  protected readonly found = computed(() => filterKinds(this.designs().map((entry) => entry.kind), this.search()));
  private readonly saved = computed(() => this.designs().find((entry) => entry.kind === this.design()?.kind));
  protected readonly changed = computed(() => {
    const [now, was] = [this.design(), this.saved()];
    return !!now && !!was && !sameDesign(now, was);
  });
  protected readonly json = computed(() => {
    const now = this.design();
    return now ? designText(now) : "";
  });
  private preview: Promise<DesignPreview> | undefined;
  private gone = false;

  constructor() {
    void this.load();
  }

  ngOnDestroy(): void {
    this.gone = true;
    void this.preview?.then((made) => made.dispose());
  }

  protected text = (event: Event): string => (event.target as HTMLInputElement | HTMLSelectElement).value;

  protected fields(part: Part): { name: PartField; label: string; value: number }[] {
    const sizes = part as { width?: number; height?: number; depth?: number; diameter?: number };
    const named: [PartField, string, number | undefined][] = [
      ["width", "Width", sizes.width], ["height", "Height", sizes.height], ["depth", "Depth", sizes.depth], ["diameter", "Diameter", sizes.diameter],
      ["x", "Across (x)", part.at[0]], ["y", "Up (y)", part.at[1]], ["z", "Back (z)", part.at[2]],
    ];
    return named.flatMap(([name, label, value]) => (value === undefined || value === null ? [] : [{ name, label, value }]));
  }

  protected pick(kind: string): void {
    const picked = this.designs().find((entry) => entry.kind === kind);
    this.message.set("");
    this.show(picked ? structuredClone(picked) : null);
  }

  protected size(event: Event): void {
    this.edit((now) => ({ ...now, size: Number(this.text(event)) }));
  }

  protected set(index: number, field: PartField, event: Event): void {
    this.edit((now) => withPart(now, index, field, this.text(event)));
  }

  protected shape(index: number, event: Event): void {
    this.edit((now) => withShape(now, index, this.text(event) as EditableShape));
  }

  protected add(): void {
    this.edit(addPart);
  }

  protected duplicate(index: number): void {
    this.edit((now) => duplicatePart(now, index));
  }

  protected remove(index: number): void {
    this.edit((now) => removePart(now, index));
  }

  protected typed(event: Event): void {
    const now = this.design();
    if (!now) return;
    const models = this.designs().flatMap((entry) => entry.parts.flatMap((part) => (part.shape === "model" ? [part.model] : [])));
    const read = designFrom(this.text(event), now.kind, models);
    this.unread.set("problem" in read);
    if ("problem" in read) {
      this.message.set(read.problem);
    } else {
      this.message.set("");
      this.show(read.design);
    }
  }

  protected undo(): void {
    this.pick(this.design()?.kind ?? "");
  }

  protected async save(): Promise<void> {
    const now = this.design();
    if (!now || this.unread()) return;
    this.busy.set(true);
    try {
      await this.api.saveDesign(now);
      await this.load();
      // The server's copy, so the box and the buttons show what is live.
      this.pick(now.kind);
      this.message.set(`${now.kind} is saved.`);
    } catch (error) {
      this.message.set(messageOf(error));
    } finally {
      this.busy.set(false);
    }
  }

  private edit(to: (now: PropDesign) => PropDesign): void {
    const now = this.design();
    if (now) this.show(to(now));
  }

  private show(design: PropDesign | null): void {
    this.unread.set(false);
    this.design.set(design);
    if (!design) return;
    // The 3D view (and Babylon) loads with the first design picked, not with the admin page.
    this.preview ??= import("../../src/designPreview").then(({ designPreview }) => designPreview(this.view().nativeElement));
    void this.preview.then((made) => {
      const latest = this.design();
      // After a frame, so a canvas shown just now has its size.
      if (latest && !this.gone) requestAnimationFrame(() => made.draw(latest));
    }).catch((error: unknown) => this.message.set(`The 3D view can't be shown: ${messageOf(error)}`));
  }

  private async load(): Promise<void> {
    try {
      this.designs.set(await this.api.designs());
    } catch (error) {
      this.message.set(messageOf(error));
    }
  }
}
