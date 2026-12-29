/** Counts one use of something and says whether it is still within its limit. */
export async function take(db: D1Database, key: string, most: number, seconds: number): Promise<boolean> {
  const now = Date.now();
  const row = await db
    .prepare(
      `INSERT INTO tally (key, count, until) VALUES (?1, 1, ?2)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN until <= ?3 THEN 1 ELSE count + 1 END,
         until = CASE WHEN until <= ?3 THEN ?2 ELSE until END
       RETURNING count`,
    )
    .bind(key, now + seconds * 1000, now)
    .first<{ count: number }>();
  return (row?.count ?? 1) <= most;
}
