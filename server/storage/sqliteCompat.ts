import { createRequire } from "node:module";

export interface SqliteStatement {
  all(...params: unknown[]): Record<string, unknown>[];
  get(...params: unknown[]): Record<string, unknown> | undefined;
  run(...params: unknown[]): { changes?: number | bigint; lastInsertRowid?: number | bigint };
}

export interface SqliteDatabase {
  prepare(sql: string): SqliteStatement;
  exec(sql: string): void;
  close(): void;
}

/**
 * Opens an embedded SQLite database transparently under either Bun (`bun:sqlite`)
 * or Node.js 22.5+ (`node:sqlite` DatabaseSync), requiring zero native compilation or Docker.
 */
export function openSqliteDatabase(dbPath: string, readOnly = false): SqliteDatabase {
  const req = createRequire(import.meta.url);
  if (typeof (globalThis as { Bun?: unknown }).Bun !== "undefined") {
    const { Database } = req("bun:sqlite") as {
      Database: new (
        p: string,
        opts?: { readonly?: boolean; create?: boolean },
      ) => {
        query(sql: string): SqliteStatement;
        exec(sql: string): void;
        close(): void;
      };
    };
    const db = new Database(dbPath, readOnly ? { readonly: true } : { create: true });
    return {
      prepare: (sql) => db.query(sql),
      exec: (sql) => db.exec(sql),
      close: () => db.close(),
    };
  }

  try {
    const { DatabaseSync } = req("node:sqlite") as {
      DatabaseSync: new (p: string, opts?: { readOnly?: boolean }) => SqliteDatabase;
    };
    return readOnly
      ? new DatabaseSync(dbPath, { readOnly: true })
      : new DatabaseSync(dbPath);
  } catch (err) {
    throw new Error(
      `Jira Controller local SQLite requires Node.js 22.5+ (node:sqlite) or Bun. (${
        err instanceof Error ? err.message : String(err)
      })`,
    );
  }
}

export function isSqliteSupported(): boolean {
  try {
    const req = createRequire(import.meta.url);
    if (typeof (globalThis as { Bun?: unknown }).Bun !== "undefined") {
      req("bun:sqlite");
      return true;
    }
    const mod = req("node:sqlite") as { DatabaseSync?: unknown };
    return Boolean(mod?.DatabaseSync);
  } catch {
    return false;
  }
}
