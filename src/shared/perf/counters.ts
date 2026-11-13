/**
 * Temporary, to find what heats the phone (the Perf log): running totals the Perf log reads every 10 s. Plain numbers,
 * so counting costs nothing while it isn't recording. Remove with the Perf log.
 */
export const perfCounts = {
  /** Shimmers and spinners running now. */
  skeletons: 0,
  spinners: 0,
  /** Since launch. */
  requests: 0,
  retries: 0,
  failed: 0,
  pushes: 0,
  /** Push tokens asked from Expo. */
  tokens: 0,
};

/** Components count through this: the React Compiler miscompiles `perfCounts.x++` on an imported object into NaN. */
export function perfCount(key: keyof typeof perfCounts, by = 1) {
  perfCounts[key] += by;
}
