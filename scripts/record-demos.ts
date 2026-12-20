import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { createDbConnection, initSchema } from '../src/db/client.js';
import { seedOrinocoDatabase } from '../src/db/seed-data.js';
import { OpenAiQuoteExtractor } from '../src/llm/extractor.js';
import { buildServer } from '../src/server/app.js';
import { TriageService } from '../src/services/triage.service.js';

const API_PORT = 3011;
const WEB_PORT = 5183;
const BASE_URL = `http://127.0.0.1:${WEB_PORT}`;
const DEMO_DB_PATH = path.resolve(process.cwd(), 'data/orinoco_demo_video.db');
const OUT_DIR = path.resolve(process.cwd(), 'docs/demos');
const TMP_DIR = path.resolve(process.cwd(), 'data/demo_video_tmp');

async function waitForUrl(url: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function pause(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

function convertToMp4(webmPath: string, mp4Path: string): void {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      webmPath,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '26',
      '-preset',
      'medium',
      '-movflags',
      '+faststart',
      mp4Path,
    ],
    { stdio: 'ignore' },
  );
}

async function recordScenario(
  browser: Browser,
  filename: string,
  run: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    recordVideo: {
      dir: TMP_DIR,
      size: { width: 1280, height: 800 },
    },
  });

  const page = await context.newPage();
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await pause(700);

  await run(page);
  await pause(1000);

  const video = page.video();
  await context.close();
  if (!video) throw new Error(`No video recorded for ${filename}`);
  const webmPath = await video.path();
  const mp4Path = path.join(OUT_DIR, filename);
  convertToMp4(webmPath, mp4Path);
  console.log(`Saved ${path.relative(process.cwd(), mp4Path)}`);
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(TMP_DIR, { recursive: true });

  const { client, db } = createDbConnection(`file:${DEMO_DB_PATH}`);
  await initSchema(client);
  await seedOrinocoDatabase(db);

  const extractor = new OpenAiQuoteExtractor();
  const service = new TriageService(db, extractor);
  const app = buildServer(service);
  await app.listen({ port: API_PORT, host: '127.0.0.1' });

  let viteProc: ChildProcess | null = null;
  let browser: Browser | null = null;

  try {
    viteProc = spawn(
      'pnpm',
      ['exec', 'vite', '--port', String(WEB_PORT), '--strictPort', '--host', '127.0.0.1'],
      {
        env: { ...process.env, API_TARGET: `http://127.0.0.1:${API_PORT}` },
        stdio: 'ignore',
      },
    );
    await waitForUrl(BASE_URL);

    browser = await chromium.launch({ headless: true });

    // 1. Matriz en 3 bandas + Inspector de evidencia fuente
    await recordScenario(browser, '01-matriz-y-evidencia-fuente.mp4', async (page) => {
      await pause(1200);
      // Scroll slightly to show all 3 bands (Comparables, Aclaración técnica, Duplicados)
      await page.mouse.wheel(0, 320);
      await pause(1400);
      await page.mouse.wheel(0, -320);
      await pause(800);

      // Click EUR 170.000 price on Quote C to inspect verbatim citation
      await page.getByRole('button', { name: /EUR 170\.000/i }).click();
      await pause(2000);
      await page.getByRole('button', { name: 'Cerrar' }).click();
      await pause(600);

      // Click 1.500 kVA PRP on Quote B to show ISO 8528 source evidence
      await page.getByRole('button', { name: /1\.?500 kVA PRP/i }).click();
      await pause(2000);
      await page.getByRole('button', { name: 'Cerrar' }).click();
      await pause(500);
    });

    // 2. Parámetros editables del RFQ (mínimo kW COP y tipo de cambio EUR/USD)
    await recordScenario(browser, '02-parametros-editables-rfq.mp4', async (page) => {
      const minInput = page.getByLabel('Requisito mínimo');
      const fxInput = page.getByLabel('Cambio ficticio');

      await minInput.click();
      await minInput.fill('1250');
      await pause(700);

      await fxInput.click();
      await fxInput.fill('1.05');
      await pause(700);

      await page.getByRole('button', { name: 'Aplicar' }).click();
      await pause(2200);

      // Reset demo back to 1200 kW COP and 1.10 USD/EUR
      await page.getByRole('button', { name: 'Reiniciar demo' }).click();
      await pause(1400);
    });

    // 3. Ingesta dinámica con OpenAI + recálculo automático
    await seedOrinocoDatabase(db);
    await recordScenario(browser, '03-agregar-cotizacion-ia.mp4', async (page) => {
      await page.getByRole('button', { name: 'Agregar cotización' }).click();
      await pause(900);

      await page.getByRole('button', { name: /Cargar ejemplo/i }).click();
      await pause(1200);

      await page.getByRole('button', { name: 'Extraer y evaluar' }).click();
      // Wait for live OpenAI extraction and modal close
      await page.getByText('Delta Power Engineering S.A.').waitFor({ timeout: 25_000 });
      await pause(2000);

      // Inspect verified citation on newly extracted Quote D
      await page.getByRole('button', { name: /1\.?300 kW COP/i }).click();
      await pause(2000);
      await page.getByRole('button', { name: 'Cerrar' }).click();
    });

    // 4. Decisiones auditables, Borradores sin envío y Reporte exportable
    await seedOrinocoDatabase(db);
    await recordScenario(browser, '04-decisiones-borradores-reporte.mp4', async (page) => {
      // Decisions tab
      await page.getByRole('button', { name: /Registro de decisiones/i }).click();
      await pause(800);

      await page.locator('select').first().selectOption('quote-b');
      await pause(500);
      await page
        .locator('textarea')
        .fill(
          'No se asume equivalencia entre 1.500 kVA PRP y 1.200 kW COP (ISO 8528-1); además falta garantía. Se solicita aclaración al proveedor B.',
        );
      await pause(800);
      await page.getByRole('button', { name: 'Guardar decisión' }).click();
      await pause(1400);

      // Reload to prove SQLite persistence
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('button', { name: /Registro de decisiones/i }).click();
      await pause(1400);

      // Supplier drafts tab (draft-only safeguard)
      await page.getByRole('button', { name: /Borradores al proveedor/i }).click();
      await pause(1600);
      await page.mouse.wheel(0, 420);
      await pause(1600);

      // Report tab
      await page.getByRole('button', { name: /Reporte auditable/i }).click();
      await pause(1600);
      await page.mouse.wheel(0, 350);
      await pause(1400);
    });
  } finally {
    if (browser) await browser.close();
    if (viteProc) viteProc.kill('SIGTERM');
    await app.close();
    client.close();
    rmSync(TMP_DIR, { recursive: true, force: true });
    rmSync(DEMO_DB_PATH, { force: true });
  }
}

void main();
