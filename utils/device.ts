/**
 * The identifier of this installation.
 *
 * Kept in one place because two unrelated parts of the app need the same
 * value. LAN sync tags every operation it sends with it, and the audit log
 * records which installation wrote a row: the licence clock anchor trusts only
 * rows this device wrote itself, since a peer whose clock is wrong would
 * otherwise poison the anchor for every machine in the office.
 */

import { newId } from './id';

const STORAGE_KEY = 'device_id';

let cached: string | null = null;

export function getDeviceId(): string {
  if (cached) return cached;

  let id: string | null = null;

  try {
    id = localStorage.getItem(STORAGE_KEY);
    if (!id) {
      id = newId('device');
      localStorage.setItem(STORAGE_KEY, id);
    }
  } catch {
    // A private window and blocked site data both throw here. An id that lives
    // only for this session is better than none: rows still carry an origin,
    // and the anchor still tells them apart from a peer's.
    id = id ?? newId('device');
  }

  cached = id;
  return id;
}
