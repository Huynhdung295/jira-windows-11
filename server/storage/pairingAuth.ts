import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { VAULT_DIR } from "../config.ts";

interface PairingFile {
  pairingKey: string;
  createdAt: string;
  rotatedAt: string;
}

const PAIRING_HEADER = "x-jira-controller-key";

export class PairingAuthService {
  private readonly vaultDir: string;

  constructor(vaultDir = VAULT_DIR) {
    this.vaultDir = vaultDir;
  }

  private get filePath(): string {
    return join(this.vaultDir, "pairing.json");
  }

  private ensureVaultDir(): void {
    mkdirSync(this.vaultDir, { recursive: true, mode: 0o700 });
  }

  private generateKey(): string {
    return `jctrl_${randomBytes(24).toString("hex")}`;
  }

  public getPairingKey(): string {
    this.ensureVaultDir();
    if (existsSync(this.filePath)) {
      try {
        const parsed = JSON.parse(readFileSync(this.filePath, "utf8")) as PairingFile;
        if (parsed.pairingKey && parsed.pairingKey.length >= 16) {
          return parsed.pairingKey;
        }
      } catch {
        // Regenerate corrupt pairing file
      }
    }
    return this.rotatePairingKey().pairingKey;
  }

  public rotatePairingKey(): PairingFile {
    this.ensureVaultDir();
    const now = new Date().toISOString();
    const record: PairingFile = {
      pairingKey: this.generateKey(),
      createdAt: now,
      rotatedAt: now,
    };
    writeFileSync(this.filePath, JSON.stringify(record, null, 2), { encoding: "utf8", mode: 0o600 });
    try {
      chmodSync(this.filePath, 0o600);
    } catch {
      // Windows NTFS ignores POSIX mode cleanly
    }
    return record;
  }

  public verifyHeaderKey(req: Request): boolean {
    const provided = req.headers.get(PAIRING_HEADER)?.trim() ?? "";
    if (!provided) return false;
    const expected = this.getPairingKey();
    const a = Buffer.from(provided, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  public isLocalUiOrigin(req: Request): boolean {
    const origin = req.headers.get("origin");
    if (!origin) return true; // Same-origin fetch or curl/tests from 127.0.0.1
    return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin);
  }

  public isAllowedExtensionOrigin(origin: string | null): boolean {
    if (!origin) return false;
    return /^(chrome-extension|moz-extension|extension):\/\/[a-z0-9-]+$/i.test(origin);
  }
}

export const defaultPairingAuth = new PairingAuthService();
export { PAIRING_HEADER };
