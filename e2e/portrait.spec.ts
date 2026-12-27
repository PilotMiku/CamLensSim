import { expect, test } from './fixtures';

test.use({ renderWidth: 240 });

test('switches portrait subjects and poses without resetting the lens or camera', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const picker = page.getByLabel('选择人物');
  const pose = page.getByLabel('选择姿势');
  const host = page.getByTestId('canvas-host');
  await expect(picker).toHaveCount(0);
  const strip = page.getByRole('navigation', { name: '场景快选' });
  const thumbs = strip.locator('img');
  await expect(thumbs).toHaveCount(4);
  await expect.poll(() => thumbs.evaluateAll((images: HTMLImageElement[]) =>
    images.every(img => img.complete && img.naturalWidth > 0))).toBe(true);
  await strip.getByRole('button', { name: '切换到室外人像' }).click();
  await expect(host).toHaveAttribute('data-status', 'ready', { timeout: 30000 });
  await page.getByLabel('镜头预设').selectOption('prime-85');
  const position = await page.getByTestId('camera-pose').textContent();
  const ids = await picker.locator('option').evaluateAll(options => options.map(o => (o as HTMLOptionElement).value));
  expect(ids).toEqual(['aerith', 'aerith-sunny', 'tifa', 'miku', 'furina', 'jahoda', 'cartethyia', 'phoebe', 'phrolova', 'lynae', 'denia', 'chisa', 'summer', 'elysia', 'maid']);
  await expect(host).toHaveAttribute('data-character', ids[0]);
  await expect(picker).toHaveValue('aerith');
  await expect(picker.locator('option:checked')).toHaveText('爱丽丝 · 常态');
  await page.getByRole('button', { name: '查看场景参考图' }).click();
  const reference = page.getByRole('dialog', { name: '室外人像' });
  await expect(reference).toContainText('常态爱丽丝');
  await expect.poll(() => reference.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await reference.getByRole('button', { name: '关闭参考图' }).click();
  for (const id of ids) {
    await picker.selectOption(id);
    await expect(pose.locator('option[value="open"]')).toHaveCount(1);
    await pose.selectOption('tilt');
    await pose.selectOption('lookBack');
    await expect(host).toHaveAttribute('data-character', id);
    await expect(host).toHaveAttribute('data-stance', 'lookBack');
    await expect(page.getByLabel('镜头预设')).toHaveValue('prime-85');
    expect(await page.getByTestId('camera-pose').textContent()).toBe(position);
    await page.getByRole('button', { name: '眼部对焦', exact: true }).click();
    if (['aerith', 'aerith-sunny', 'tifa'].includes(id)) await expect(page.locator('.focus-point')).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(1);
  }
  const camera = page.getByTestId('camera-pose');
  const framing = page.getByRole('group', { name: '人像构图' });
  const positions: number[] = [];
  for (const label of ['全身', '半身', '特写']) {
    const previousZ = await camera.getAttribute('data-z');
    await framing.getByRole('button', { name: label, exact: true }).click();
    await expect(camera).not.toHaveAttribute('data-z', previousZ!);
    const cameraZ = Number(await camera.getAttribute('data-z'));
    positions.push(cameraZ);
    await page.getByRole('button', { name: '眼部对焦', exact: true }).click();
    await expect(page.locator('.focus-point')).toBeVisible();
    await expect(page.getByLabel('镜头预设')).toHaveValue('prime-85');
  }
  expect(positions[0]).toBeGreaterThan(positions[1]);
  expect(positions[1]).toBeGreaterThan(positions[2]);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.getByLabel('选择场景').selectOption('indoor');
  await expect(pose).toHaveCount(0);
  await expect(host).toHaveAttribute('data-status', 'ready');
  expect(errors).toEqual([]);
});

test('loads the imported Eurasian robin and plumage on the woodland perch', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('选择场景').selectOption('animal');
  await expect(page.getByTestId('canvas-host')).toHaveAttribute('data-status', 'ready', { timeout: 30000 });
  const bird = await page.evaluate(() => {
    const engine = (window as unknown as { __engine: { world: { scene: import('three').Scene } } }).__engine;
    const mesh = engine.world.scene.getObjectByName('eurasian-robin') as
      import('three').Mesh<import('three').BufferGeometry, import('three').MeshPhysicalMaterial[]> | undefined;
    return {
      parent: mesh?.parent?.name,
      barbs: mesh?.material.some(m => m.vertexColors && m.alphaTest > 0 && m.normalMap && m.map
        && m.normalMap.image.width === m.map.image.width) && !!mesh.geometry.attributes.color,
      textured: mesh?.material.every(material => material.map?.image?.width > 0),
    };
  });
  expect(bird).toEqual({ parent: 'life-size-robin', textured: true, barbs: true });
});
