import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON } from '@simplewebauthn/server';
import type { PasskeyPort } from '../../../application/ports.ts';

/** Passkeys with user verification required, bound to the site's origin (WebAuthn Level 3 via SimpleWebAuthn). */
export function webAuthnPasskeys(origin: string): PasskeyPort {
  const rpID = new URL(origin).hostname;
  return {
    registrationOptions: async (userName) => await generateRegistrationOptions({ rpName: 'Echo', rpID, userName, attestationType: 'none',
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' } }) as never,
    async verifyRegistration(response, challenge) {
      const v = await verifyRegistrationResponse({ response: response as RegistrationResponseJSON, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID,
        requireUserVerification: true }).catch(() => null);
      if (!v?.verified || !v.registrationInfo) return null;
      const k = v.registrationInfo.credential;
      return { id: k.id, publicKey: k.publicKey, counter: k.counter };
    },
    authenticationOptions: async () => await generateAuthenticationOptions({ rpID, userVerification: 'required' }) as never,
    async verifyAuthentication(response, challenge, stored) {
      const v = await verifyAuthenticationResponse({ response: response as AuthenticationResponseJSON, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID,
        requireUserVerification: true, credential: { id: stored.id, publicKey: new Uint8Array(stored.publicKey), counter: stored.counter } }).catch(() => null);
      return v?.verified ? { newCounter: v.authenticationInfo.newCounter } : null;
    },
  };
}
