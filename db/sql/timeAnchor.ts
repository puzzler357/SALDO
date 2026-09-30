/**
 * The clock anchor the licence check takes from the books (LICENSING_SPEC.md 6.1).
 *
 * Only rows this installation wrote count. LAN sync copies peers' rows into
 * the same audit_log, and one office machine with a wrong clock would
 * otherwise push every other machine into CLOCK_ROLLBACK.
 */

import type { SqlDriver } from './driver';

export async function readOwnTimeAnchor(db: SqlDriver, deviceId: string): Promise<string | null> {
  const [row] = await db.select<{ newest: string | null }>(
    'SELECT MAX(timestamp) AS newest FROM audit_log WHERE device_id = ?',
    [deviceId]
  );
  return row?.newest ?? null;
}
