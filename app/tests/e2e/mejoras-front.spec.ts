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
  test.describe.configure({ timeout: 60000 });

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
    await expect(page.getByText(/NIVEL:/i)).toHaveCount(0);
    await page.getByRole('link', { name: /Volver al inicio de Comando Estelar/i }).click();
    await expect(page.getByText(/NIVEL:/i)).toContainText(/galaxia/i);

    // 4) Desde nivel Planeta dentro de la Galaxia -> logo vuelve a Galaxia
    const planetChip = page.locator('[data-planet-chip="true"]').first();
    await expect(planetChip).toBeVisible({ timeout: 15000 });
    await planetChip.click();
    await expect(page.getByText(/NIVEL:/i)).toContainText(/planeta/i);

    await page.getByRole('link', { name: /Volver al inicio de Comando Estelar/i }).click();
    await expect(page.getByText(/NIVEL:/i)).toContainText(/galaxia/i);
    await expect(page.locator('[data-sector-hud-bar="true"]')).toHaveCount(0);
  });

  test('2 · En vista Galaxia los sectores siguen visibles sin barra flotante invasiva y con selector integrado', async ({ page }) => {
    await page.goto('/?demo=true');
    await expect(page.locator('[data-planet-chip="true"]').first()).toBeVisible({ timeout: 15000 });

    // No debe existir la barra flotante separada del header sobre el canvas 3D
    await expect(page.locator('[data-sector-hud-bar="true"]')).toHaveCount(0);

    // El selector Área en la barra superior agrupa sectores con su conteo
    const areaSelect = page.locator('[data-filtro-area-select="true"]');
    await expect(areaSelect).toBeVisible();
    const areaOptions = await areaSelect.locator('option').allTextContents();
    expect(areaOptions.length).toBeGreaterThan(1);
    expect(areaOptions[0]).toMatch(/Área \(\d+\)/);

    // Los labels 3D de sector son visibles y el indicador de sector activo aparece en la barra inferior
    const sector3DLabels = page.locator('[data-sector-label="true"]');
    expect(await sector3DLabels.count()).toBeGreaterThan(0);
    const sectorActivoBar = page.locator('[data-sector-activo-bar="true"]');
    await expect(sectorActivoBar).toBeVisible();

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

    // Tras hacer zoom-in, los sectores 3D y el indicador compacto de sector activo siguen visibles y clickeables
    await expect(sectorActivoBar).toBeVisible();
    await sectorActivoBar.click();
    await expect(sectorActivoBar).toBeVisible();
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
    await expect(planetCard).toBeVisible({ timeout: 15000 });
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

  test('4 · Continuidad de proyecto entre Galaxia, Tarjetas, Tabla y Ficha completa (ida y vuelta)', async ({ page }) => {
    await page.goto('/?demo=true');
    await page.waitForTimeout(500);

    // 1) Entrar a un planeta en la Galaxia
    const planetChip = page.locator('[data-planet-chip="true"]').first();
    await expect(planetChip).toBeVisible({ timeout: 15000 });
    await planetChip.click();
    await expect(page.getByText(/NIVEL:/i)).toContainText(/planeta/i);

    const hudCard = page.locator('#planet-hud-card-container');
    await expect(hudCard).toBeVisible();
    const tituloProyecto = (await hudCard.locator('h2').innerText()).trim();
    expect(tituloProyecto.length).toBeGreaterThan(2);

    // Verificar que los controles de zoom NO se montan encima del HUD del planeta
    const zoomControls = page.locator('[data-planet-zoom-controls="true"]');
    await expect(zoomControls).toBeVisible();
    const hudBox = await hudCard.boundingBox();
    const zoomBox = await zoomControls.boundingBox();
    expect(hudBox).not.toBeNull();
    expect(zoomBox).not.toBeNull();
    if (hudBox && zoomBox) {
      const overlaps = !(
        zoomBox.x + zoomBox.width <= hudBox.x ||
        zoomBox.x >= hudBox.x + hudBox.width ||
        zoomBox.y + zoomBox.height <= hudBox.y ||
        zoomBox.y >= hudBox.y + hudBox.height
      );
      expect(overlaps).toBe(false);
    }

    // 2) Cambiar a Tarjetas -> mantiene el proyecto activo resaltado y con banner
    await page.getByTitle('Vista Lista').click();
    const focoBanner = page.locator('[data-proyecto-foco-banner="true"]');
    await expect(focoBanner).toBeVisible();
    await expect(focoBanner).toContainText(tituloProyecto);
    await expect(page.locator('[data-proyecto-activo="true"]')).toHaveCount(1);

    // 3) Cambiar a Tabla -> sigue marcando el mismo proyecto
    await page.getByTitle('Vista Tabla').click();
    await expect(focoBanner).toBeVisible();
    await expect(page.locator('tr[data-proyecto-activo="true"]')).toHaveCount(1);

    // 4) Volver a Galaxia -> regresa directo al planeta de ese mismo proyecto
    await page.getByTitle('Vista Galaxia 3D').click();
    await expect(page.getByText(/NIVEL:/i)).toContainText(/planeta/i);
    await expect(page.locator('#planet-hud-card-container h2')).toContainText(tituloProyecto);

    // 5) Clic en el título/resumen del HUD -> navega directo a la Ficha completa (/proyectos/:id)
    await page.locator('[data-hud-open-detail="true"]').click();
    await expect(page).toHaveURL(/\/proyectos\//);
    await expect(page.locator('h1')).toContainText(tituloProyecto);

    // 6) Viceversa: botón "Ver en Galaxia" desde la Ficha completa -> lleva directo al planeta en Galaxia
    await page.locator('[data-ver-en-galaxia="true"]').click();
    await expect(page).toHaveURL(/vista=galaxia/);
    await expect(page.getByText(/NIVEL:/i)).toContainText(/planeta/i);
    await expect(page.locator('#planet-hud-card-container h2')).toContainText(tituloProyecto);
  });

  test('5 · Responsividad en móvil (390x844): sin desborde horizontal, menú móvil y HUD legible', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?demo=true');
    await page.waitForTimeout(500);

    // Sin overflow horizontal en vista Galaxia móvil
    const overflowGalaxia = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2
    );
    expect(overflowGalaxia).toBe(true);

    // Menú móvil abre y muestra navegación
    const btnMenu = page.getByRole('button', { name: /Abrir menú de navegación/i });
    await expect(btnMenu).toBeVisible();
    await btnMenu.click();
    await expect(page.getByRole('link', { name: 'Encuesta' })).toBeVisible();
    await page.getByRole('button', { name: /Cerrar menú/i }).click();

    // Ficha completa en móvil sin desborde horizontal y con botón Ver en Galaxia visible
    await page.goto('/proyectos/proy-1?demo=true');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-ver-en-galaxia="true"]')).toBeVisible();
    const overflowDetalle = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2
    );
    expect(overflowDetalle).toBe(true);
  });

  test('6 · Ficha de proyecto ejecutiva: tipografía Inter, sin jerga técnica ni cajas vacías "Sin dato en Notion"', async ({ page }) => {
    await page.goto('/proyectos/proy-1?demo=true');
    await expect(page.locator('h1')).toBeVisible();

    // Tipografía base Inter aplicada en body
    const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(bodyFont.toLowerCase()).toContain('inter');

    // Secciones ejecutivas limpias y sin jerga técnica
    await expect(page.getByRole('heading', { name: /Avance por etapas/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Historial de cambios/i })).toBeVisible();
    await expect(page.getByText(/¿Cómo se calculó la fecha estimada\?/i)).toBeVisible();

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('Sin dato en Notion');
    expect(bodyText).not.toContain('EVENTO_CAMBIO');
    expect(bodyText).not.toContain('Panel de Estadísticas Tácticas');
    expect(bodyText).not.toContain('N3 · Detalle completo');
  });

  test('7 · Administración de Usuarios: formulario @prontopaga.com, validación de dominio, selector de áreas y filtros', async ({ page }) => {
    await page.goto('/admin?tab=usuarios&demo=true');
    const panel = page.locator('[data-admin-usuarios-panel="true"]');
    await expect(panel).toBeVisible();

    // Controles de búsqueda y filtros (rol, área y estado) disponibles
    await expect(page.locator('[data-admin-usuarios-buscar="true"]')).toBeVisible();
    await expect(page.locator('[data-admin-usuarios-filtro-rol="true"]')).toBeVisible();
    await expect(page.locator('[data-admin-usuarios-filtro-area="true"]')).toBeVisible();
    await expect(page.locator('[data-admin-usuarios-filtro-estado="true"]')).toBeVisible();

    // Validación estricta de dominio corporativo @prontopaga.com
    await page.locator('[data-input-usuario-email="true"]').fill('externo@gmail.com');
    await page.locator('[data-input-usuario-nombre="true"]').fill('Externo Prueba');
    await page.locator('[data-btn-guardar-usuario="true"]').click();
    await expect(panel).toContainText(/@prontopaga\.com/i);
  });
});
