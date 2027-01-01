import { defineConfig, devices } from "@playwright/test";

const suite = process.env.E2E_SUITE;
const layout = "**/layout.spec.ts";
const accessibility = "**/a11y.spec.ts";
const world = "**/publishedWorld.spec.ts";
// These need the draft rooms published, and are short: one runner does.
const dojos = ["**/elementDojos.spec.ts", "**/lane.spec.ts", "**/phoneMemory.spec.ts"];

// The game must already be running at E2E_BASE_URL (CI runs the Docker image against PostgreSQL; locally, run the
// server and point this at it).
export default defineConfig({
  testDir: "tests",
  testMatch: { layout, accessibility, world, "world-rooms": world, "world-play": world, dojos }[suite ?? ""],
  // The tour that pictures every room takes longer than all that is played there: each of its two halves, and the rest,
  // has a runner, and publishes the rooms first.
  grep: { world: /@publish|@tour-outdoors/, "world-rooms": /@publish|@tour-rooms/ }[suite ?? ""],
  grepInvert: suite === "world-play" ? /@tour/ : undefined,
  testIgnore: suite === "gameplay" ? [layout, accessibility, world, ...dojos] : undefined,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // Shard layout by individual case, with a single browser worker on each isolated runner.
  fullyParallel: suite !== undefined,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
        // WebGL without a GPU: SwiftShader, Chromium's software renderer.
        launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
      },
    },
  ],
});
