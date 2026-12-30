// Lighthouse CI (lhci autorun), run by the e2e job against the running game: the mobile settings (Lighthouse's
// default: a mid-range phone on a slow 4G network) or the desktop ones (LIGHTHOUSE_PRESET=desktop), signed out (the
// sign-in screen) or signed in (LIGHTHOUSE_COOKIE: a guest's cookie, so the world list). Accessibility, best practices
// and SEO must score 100; performance 98 on desktop and 80 on mobile.
const desktop = process.env.LIGHTHOUSE_PRESET === "desktop";
const base = process.env.E2E_BASE_URL ?? "http://localhost:8080";
const cookie = process.env.LIGHTHOUSE_COOKIE;

module.exports = {
  ci: {
    collect: {
      url: [`${base}/`],
      numberOfRuns: 1,
      settings: {
        ...(desktop ? { preset: "desktop" } : {}),
        ...(cookie ? { extraHeaders: JSON.stringify({ Cookie: cookie }) } : {}),
        // Neither page draws in 3D. With software WebGL on, as the e2e tests have it, the page waits up to 0.3 s for the
        // browser's own drawing thread on a slow runner, which counted against the score.
        chromeFlags: "--headless=new --no-sandbox --disable-gpu",
      },
    },
    assert: {
      assertions: {
        "categories:performance": ["error", { minScore: desktop ? 0.98 : 0.8 }],
        "categories:accessibility": ["error", { minScore: 1 }],
        "categories:best-practices": ["error", { minScore: 1 }],
        "categories:seo": ["error", { minScore: 1 }],
      },
    },
    // Kept as files, which CI uploads with the run: not at public links, as a signed-in run's settings carry the cookie.
    upload: { target: "filesystem", outputDir: `lighthouse/${desktop ? "desktop" : "mobile"}-${cookie ? "signed-in" : "signed-out"}` },
  },
};
