/** Narrows `T | undefined` to `T`, failing the test with a clear message instead of using `!`. */
export function must<T>(value: T | undefined | null, what = 'value'): T {
  if (value === undefined || value === null) {
    throw new Error(`Expected ${what} to be present`);
  }
  return value;
}
