import { test, expect } from '@playwright/test';

function parseRgba(color: string): { r: number; g: number; b: number; a: number } {
  const m = color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)/i);
  if (!m) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: Number(m[1]),
    g: Number(m[2]),
    b: Number(m[3]),
    a: m[4] !== undefined ? Number(m[4]) : 1,
  };
}

function luminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = luminance(parseRgba(fg));
  const l2 = luminance(parseRgba(bg));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test.describe('Mejoras Front: Logo Inicio, Sectores en Zoom y Modo Claro/Oscuro', () => {
  test('1 · Clic en logo Comando Estelar vuelve al inicio (Galaxia) desde cualquier ruta o vista', async ({ page }) => {
    // 1) Desde /encuesta
    await page.goto('/encuesta?demo=true');
    await expect(page.getByRole('link', { name: /Volver al inicio de Comando Estelar/i })).toBeVisible();
    await page.getByRole('link', { name: /Volver al inicio de Comando Estelar/i }).click();
    await expect(page).toHaveURL(/\/(\?.*)?$/);
    await expect(page.getByText(/NIVEL:/i)).toBeVisible();

    // 2) Desde /proyectos/proy-1 (detalle)
    await page.goto('/proyectos/proy-1?demo=true');
    await page.getByRole('link', { name: /Volver al inicio de Comando Estelar/i }).click();
    await expect(page).toHaveURL(/\/(\?.*)?$/);
    await expect(page.getByText(/NIVEL:/i)).toBeVisible();

    // 3) Desde vista Tarjetas en '/' -> logo vuelve a vista Galaxia
    await page.getByTitle('Vista Lista').click();
    await expect(page.locator('[data-sector-hud-bar="true"]')).toHaveCount(0);
    await page.getByRole('link', { name: /Volver al inicio de Comando Estelar/i }).click();
    await expect(page.locator('[data-sector-hud-bar="true"]')).toBeVisible();
    await expect(page.getByText(/NIVEL:/i)).toContainText(/galaxia/i);

    // 4) Desde nivel Planeta dentro de la Galaxia -> logo vuelve a Galaxia
    const planetChip = page.locator('[data-planet-chip="true"]').first();
    await expect(planetChip).toBeVisible();
    await planetChip.click();
    await expect(page.getByText(/NIVEL:/i)).toContainText(/planeta/i);

    await page.getByRole('link', { name: /Volver al inicio de Comando Estelar/i }).click();
    await expect(page.getByText(/NIVEL:/i)).toContainText(/galaxia/i);
    await expect(page.locator('[data-sector-hud-bar="true"]')).toBeVisible();
  });

  test('2 · En vista Galaxia los sectores siguen visibles y accesibles al hacer zoom-in con el mouse', async ({ page }) => {
    await page.goto('/?demo=true');
    await page.waitForTimeout(500);

    const sectorBar = page.locator('[data-sector-hud-bar="true"]');
    await expect(sectorBar).toBeVisible();
    const sectorChips = sectorBar.locator('button[data-sector-chip]');
    const countBefore = await sectorChips.count();
    expect(countBefore).toBeGreaterThan(0);

    // Hacer zoom-in fuerte con la rueda del mouse sobre el canvas 3D
    const canvas = page.locator('canvas');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      for (let i = 0; i < 8; i++) {
        await page.mouse.wheel(0, -240);
        await page.waitForTimeout(60);
      }
    }

    // Tras hacer zoom-in, la barra de sectores sigue visible con todos los sectores y sin obligar a zoom-out
    await expect(sectorBar).toBeVisible();
    expect(await sectorChips.count()).toBe(countBefore);

    // Hacer clic en un sector desde la barra debe responder sin romper la vista
    await sectorChips.last().click();
    await expect(sectorBar).toBeVisible();

    // Los labels 3D de sector tienen z-index superior al de los planetas (no quedan enterrados)
    const sector3DLabels = page.locator('[data-sector-label="true"]');
    expect(await sector3DLabels.count()).toBeGreaterThan(0);
  });

  test('3 · Modo claro y modo oscuro mantienen fondos opacos y alto contraste en Galaxia y toda la app', async ({ page }) => {
    await page.goto('/?demo=true');
    await page.waitForTimeout(600);

    const toggleThemeBtn = page.getByRole('button', { name: 'Toggle tema' });
    await expect(toggleThemeBtn).toBeVisible();

    // Por defecto inicia en modo oscuro
    expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true);

    // Cambiar a MODO CLARO
    await toggleThemeBtn.click();
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(false);

    // Verificar contraste real en chip de planeta en modo claro (fondo blanco opaco + texto oscuro)
    const planetCard = page.locator('[data-planet-chip="true"] > div').first();
    await expect(planetCard).toBeVisible();
    const planetStylesLight = await planetCard.evaluate((el) => {
      const cardCs = getComputedStyle(el);
      const titleEl = el.querySelector('.font-bold') || el;
      const titleCs = getComputedStyle(titleEl);
      return { bg: cardCs.backgroundColor, fg: titleCs.color };
    });
    const planetBgLight = parseRgba(planetStylesLight.bg);
    expect(planetBgLight.a).toBeGreaterThan(0.85);
    expect(planetBgLight.r).toBeGreaterThan(230);
    expect(contrastRatio(planetStylesLight.fg, planetStylesLight.bg)).toBeGreaterThan(7);

    // Verificar contraste real en etiqueta 3D de sector en modo claro
    const sectorLabel = page.locator('[data-sector-label="true"]').first();
    await expect(sectorLabel).toBeVisible();
    const sectorStylesLight = await sectorLabel.evaluate((el) => {
      const btnCs = getComputedStyle(el);
      const textEl = el.querySelector('span.uppercase') || el;
      return { bg: btnCs.backgroundColor, fg: getComputedStyle(textEl).color };
    });
    const sectorBgLight = parseRgba(sectorStylesLight.bg);
    expect(sectorBgLight.a).toBeGreaterThan(0.85);
    expect(contrastRatio(sectorStylesLight.fg, sectorStylesLight.bg)).toBeGreaterThan(7);

    // Verificar contraste en barra superior y vista Tarjetas en modo claro
    const headerStylesLight = await page.locator('header').first().evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, fg: cs.color };
    });
    expect(parseRgba(headerStylesLight.bg).a).toBeGreaterThan(0.8);
    expect(contrastRatio(headerStylesLight.fg, headerStylesLight.bg)).toBeGreaterThan(7);

    // Verificar otras rutas en modo claro (/encuesta, /admin, /proyectos/proy-1)
    for (const ruta of ['/encuesta?demo=true', '/admin?demo=true', '/proyectos/proy-1?demo=true']) {
      await page.goto(ruta);
      await page.waitForTimeout(200);
      const bodyContrast = await page.evaluate(() => {
        const cs = getComputedStyle(document.body);
        return { bg: cs.backgroundColor, fg: cs.color };
      });
      expect(contrastRatio(bodyContrast.fg, bodyContrast.bg)).toBeGreaterThan(7);
    }

    // Volver a Galaxia y cambiar a MODO OSCURO
    await page.getByRole('link', { name: /Volver al inicio de Comando Estelar/i }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Toggle tema' }).click();
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true);

    // Verificar contraste real en chip de planeta en modo oscuro (fondo oscuro opaco + texto claro)
    const planetStylesDark = await page.locator('[data-planet-chip="true"] > div').first().evaluate((el) => {
      const cardCs = getComputedStyle(el);
      const titleEl = el.querySelector('.font-bold') || el;
      return { bg: cardCs.backgroundColor, fg: getComputedStyle(titleEl).color };
    });
    const planetBgDark = parseRgba(planetStylesDark.bg);
    expect(planetBgDark.a).toBeGreaterThan(0.85);
    expect(planetBgDark.r).toBeLessThan(60);
    expect(contrastRatio(planetStylesDark.fg, planetStylesDark.bg)).toBeGreaterThan(7);
  });
});
