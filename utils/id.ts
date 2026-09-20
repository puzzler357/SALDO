/**
 * Identifiers for newly created records.
 *
 * These used to be minted as `Date.now().toString()`, which gives two records
 * created in the same millisecond the same id. That is not a theoretical
 * collision: a loop, an import, or a bulk action all create several records
 * well inside one tick. localStorage tolerated the duplicates because it only
 * ever held a JSON array, but SQLite rejects the second row with a UNIQUE
 * constraint failure, and React reports the pair as a duplicate list key.
 *
 * Every id now comes from a random UUID, so uniqueness no longer depends on
 * how fast records are created.
 */

/**
 * UUID v4 built from the platform CSPRNG.
 *
 * `crypto.randomUUID` exists only in secure contexts, so it is missing when the
 * app is served over plain http on a LAN. `crypto.getRandomValues` has no such
 * restriction and covers that case with the same randomness.
 */
const randomUuid = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 1
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  // No crypto at all. Weaker, but still 122 bits of entropy rather than a clock
  // reading, which is what this module exists to get away from.
  const block = () => Math.random().toString(16).slice(2).padStart(13, '0');
  return `${block()}${block()}${block()}`.slice(0, 32);
};

/**
 * A fresh id, optionally tagged so it stays readable in the database.
 * `newId('inv')` returns something like `inv_9f2c...`.
 */
export const newId = (prefix?: string): string =>
  prefix ? `${prefix}_${randomUuid()}` : randomUuid();
