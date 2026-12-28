/** A contract price as every page reads it. Zero is what people type while there is none, so it is "not set" and nothing is measured against it. */
export function contractPriceOf(minor: number | null): number | null {
  return minor !== null && minor > 0 ? minor : null;
}
