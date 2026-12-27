import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = '/tmp/camlens-shots';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  const ready = page.locator('[data-testid="canvas-host"][data-status="ready"]');
  await ready.waitFor({ timeout: 60000 });
  await page.getByLabel('选择场景').selectOption('portrait');
  await ready.waitFor({ timeout: 60000 });
  if (process.argv[2]) {
    await page.getByLabel('选择人物').selectOption(process.argv[2]);
    await ready.waitFor({ timeout: 60000 });
  }
  await page.getByLabel('镜头预设').selectOption('prime-85');
  await page.getByRole('group', { name: '人像构图' }).getByRole('button', { name: '特写' }).click();
  // Imported actors share geometry across many surfaces. Hide hair draw
  // groups only, leaving the face and eyes on the same skinned mesh visible.
  const hidden = await page.evaluate(() => {
    const model = window.__engine.world.scene.getObjectByName('outdoor-portrait-model');
    const parts = new Set();
    model.traverse(o => {
      if (!o.isMesh) return;
      for (const mat of [o.material].flat()) {
        if (mat.userData.surface !== 'hair') continue;
        mat.visible = false;
        parts.add(mat);
      }
    });
    return parts.size;
  });
  if (!hidden) throw new Error('No hair materials found');
  await page.getByLabel('渲染质量').selectOption('fine');
  await page.waitForTimeout(2000);
  await page.getByTestId('image-frame').screenshot({ path: out + '/portrait-nohair.png' });
  console.log('Captured portrait with', hidden, 'hair materials hidden');
} finally {
  await browser.close();
}
