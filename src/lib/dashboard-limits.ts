/** Daily goal bounds and presets (cards rated per day). Shared by the form and the server action. */
/** Matches the schema default for User.dailyGoal. */
export const DEFAULT_GOAL = 20;
export const GOAL_MIN = 1;
export const GOAL_MAX = 500;
export const GOAL_PRESETS = [10, 20, 30, 50, 100] as const;
/** How many recently opened items of each kind are kept per user. */
export const RECENT_KEEP = 30;
