import type { Clock } from '../shared/clock/clock.types';
import { sign, verify } from 'hono/jwt';
import { JwtTokenInvalid, JwtTokenSignatureMismatched } from 'hono/utils/jwt/types';
import { systemClock } from '../shared/clock/clock';
import { deriveKeyWithHkdf } from '../shared/crypto/key-derivation';

const ACCESS_TOKEN_HKDF_INFO = 'document-request-access-token';
const ACCESS_TOKEN_ALGORITHM = 'HS256';

// Same scheme as share-link access tokens: a dedicated signing key derived from the auth secret and the current
// password hash, so changing or removing the request password invalidates previously issued tokens.
function getSigningKey({ authSecret, passwordHash }: { authSecret: string; passwordHash: string }) {
  return deriveKeyWithHkdf({ key: authSecret, info: `${ACCESS_TOKEN_HKDF_INFO}:${passwordHash}` });
}

export async function issueDocumentRequestAccessToken({
  documentRequestId,
  passwordHash,
  authSecret,
  ttlMinutes,
  clock = systemClock,
}: {
  documentRequestId: string;
  passwordHash: string;
  authSecret: string;
  ttlMinutes: number;
  clock?: Clock;
}): Promise<{ accessToken: string }> {
  const nowSeconds = Math.floor(clock.now().epochMilliseconds / 1000);

  const accessToken = await sign(
    {
      documentRequestId,
      exp: nowSeconds + ttlMinutes * 60,
      iat: nowSeconds,
    },
    getSigningKey({ authSecret, passwordHash }),
    ACCESS_TOKEN_ALGORITHM,
  );

  return { accessToken };
}

export async function isDocumentRequestAccessTokenValid({
  accessToken,
  documentRequestId,
  passwordHash,
  authSecret,
  clock = systemClock,
}: {
  accessToken: string | undefined;
  documentRequestId: string;
  passwordHash: string;
  authSecret: string;
  clock?: Clock;
}): Promise<{ isValid: boolean }> {
  if (accessToken === undefined || accessToken === '') {
    return { isValid: false };
  }

  try {
    const payload = await verify(accessToken, getSigningKey({ authSecret, passwordHash }), {
      alg: ACCESS_TOKEN_ALGORITHM,
      exp: false,
      iat: false,
      nbf: false,
    });

    if (payload.documentRequestId !== documentRequestId) {
      return { isValid: false };
    }

    const nowSeconds = Math.floor(clock.now().epochMilliseconds / 1000);
    const isExpired = typeof payload.exp === 'number' && payload.exp <= nowSeconds;

    return { isValid: !isExpired };
  } catch (error) {
    if (error instanceof JwtTokenInvalid || error instanceof JwtTokenSignatureMismatched) {
      return { isValid: false };
    }

    throw error;
  }
}
