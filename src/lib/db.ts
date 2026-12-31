import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { RepoData, Snapshot, StoredRepo } from "./types";

// Kept on globalThis so hot reloading in development reuses one connection.
const store = globalThis as typeof globalThis & { repopulseDb?: DatabaseSync };

function db(): DatabaseSync {
  if (store.repopulseDb) return store.repopulseDb;
  const setting = process.env.DATABASE_PATH?.trim() || "./data/repopulse.db";
  const path = setting === ":memory:" ? setting : resolve(/* turbopackIgnore: true */ setting);
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const connection = new DatabaseSync(path);
  connection.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS repositories (
      id INTEGER PRIMARY KEY,
      full_name TEXT NOT NULL COLLATE NOCASE,
      data TEXT NOT NULL,
      synced_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS repositories_full_name ON repositories (full_name);
    CREATE TABLE IF NOT EXISTS snapshots (
      repository_id INTEGER NOT NULL REFERENCES repositories (id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      stars INTEGER NOT NULL,
      forks INTEGER NOT NULL,
      watchers INTEGER NOT NULL,
      open_issues INTEGER,
      open_pulls INTEGER,
      downloads INTEGER,
      PRIMARY KEY (repository_id, date)
    );
  `);
  store.repopulseDb = connection;
  return connection;
}

const toStored = (row: Record<string, unknown>): StoredRepo => ({
  data: JSON.parse(row.data as string) as RepoData,
  syncedAt: row.synced_at as string,
});

/** Private repositories stay hidden if the password is removed after they were added. */
const isVisible = ({ data }: StoredRepo) => !data.repo.isPrivate || Boolean(process.env.REPOPULSE_PASSWORD);

export function listRepos(): StoredRepo[] {
  return db()
    .prepare("SELECT data, synced_at FROM repositories ORDER BY full_name")
    .all()
    .map(toStored)
    .filter(isVisible);
}

export function findRepo(fullName: string): StoredRepo | undefined {
  // A name can be taken over by a new repository after a rename, so prefer the latest sync.
  const row = db()
    .prepare("SELECT data, synced_at FROM repositories WHERE full_name = ? ORDER BY synced_at DESC LIMIT 1")
    .get(fullName);
  const repo = row && toStored(row);
  return repo && isVisible(repo) ? repo : undefined;
}

export function findRepoById(id: number): StoredRepo | undefined {
  const row = db().prepare("SELECT data, synced_at FROM repositories WHERE id = ?").get(id);
  return row && toStored(row);
}

export function saveRepo(data: RepoData, snapshot: Snapshot, syncedAt: string): void {
  const connection = db();
  connection.exec("BEGIN IMMEDIATE");
  try {
    connection
      .prepare(
        `INSERT INTO repositories (id, full_name, data, synced_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           full_name = excluded.full_name, data = excluded.data, synced_at = excluded.synced_at`,
      )
      .run(data.repo.id, data.repo.fullName, JSON.stringify(data), syncedAt);
    connection
      .prepare(
        `INSERT OR REPLACE INTO snapshots
           (repository_id, date, stars, forks, watchers, open_issues, open_pulls, downloads)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        data.repo.id,
        snapshot.date,
        snapshot.stars,
        snapshot.forks,
        snapshot.watchers,
        snapshot.openIssues,
        snapshot.openPulls,
        snapshot.downloads,
      );
    connection.exec("COMMIT");
  } catch (error) {
    connection.exec("ROLLBACK");
    throw error;
  }
}

export function listSnapshots(repositoryId: number): Snapshot[] {
  return db()
    .prepare(
      `SELECT date, stars, forks, watchers, open_issues AS openIssues, open_pulls AS openPulls, downloads
       FROM snapshots WHERE repository_id = ? ORDER BY date`,
    )
    .all(repositoryId)
    .map((row) => ({ ...row }) as unknown as Snapshot);
}

export function deleteRepo(id: number): void {
  db().prepare("DELETE FROM repositories WHERE id = ?").run(id);
}
