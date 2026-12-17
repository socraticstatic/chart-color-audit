/**
 * How a miss is treated. `fail` breaks the verdict. `warn` is advisory.
 * `info` is a note and never changes the verdict.
 */
export type Level = "fail" | "warn" | "info";
