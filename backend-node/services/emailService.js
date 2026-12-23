const nodemailer = require('nodemailer');

let transporter = null;

function isEmailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.EMAIL_FROM);
}

function getTransporter() {
  if (transporter) return transporter;

  const port = Number(process.env.SMTP_PORT) || 587;
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === 'true'
    : port === 465;
  const auth = process.env.SMTP_USER
    ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    : undefined;

  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth,
  });
  return transporter;
}

async function sendPasswordResetEmail({ to, resetUrl, expiresInMinutes = 30 }) {
  if (!isEmailConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      // Never log a reset link in production.
      console.error(
        '[EMAIL] Email transport is not configured (SMTP_HOST/EMAIL_FROM); password reset email was not sent.',
      );
      return { delivered: false };
    }

    console.warn(
      '[EMAIL] Email transport is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and EMAIL_FROM to send real email.',
    );
    // Dev-only fallback: server console only, never returned to the frontend.
    console.log(`[EMAIL] Development password reset link for ${to}: ${resetUrl}`);
    return { delivered: false };
  }

  const subject = 'Reset your LogiX password';
  const text =
    `We received a request to reset your password. Open this link within the next ${expiresInMinutes} minutes:\n\n` +
    `${resetUrl}\n\nIf you did not request this, you can ignore this email.`;
  const html =
    `<p>We received a request to reset your password.</p>` +
    `<p><a href="${resetUrl}">Reset your password</a></p>` +
    `<p>This link expires in ${expiresInMinutes} minutes. If you did not request this, you can ignore this email.</p>`;

  await getTransporter().sendMail({
    from: process.env.EMAIL_FROM,
    to,
    subject,
    text,
    html,
  });
  return { delivered: true };
}

module.exports = { sendPasswordResetEmail, isEmailConfigured };
