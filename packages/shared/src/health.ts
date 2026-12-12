/** The signals a repository's health is scored from, in the order they are explained. */
export const HEALTH_SIGNALS = [
  'secret',
  'ci',
  'conflicts',
  'checks',
  'stale-prs',
  'uncommitted',
  'unpushed',
  'activity',
] as const;
export type HealthSignal = (typeof HEALTH_SIGNALS)[number];

/** One reason a score is what it is. */
export interface HealthReason {
  signal: HealthSignal;
  /** What it takes off the score: zero or a negative number. */
  points: number;
  /** The fact, in words, such as "CI failing on main". */
  text: string;
}

export const HEALTH_GRADES = ['good', 'fair', 'poor'] as const;
export type HealthGrade = (typeof HEALTH_GRADES)[number];

/** A repository's health: a number, and always the reasons behind it. */
export interface Health {
  /** From 0 to 100. A repository starts at 100 and loses points for each problem. */
  score: number;
  grade: HealthGrade;
  /** The biggest deduction first. Never empty. */
  reasons: HealthReason[];
}
