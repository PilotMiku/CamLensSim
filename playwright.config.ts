import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  // Each browser owns a full BVH and HDR path-tracing buffers; share the GPU serially.
  workers: 1,
  // Hosted CI runners render WebGL through SwiftShader, where the first
  // shader-compiling frame can take well over 15 seconds. Give readiness
  // assertions and the heaviest path-tracing specs enough headroom there.
  timeout: process.env.CI ? 300_000 : 45_000,
  expect: { timeout: process.env.CI ? 60_000 : 15_000 },
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Hosted Linux runners have no hardware GPU. Exercise the actual WebGL2
    // shaders through ANGLE/SwiftShader rather than silently using the fallback UI.
    launchOptions: process.env.CI ? {
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    } : undefined,
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 1100 },
        channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
      },
    },
    {
      name: 'mobile',
      use: {
        ...devices['iPhone 13'],
        defaultBrowserType: 'chromium',
        channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
      },
    },
  ],
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
  },
});
