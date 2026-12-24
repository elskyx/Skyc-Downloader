// src-scrapers/lib/retry.js
import { withRetry } from "../../public/js/utils/retry.js";

export { withRetry };

/**
 * Runs the sources in order and returns the first result. An error marked
 * `final` (private post, no media) comes from the platform itself, so it ends
 * the search and reaches the user unchanged.
 */
export async function firstSuccess(sources, label = "Media") {
  const errors = [];
  for (const [name, run] of sources) {
    try {
      const result = await withRetry(run, { label: `${label}/${name}` });
      if (result) return result;
      errors.push(`${name}: empty result`);
    } catch (err) {
      if (err?.final) throw err;
      errors.push(`${name}: ${err?.message || err}`);
      console.warn(`[Skyc Scraper] ${label} source "${name}" failed:`, err?.message || err);
    }
  }
  throw new Error(`${label} could not be read. ${errors.join(" | ")}`);
}
