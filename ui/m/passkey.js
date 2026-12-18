// The passkey that gives the online backup's key back: Face ID, Touch ID or the iPhone's passcode, carried to the next
// iPhone by iCloud Keychain. It holds the address of its slot (userHandle) and gives a secret (PRF, iOS 18).
import { randomBytes } from '../../link/crypto.js';
import { today } from '../../domain/dates.js';

const prf = { prf: { eval: { first: new TextEncoder().encode('karvo online backup v1') } } };
const secretOf = c => { const s = c?.getClientExtensionResults().prf?.results?.first; return s ? new Uint8Array(s) : null; };
const get = allowCredentials => navigator.credentials.get({ publicKey: { challenge: randomBytes(32), userVerification: 'required', allowCredentials, extensions: prf } });

/** → { address, secret, credential }, or null if this iPhone can't or the person said no. Call it straight from a tap. */
export async function createPasskey() {
  const address = randomBytes(16), name = `Karvo backup ${today()}`;
  let c = null;
  try {
    c = await navigator.credentials.create({ publicKey: { challenge: randomBytes(32), rp: { name: 'Karvo' }, user: { id: address, name, displayName: name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, extensions: prf } });
    // Some give the secret only when the passkey is used, not when it's made.
    const secret = secretOf(c) ?? (c.getClientExtensionResults().prf?.enabled ? secretOf(await get([{ type: 'public-key', id: c.rawId }])) : null);
    if (secret) return { address, secret, credential: c.id };
  } catch {}
  forgetPasskey(c?.id);
  return null;
}

/** → { address, secret }; null when cancelled, or when that passkey isn't one of these. */
export async function usePasskey() {
  try {
    const c = await get([]), secret = secretOf(c), address = c.response.userHandle && new Uint8Array(c.response.userHandle);
    return secret && address?.length === 16 ? { address, secret } : null;
  } catch { return null; }
}

/** A passkey that opens nothing any more: where the system allows it, it stops being offered. */
export function forgetPasskey(credentialId) {
  if (credentialId) globalThis.PublicKeyCredential?.signalUnknownCredential?.({ rpId: location.hostname, credentialId }).catch(() => {});
}
