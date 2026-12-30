import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { mayStart, seasonChoices, seasonLine, weatherChoices, weatherLine, type SeasonHolding, type WeatherOverview } from "../../src/weatherAdmin";
import type { WeatherKind } from "../../src/weather";
import { messageOf, request } from "./http";

/** The season the admins hold the game at, and weather to start in a world now, to see it. */
@Component({
  selector: "app-weather",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Weather</h1>
    <p class="quiet">Every world has its own weather, the same for every cat in it. In winter snow lies outdoors and cats throw snowballs. Sunny and Rainy keep their summer and their one weather, whatever is set here.</p>
    @if (message()) {
      <p class="message" role="status">{{ message() }}</p>
    }
    @if (overview(); as now) {
      <div class="stack">
      <section class="card">
        <h2>Season</h2>
        <p>{{ season(now) }}</p>
        <div class="actions" role="group" aria-label="Season">
          @for (choice of seasons; track choice.holding) {
            <button type="button" [class.primary]="now.holding === choice.holding" [attr.aria-pressed]="now.holding === choice.holding"
              [disabled]="busy()" (click)="hold(choice.holding)">{{ choice.label }}</button>
          }
        </div>
      </section>
      <section class="card">
        <h2>Weather now</h2>
        <p class="quiet">Start weather in a world to see it: it lasts as long as such weather does, then the world's own goes on.</p>
        @for (world of now.worlds; track world.id) {
          <div class="group">
            <strong>{{ world.name }}: {{ line(world.weather) }}</strong>
            @for (choice of kinds; track choice.kind) {
              @if (allowed(choice.kind, now.winter, world.weather)) {
                <button type="button" [disabled]="busy()" [attr.aria-label]="choice.label + ' in ' + world.name" (click)="begin(world.id, choice.kind)">{{ choice.label }}</button>
              }
            }
          </div>
        }
      </section>
      </div>
    }
  `,
})
export class WeatherPage {
  protected readonly overview = signal<WeatherOverview | null>(null);
  protected readonly message = signal("");
  protected readonly busy = signal(false);
  protected readonly seasons = seasonChoices;
  protected readonly kinds = weatherChoices;
  protected readonly season = seasonLine;
  protected readonly allowed = mayStart;
  protected readonly line = (weather: WeatherOverview["worlds"][number]["weather"]) => weatherLine(weather);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    await this.act(async () => this.overview.set(await request<WeatherOverview>("GET", "/api/admin/weather")));
  }

  protected async hold(holding: SeasonHolding): Promise<void> {
    await this.act(async () => {
      this.overview.set(await request<WeatherOverview>("PUT", "/api/admin/weather/season", { holding }));
      this.message.set("Saved: every world with seasons follows it now.");
    });
  }

  protected async begin(worldId: string, kind: WeatherKind): Promise<void> {
    await this.act(async () => {
      await request("POST", `/api/admin/weather/worlds/${encodeURIComponent(worldId)}/begin`, { kind });
      this.overview.set(await request<WeatherOverview>("GET", "/api/admin/weather"));
    });
  }

  private async act(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.message.set("");
    try {
      await work();
    } catch (error) {
      this.message.set(messageOf(error));
    } finally {
      this.busy.set(false);
    }
  }
}
