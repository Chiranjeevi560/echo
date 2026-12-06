/* Vulnerability disclosure (PG-01, PG-02; RFC 9116, ISO/IEC 29147). Every Echo server serves security.txt, with a
   Contact and a Policy, whether or not an operator set one: the default contact is GitHub's private vulnerability
   reporting for the repository, and the default policy is SECURITY.md served at /security-policy. Google, Apple and
   Meta all publish both. Expires is at most a year ahead (RFC 9116 section 2.5.5); Echo uses 180 days. */
export const DEFAULT_CONTACT = 'https://github.com/Chiranjeevi560/echo/security/advisories/new';
const SAFE = /^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/;

/** The body of /.well-known/security.txt. Throws on a contact or policy that is not mailto: or https:. */
export function securityTxt(o: { origin: string; contact?: string; policy?: string; now: Date }): string {
  const contact = o.contact ?? DEFAULT_CONTACT, policy = o.policy ?? `${o.origin}/security-policy`;
  if (!SAFE.test(contact)) throw new Error('ECHO_SECURITY_CONTACT must be a mailto: or https: address');
  if (!/^https:\/\/\S+$/.test(policy) && !/^http:\/\/localhost(:\d+)?\//.test(policy)) throw new Error('ECHO_SECURITY_POLICY must be an https: address');
  const expires = new Date(o.now.getTime() + 180 * 86_400_000).toISOString();
  return `Contact: ${contact}\nExpires: ${expires}\nPolicy: ${policy}\nPreferred-Languages: en\nCanonical: ${o.origin}/.well-known/security.txt\n`;
}
