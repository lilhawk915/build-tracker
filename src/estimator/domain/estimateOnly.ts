import type { Project } from './types';

/**
 * Some quotes say the final price, scope and payments "will be set in a signed written contract". Those
 * must not also ask the client to sign them as the agreement, so they print as an estimate and the
 * signature only confirms it was reviewed. Small-job quotes do not say that: signed, they are the
 * agreement. So is any quote that takes a deposit on signing.
 */
export const isEstimateOnly = (project: Pick<Project, 'assumptions' | 'depositPct'>): boolean =>
  /\bwill be set in a signed written contract\b/i.test(project.assumptions) && !(project.depositPct ?? 0);
