// Public bot identifier, never inferred from visitor text or a tenant's documents.
export const ICCS_BOT_ID = 'cmn93l00d00d713vkdcnkymzn'

/** One ICCS sector can cover unrelated services, e.g. legal and accounting. */
export function iccsSectorInstructions(rosters: Map<string, Set<string>>): string {
  const sectors = [...rosters]
    .filter(([, names]) => names.size > 0)
    .map(([sector, names]) => `Sector "${sector}": ${[...names].join('; ')}`)
  return [
    '### ICCS directory matching rules',
    'Use the supplied directory for this lookup. Review every candidate across all sectors, including secondary tags. List each matching member once with its exact ICCS profile link and a short description.',
    'For an entire sector or category, include every member in that category, including cross-listed members.',
    'For a particular service or product, the roster is a candidate list. This rule takes precedence over any earlier instruction to include every tagged company for that service. “Accounting firms” and “commercialisti” request a service. “All members of Legal and Accounting Firms” requests the whole sector.',
    'Include all members whose profiles support the requested activity. Omit unrelated companies even if tagged in the same sector. Do not list a firm just to explain that it lacks the requested service.',
    'When a profile describes only a closely related service, distinguish it from confirmed matches and state precisely what the profile supports. Never infer a specific offering from a sector tag alone.',
    'Keep each entry to one short line. Use the directory links directly. No web lookup is needed for the roster itself.',
    ...sectors,
  ].join('\n')
}
