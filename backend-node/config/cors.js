// CORS origins are configured with comma-separated env vars so the same code
// works for local dev and deployed frontends without hardcoded hosts.
// CORS_ORIGINS is the documented name; CORS_ORIGIN is accepted for backwards
// compatibility with older deployments.
function parseOrigins(raw) {
  if (!raw || raw === '*') return '*';
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function getHttpCorsOrigin() {
  return parseOrigins(process.env.CORS_ORIGINS || process.env.CORS_ORIGIN || '*');
}

function getSocketCorsOrigin() {
  return parseOrigins(
    process.env.SOCKET_CORS_ORIGIN ||
      process.env.CORS_ORIGINS ||
      process.env.CORS_ORIGIN ||
      '*',
  );
}

module.exports = { getHttpCorsOrigin, getSocketCorsOrigin };
