export function authSettings({
  nodeEnv = 'development',
  jwtSecret,
  csrfSecret,
  authTtlSeconds = 3600,
} = {}) {
  const prefix = nodeEnv === 'production' ? '__Host-' : '';
  return {
    jwtSecret,
    csrfSecret,
    authTtlSeconds,
    names: {
      auth: `${prefix}cloudledger-session`,
      csrf: `${prefix}cloudledger-csrf`,
      anonymous: `${prefix}cloudledger-visitor`,
    },
    cookie: {
      httpOnly: true,
      secure: nodeEnv === 'production',
      sameSite: 'lax',
      path: '/',
    },
  };
}
