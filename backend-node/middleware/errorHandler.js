// PostgreSQL/network errors that mean the database is temporarily unavailable.
// These should return a clean 503 instead of crashing or hanging the request.
function isDatabaseUnavailable(err) {
  if (!err) return false;
  const code = String(err.code || '');
  if (
    code.startsWith('08') ||
    ['57P01', '57P02', '57P03', '53300', '57014'].includes(code) ||
    ['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'EHOSTUNREACH', 'EPIPE'].includes(code)
  ) {
    return true;
  }
  const message = String(err.message || '');
  return (
    /timeout exceeded when trying to connect/i.test(message) ||
    /connection terminated unexpectedly/i.test(message) ||
    /client has encountered a connection error/i.test(message) ||
    /connection timeout/i.test(message) ||
    /query read timeout/i.test(message)
  );
}

function mapDatabaseError(err) {
  const code = String(err?.code || '');
  if (code === '23505') {
    return { status: 409, message: 'A record with these details already exists' };
  }
  if (code === '23503') {
    return { status: 400, message: 'Invalid reference: related record was not found' };
  }
  if (code === '23502') {
    return { status: 400, message: 'A required field is missing' };
  }
  if (code === '23514') {
    return { status: 400, message: 'Invalid input value' };
  }
  if (code === '22P02' || code === '22007' || code === '22008' || code === '22003') {
    return { status: 400, message: 'Invalid input format' };
  }
  if (code === '42P01' || code === '42703' || code === '42883') {
    // Schema mismatch is a server-side bug, never expose SQL details.
    return { status: 500, message: 'Internal server error' };
  }
  return null;
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = Number(err?.status || err?.statusCode) || 500;
  let message = status < 500 && err?.message ? String(err.message) : 'Internal server error';

  if (isDatabaseUnavailable(err)) {
    status = 503;
    message = 'Database temporarily unavailable. Please try again later.';
  } else {
    const mapped = mapDatabaseError(err);
    if (mapped) {
      status = mapped.status;
      message = mapped.message;
    } else if (err?.type === 'entity.parse.failed') {
      status = 400;
      message = 'Invalid JSON body';
    } else if (status >= 500) {
      status = 500;
      message = 'Internal server error';
    }
  }

  // Server-side diagnostics only; never log request bodies, headers or tokens.
  console.error('[ERROR]', {
    method: req?.method,
    url: req?.originalUrl,
    status,
    message: err?.message,
    code: err?.code,
    detail: err?.detail,
    stack: err?.stack,
  });

  res.status(status).json({ message });
}

module.exports = errorHandler;
