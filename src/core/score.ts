import type { Finding } from "./plan";

export function rubricScore(findings: Pick<Finding, "level">[] | undefined) {
  if (!findings?.length) return null;
  return Math.round(
    (100 * findings.reduce((sum, f) => sum + f.level, 0)) /
      (3 * findings.length),
  );
}
