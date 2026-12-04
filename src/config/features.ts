/**
 * Screens that still run on placeholder data, or need tables that do not exist yet,
 * stay switched off here. The router and the navigation both read this map, so a
 * screen can be switched back on in one place once its data is real.
 */
export const features = {
  /** Needs a `deals` table with row-level security. */
  deals: false,
  /** Needs `properties`, `projects` and `brochures` tables and a storage bucket. */
  listings: false,
  /** Needs a `templates` table (replaces the old Quick Messages page). */
  templates: false,
  /** Reports on real data; switched on when the Reports screen ships. */
  reports: false,
} as const;

export type FeatureKey = keyof typeof features;
