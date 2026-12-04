/*
 * Ratings are 1–5 stars. Lists sort by a damped average so one 5-star rating doesn't outrank
 * forty 4.6-star ones: each item starts with PRIOR_WEIGHT imaginary ratings at PRIOR_MEAN.
 * Unrated items score 0, so anything rated sorts above them.
 */
export const PRIOR_MEAN = 3;
export const PRIOR_WEIGHT = 4;
/** Fewest ratings before an item can appear in a "Top rated" section. */
export const MIN_RATINGS_FOR_RANKING = 3;
export const MIN_RATING_FILTERS = [3, 4] as const;

export function ratingColumns(count: number, sum: number) {
  return {
    ratingCount: count,
    ratingSum: sum,
    ratingAvg: count ? sum / count : 0,
    ratingScore: count ? (PRIOR_MEAN * PRIOR_WEIGHT + sum) / (PRIOR_WEIGHT + count) : 0,
  };
}

/** Average for display, to one decimal ("4.3"), or null when unrated. */
export function ratingAverage(count: number, sum: number) {
  return count ? Math.round((sum / count) * 10) / 10 : null;
}
