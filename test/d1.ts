import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

/** Just enough of D1 on top of Node's own SQLite, with every migration applied. */
export function d1(): D1Database {
  const db = new DatabaseSync(":memory:");
  const folder = new URL("../migrations/", import.meta.url);
  db.exec("PRAGMA foreign_keys = ON;" + readdirSync(folder).sort().map((f) => readFileSync(new URL(f, folder), "utf8")).join("\n"));
  const prepare = (sql: string, args: any[] = []): any => ({
    bind: (...next: any[]) => prepare(sql, next),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
    now: () => (/^\s*(SELECT|WITH)/i.test(sql) ? { results: db.prepare(sql).all(...args) } : (db.prepare(sql).run(...args), { results: [] })),
  });
  return { prepare, batch: async (list: any[]) => list.map((s) => s.now()) } as unknown as D1Database;
}
