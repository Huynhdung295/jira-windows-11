import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { APP_HTML_TITLE, renderBrandSvg } from "../shared/brand.ts";
import { ASSETS_DIR, DIST_DIR, EXTENSION_DIR, ROOT_DIR, SRC_DIR } from "./config.ts";

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.allocUnsafe(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generates crisp pure monochrome PNG icons for Chrome Extension MV3 (`16`, `48`, `128`)
 * directly in Node without external native dependencies like sharp/canvas.
 */
function renderMonochromeTicketPng(size: number): Buffer {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cornerRadius = size * 0.23;

  const insideRoundedRect = (x: number, y: number, x0: number, y0: number, x1: number, y1: number, r: number) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = x < x0 + r ? x0 + r : x > x1 - r ? x1 - r : x;
    const cy = y < y0 + r ? y0 + r : y > y1 - r ? y1 - r : y;
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= r * r;
  };

  for (let py = 0; py < size; py++) {
    const rowOff = py * (1 + size * 4);
    raw[rowOff] = 0;
    for (let px = 0; px < size; px++) {
      const nx = ((px + 0.5) / size) * 32;
      const ny = ((py + 0.5) / size) * 32;
      const inBadge = insideRoundedRect(px + 0.5, py + 0.5, 0.5, 0.5, size - 0.5, size - 0.5, cornerRadius);
      const off = rowOff + 1 + px * 4;
      if (!inBadge) {
        raw[off] = 0;
        raw[off + 1] = 0;
        raw[off + 2] = 0;
        raw[off + 3] = 0;
        continue;
      }

      // Draw crisp white folded ticket glyph & bars on #09090b monochrome background
      const inCard =
        nx >= 6.5 &&
        nx <= 25.5 &&
        ny >= 6.5 &&
        ny <= 25.5 &&
        !(nx > 20.5 && ny < 11.5 && (nx - 20.5) > (ny - 6.5));
      const inBar1 = nx >= 10 && nx <= 18.5 && ny >= 11.5 && ny <= 13.6;
      const inBar2 = nx >= 10 && nx <= 21.5 && ny >= 15.6 && ny <= 17.7;
      const inBar3 = nx >= 10 && nx <= 17 && ny >= 19.7 && ny <= 21.8;
      const isCutout = inBar1 || inBar2 || inBar3;

      if (inCard && !isCutout) {
        raw[off] = 255;
        raw[off + 1] = 255;
        raw[off + 2] = 255;
        raw[off + 3] = 255;
      } else {
        raw[off] = 9;
        raw[off + 1] = 9;
        raw[off + 2] = 11;
        raw[off + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export async function buildFrontend(): Promise<void> {
  const bunRuntime = (
    globalThis as unknown as {
      Bun?: {
        build: (opts: Record<string, unknown>) => Promise<{
          success: boolean;
          logs: { message: string }[];
          outputs: { path: string }[];
        }>;
      };
    }
  ).Bun;

  if (!bunRuntime) {
    if (existsSync(join(DIST_DIR, "index.html"))) {
      console.log("[jira-controller] Using pre-built dist/ bundle (Node.js runtime).");
      return;
    }
    throw new Error("Cannot build frontend from scratch without Bun or pre-built dist/.");
  }

  mkdirSync(DIST_DIR, { recursive: true });
  const assetsDir = join(DIST_DIR, "assets");
  if (existsSync(assetsDir)) {
    rmSync(assetsDir, { recursive: true, force: true });
  }
  mkdirSync(assetsDir, { recursive: true });

  const jsBuild = await bunRuntime.build({
    entrypoints: [join(SRC_DIR, "main.tsx")],
    outdir: assetsDir,
    target: "browser",
    format: "esm",
    minify: true,
    splitting: false,
    naming: "app-[hash].[ext]",
  });

  if (!jsBuild.success) {
    throw new Error(`Frontend JS build failed:\n${jsBuild.logs.map((l) => l.message).join("\n")}`);
  }

  const bundleFile = jsBuild.outputs
    .map((o) => o.path.split(/[\\/]/).pop()!)
    .find((name) => name.endsWith(".js"));
  if (!bundleFile) {
    throw new Error("Bundler did not emit an entry .js file.");
  }

  // Also compile Chrome Extension scripts cleanly so unpacked extension runs pure JS with zero dependencies
  const extMetaInputs = [
    join(EXTENSION_DIR, "manifest.json"),
    join(EXTENSION_DIR, "popup.html"),
    join(EXTENSION_DIR, "src", "background.ts"),
    join(EXTENSION_DIR, "src", "content.ts"),
    join(EXTENSION_DIR, "src", "extractor.ts"),
    join(EXTENSION_DIR, "src", "popup.ts"),
    join(EXTENSION_DIR, "src", "vaultBridge.ts"),
  ];
  const extHasher = createHash("sha256");
  let extManifestVersion = "1.1.0";
  for (const filePath of extMetaInputs) {
    if (!existsSync(filePath)) continue;
    const content = readFileSync(filePath, "utf8");
    extHasher.update(filePath.split(/[\\/]/).pop() ?? "");
    extHasher.update("\0");
    extHasher.update(content);
    extHasher.update("\0");
    if (filePath.endsWith("manifest.json")) {
      try {
        const parsed = JSON.parse(content) as { version?: unknown };
        if (typeof parsed.version === "string" && parsed.version.trim()) {
          extManifestVersion = parsed.version.trim();
        }
      } catch {
        // ignore invalid manifest
      }
    }
  }
  const extensionBuildId = extHasher.digest("hex").slice(0, 8);
  writeFileSync(
    join(EXTENSION_DIR, "build-meta.json"),
    `${JSON.stringify({ version: extManifestVersion, buildId: extensionBuildId }, null, 2)}\n`,
    "utf8",
  );

  const extSrcEntries = [
    join(EXTENSION_DIR, "src", "content.ts"),
    join(EXTENSION_DIR, "src", "background.ts"),
    join(EXTENSION_DIR, "src", "popup.ts"),
    join(EXTENSION_DIR, "src", "vaultBridge.ts"),
  ].filter((p) => existsSync(p));

  if (extSrcEntries.length > 0) {
    const extBuild = await bunRuntime.build({
      entrypoints: extSrcEntries,
      outdir: EXTENSION_DIR,
      target: "browser",
      format: "iife",
      minify: true,
      splitting: false,
      naming: "[name].[ext]",
      define: {
        __JC_EXT_BUILD_ID__: JSON.stringify(extensionBuildId),
      },
    });
    if (!extBuild.success) {
      throw new Error(`Extension JS build failed:\n${extBuild.logs.map((l) => l.message).join("\n")}`);
    }
  }

  // Generate extension monochrome PNG icons cleanly
  const extIconsDir = join(EXTENSION_DIR, "icons");
  mkdirSync(extIconsDir, { recursive: true });
  for (const s of [16, 48, 128]) {
    writeFileSync(join(extIconsDir, `icon${s}.png`), renderMonochromeTicketPng(s));
  }

  // Build CSS via Tailwind CSS v4 CLI
  const cssIn = join(SRC_DIR, "index.css");
  const cssOut = join(assetsDir, "app.css");
  const tailwindCli = join(ROOT_DIR, "node_modules", "@tailwindcss", "cli", "dist", "index.mjs");
  const proc = spawnSync(
    process.execPath,
    existsSync(tailwindCli)
      ? [tailwindCli, "-i", cssIn, "-o", cssOut, "--minify"]
      : ["x", "@tailwindcss/cli", "-i", cssIn, "-o", cssOut, "--minify"],
    { cwd: ROOT_DIR, encoding: "utf8" },
  );

  if (proc.status !== 0) {
    throw new Error(`Tailwind build failed:\n${proc.stderr || proc.stdout}`);
  }

  const brandSvg = renderBrandSvg({ variant: "badge", adaptiveDark: true });
  writeFileSync(join(DIST_DIR, "favicon.svg"), brandSvg, "utf8");
  writeFileSync(join(DIST_DIR, "logo.svg"), brandSvg, "utf8");
  mkdirSync(ASSETS_DIR, { recursive: true });
  writeFileSync(join(ASSETS_DIR, "logo.svg"), brandSvg, "utf8");

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="application-name" content="jira-controller" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${APP_HTML_TITLE}</title>
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <script>
      if (localStorage.getItem("jira-controller-theme") === "dark") {
        document.documentElement.classList.add("dark");
      }
    </script>
    <link rel="stylesheet" href="/assets/app.css" />
  </head>
  <body class="bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-100 antialiased selection:bg-zinc-200 selection:text-zinc-950 dark:selection:bg-zinc-700 dark:selection:text-zinc-50">
    <div id="root"></div>
    <script type="module" src="/assets/${bundleFile}"></script>
  </body>
</html>
`;
  writeFileSync(join(DIST_DIR, "index.html"), html, "utf8");
}

const isEntry =
  (import.meta as { main?: boolean }).main === true ||
  (Boolean(process.argv[1]) &&
    resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]));

if (isEntry && process.argv.includes("--build-only")) {
  const start = performance.now();
  await buildFrontend();
  console.log(`[jira-controller] Built dist/ & extension/ in ${Math.round(performance.now() - start)}ms`);
}
