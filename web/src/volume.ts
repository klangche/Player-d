// Volume scale: levels are dB, never a percentage (docs/gui-spec.md 4).
// 0 dB is full level. -60 dB is the lowest step and shows as -∞.

export const MIN_DB = -60;

/** Keep a level on the dB grid. */
export function clampDb(db: number): number {
  return Math.max(MIN_DB, Math.min(0, Math.round(db)));
}

/** Move a level by dB steps; the ends stop at 0 dB and -∞. */
export function stepDb(db: number, deltaDb: number): number {
  return clampDb(db + deltaDb);
}

/** Text for a level: "0 dB", "-12 dB" or "-∞ dB". */
export function formatDb(db: number): string {
  if (db <= MIN_DB) {
    return "-\u221e dB";
  }
  if (db >= 0) {
    return "0 dB";
  }
  return `${Math.round(db).toString().replace("-", "\u2212")} dB`;
}
