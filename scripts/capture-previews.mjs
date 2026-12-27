// Capture the simulator itself, without the viewfinder overlay. Start Vite
// before running this script. The optional output folder is useful for review.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'public/scenes';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1800, height: 1260 } });
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: `
    .image-frame { width: 1200px !important; max-width: none !important; }
    .image-frame > :not(.canvas-host) { display: none !important; }
    .image-frame.thumbnail { transform: scale(.3); }
  ` });
  const frame = page.getByTestId('image-frame');
  const ready = page.locator('[data-testid="canvas-host"][data-status="ready"]');
  const render = async () => {
    await ready.waitFor({ timeout: 60000 });
    await page.waitForTimeout(2000);
  };
  await render();
  await page.getByLabel('渲染质量').selectOption('fine');
  for (const scene of ['indoor', 'outdoor', 'animal', 'portrait']) {
    await page.getByLabel('选择场景').selectOption(scene);
    await render();
    if (scene === 'animal') {
      await page.getByLabel('镜头预设').selectOption('prime-135');
      await render();
    }
    if (scene === 'portrait') {
      await page.getByLabel('选择人物').selectOption('aerith');
      await page.getByLabel('选择姿势').selectOption('lookBack');
      await page.locator('[data-character="aerith"][data-stance="lookBack"][data-status="ready"]').waitFor();
      await page.getByLabel('镜头预设').selectOption('prime-85');
      await page.getByRole('group', { name: '人像构图' }).getByRole('button', { name: '特写' }).click();
      await render();
      await page.getByLabel('镜头预设').selectOption('prime-50');
      await render();
      await ready.screenshot({ path: process.argv[2] ? out + '/reference.png' : '预览/室外人像.png' });
      await page.getByLabel('镜头预设').selectOption('prime-85');
      await render();
    }
    await frame.evaluate(e => e.classList.add('thumbnail'));
    await ready.screenshot({ path: out + '/' + scene + '.jpg', quality: 94 });
    await frame.evaluate(e => e.classList.remove('thumbnail'));
    console.log('Captured', scene);
  }
} finally {
  await browser.close();
}
