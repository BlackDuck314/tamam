export * from "./alerts.js";
export * from "./probe.js";
export const COMPONENT = "observability" as const;
/** Metric views (migration 0092) and their definition version. */
export const METRIC_VIEWS = ["metrics.v_real_runs", "metrics.v_unapproved_actions", "metrics.v_verify_rate"] as const;
export const METRIC_VIEW_VERSION = 1;
