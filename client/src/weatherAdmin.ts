// What the admin app's weather page says and asks (client/admin/app/weatherPage.ts, the server's /api/admin/weather): the
// season the admins hold, every world's weather, and what may be started in each. Pure, so it is tested without Angular.
import type { Climate, WeatherKind, WeatherView } from "./weather";

/** What the admins hold the season at (the server's SeasonOverride). */
export type SeasonHolding = "Automatic" | "Winter" | "NotWinter";

/** The server's weather overview. */
export interface WeatherOverview {
  holding: SeasonHolding;
  winter: boolean;
  timeZone: string;
  worlds: { id: string; name: string; weather: WeatherView }[];
}

/** The season's choices, as the page's buttons say them. */
export const seasonChoices: readonly { holding: SeasonHolding; label: string }[] = [
  { holding: "Automatic", label: "By the calendar" },
  { holding: "Winter", label: "Always winter" },
  { holding: "NotWinter", label: "Never winter" },
];

/** The weather an admin may start, as the page's buttons say them. */
export const weatherChoices: readonly { kind: WeatherKind; label: string }[] = [
  { kind: "clear", label: "Clear skies" },
  { kind: "rain", label: "Start a shower" },
  { kind: "storm", label: "Start a storm" },
  { kind: "snow", label: "Start snowfall" },
];

/**
 * Whether <kind> may be started in a world with <weather>, in the season: snow in winter only, showers and storms outside
 * it, and nothing where the weather never changes.
 */
export function mayStart(kind: WeatherKind, winter: boolean, weather?: WeatherView): boolean {
  if (weather?.climate) return false;
  if (kind === "snow") return winter;
  return kind === "clear" || !winter;
}

/** The season in a sentence: what it is now, and why. */
export function seasonLine(overview: Pick<WeatherOverview, "holding" | "winter" | "timeZone">): string {
  const now = overview.winter ? "It is winter" : "It is not winter";
  if (overview.holding === "Automatic") return `${now}, by the calendar (December 1 to the end of February, ${overview.timeZone}).`;
  return `${now}: held so by an admin, whatever the date.`;
}

const names: Readonly<Record<WeatherKind, string>> = { clear: "clear skies", rain: "a shower", storm: "a thunderstorm", snow: "snowfall" };

const lasting: Readonly<Record<Climate, string>> = { sunny: "always summer, under clear skies", rainy: "always summer, always raining" };

/** A world's weather in words: what, and until when (in the admin's own time, <locale> and zone). */
export function weatherLine(weather: WeatherView, locale?: string, timeZone?: string): string {
  if (weather.climate) return lasting[weather.climate];
  const until = new Date(weather.until).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", timeZone });
  return `${names[weather.kind]} until ${until}`;
}
