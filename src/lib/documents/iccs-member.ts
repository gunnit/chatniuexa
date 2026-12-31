// A stable corporate ID can survive a change of name. The listing is
// authoritative for display names even when the profile endpoint fails.
const PENDING = 'Current profile details unavailable.'

function comparable(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
}

export function needsProfile(stored: { name: string; about: string } | undefined, listedName: string) {
  return !stored || comparable(stored.name) !== comparable(listedName) || stored.about.startsWith(PENDING)
}

export function usableMemberProfile(markdown: string) {
  return !/website encountered an unexpected error|internal server error|access denied|page not found/i.test(markdown)
}

export function syncMember(
  stored: { name: string; about: string },
  listedName: string,
  freshAbout?: string,
) {
  const name = listedName.trim()
  if (!name || /[\[\]\r\n]/.test(name)) throw new Error('Invalid ICCS member label')
  if (freshAbout?.trim() && usableMemberProfile(freshAbout)) return { name, about: freshAbout }
  if (comparable(stored.name) === comparable(name)) return { name, about: stored.about }

  // Keep the previous label searchable without transferring old contact details
  // or attributing a previous company's services to the new listing.
  return { name, about: `${PENDING} Previous directory label: ${stored.name}.` }
}
