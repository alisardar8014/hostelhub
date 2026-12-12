/**
 * Supertest types `res.body` as `any`. This narrows it to a plain JSON object (or fails the
 * test) so that members can be read without unsafe `any` access.
 */
export function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError('Expected the response body to be a JSON object');
  }
  return value as Record<string, unknown>;
}
