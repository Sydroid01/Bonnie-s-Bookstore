// Sends password-reset emails.
// With SMTP_HOST (+ SMTP_USER / SMTP_PASS) set and `npm install` done, real mail is sent through nodemailer.
// Without SMTP settings the reset link is printed in the server console so you can test locally.
let transporter = null;
if (process.env.SMTP_HOST) {
  try {
    const nodemailer = require('nodemailer');
    const port = Number(process.env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST, port, secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
    });
  } catch (e) { console.error('SMTP_HOST is set but nodemailer is not installed. Run: npm install'); }
}
const FROM = process.env.MAIL_FROM || 'Bonnie\u2019s Bookstore <no-reply@bonnies.local>';

async function sendResetEmail(to, link, minutes) {
  if (!transporter) {
    console.log(`\n[password reset] Link for ${to} (valid ${minutes} minutes):\n${link}\n(Set SMTP_HOST, SMTP_USER, SMTP_PASS and MAIL_FROM to send real emails.)\n`);
    return;
  }
  const text = `Someone asked to reset the password for your Bonnie\u2019s Bookstore account.\n\nChoose a new password here (the link works for ${minutes} minutes):\n${link}\n\nIf this wasn\u2019t you, you can ignore this email - your password will stay the same.`;
  const html = `<p>Someone asked to reset the password for your Bonnie\u2019s Bookstore account.</p><p><a href="${link}">Choose a new password</a> (the link works for ${minutes} minutes).</p><p>If this wasn\u2019t you, you can ignore this email - your password will stay the same.</p>`;
  await transporter.sendMail({ from: FROM, to, subject: 'Reset your Bonnie\u2019s Bookstore password', text, html });
}
module.exports = { sendResetEmail };
