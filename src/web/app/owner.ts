/** Everyone sees the developer options for now. Set to false to keep them for the owner's Google account. */
const FOR_EVERYONE = true
// SHA-256 of the owner's address, so the public code does not spell it out.
const OWNER = '2a06627e1e90c1b972771d4c505bc970b17f8bedced39d7e898b6091de5e03e5'

export async function mayDevelop(email: string | undefined, owner = OWNER, everyone = FOR_EVERYONE): Promise<boolean> {
  if (everyone) return true
  if (!email) return false
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase()))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('') === owner
}
