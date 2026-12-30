import { looksItalian } from './notices'

// Only this public bot should ever send visitors to the Singapore Chamber.
const ICCS_BOT_ID = 'cmn93l00d00d713vkdcnkymzn'

/** Provider rejections happen before a stream opens. The two endpoints share
 * the same provider, so retrying the other endpoint cannot fix the rejection.
 * Local tenant and IP limits have their own 429 responses.
 */
export function providerRejection(error: unknown) {
  if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 429) return null
  const code = 'code' in error ? error.code : null
  const type = 'type' in error ? error.type : null
  const quota = (value: unknown) => value === 'credit_balance_exhausted' || value === 'insufficient_quota'
  return quota(code) || quota(type) ? 'quota' : 'rate_limit'
}

/** Only server-owned content goes to the client. Never render an SDK message. */
export function unavailableResponse(chatbotId: string, question: string) {
  const it = looksItalian(question)
  let error = it
    ? 'La chat è temporaneamente non disponibile. Riprova più tardi.'
    : 'Chat is temporarily unavailable. Please try again later.'
  if (chatbotId === ICCS_BOT_ID) {
    const links = it
      ? '[Soci](https://italchamber.org.sg/membership-directory/corporate) · [Iscrizione](https://www.italchamber.org.sg/become-member) · [Eventi](https://www.italchamber.org.sg/events) · [Guida dell’Ambasciata](https://italchamber.org.sg/fare-affari-singapore-cura-dellambasciata-ditalia-singapore)'
      : '[Member directory](https://italchamber.org.sg/membership-directory/corporate) · [Join ICCS](https://www.italchamber.org.sg/become-member) · [Events](https://www.italchamber.org.sg/events) · [Embassy guide](https://italchamber.org.sg/fare-affari-singapore-cura-dellambasciata-ditalia-singapore)'
    error += '\n\n' + links
  }
  return { code: 'CHAT_UNAVAILABLE', error }
}
