const nodemailer = require("nodemailer");
const fs = require("fs");
const path = require("path");
const config = require("../config/env");

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST, // smtp.office365.com
  port: Number(process.env.EMAIL_PORT), // 587
  secure: false, // MUST be false for port 587 (STARTTLS)
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
  tls: {
    ciphers: "TLSv1.2",
  },
});

// Official Prologic Academy logo, attached inline (CID) so every client shows
// it without needing remote images to load.
const LOGO_PATH = path.join(__dirname, "../assets/brand/prologic-academy-logo.png");
const LOGO_CID = "prologic-academy-logo";

const BRAND_BLUE = "#0032A1";
const INK = "#0B1526";
const MUTED = "#5B6883";
const YEAR = new Date().getFullYear();

/** Designed shell around every email: logo header, white card, blue footer. */
function brandShell(bodyHtml) {
  const home = config.frontendUrl;
  const host = home.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>Prologic Academy</title>
  <style>
    body { margin: 0 !important; padding: 0 !important; background: #EEF2FA; }
    img { border: 0; outline: none; text-decoration: none; }
    table { border-collapse: collapse; }
    .pa-body h1, .pa-body h2, .pa-body h3 { color: ${INK}; font-weight: 700; margin: 0 0 14px; }
    .pa-body h1 { font-size: 24px; line-height: 1.3; }
    .pa-body h2 { font-size: 20px; line-height: 1.35; }
    .pa-body h3 { font-size: 16px; line-height: 1.4; }
    .pa-body p { margin: 0 0 14px; }
    .pa-body a { color: ${BRAND_BLUE}; }
    .pa-body strong { color: ${INK}; }
    @media only screen and (max-width: 620px) {
      .pa-card { width: 100% !important; max-width: 100% !important; border-radius: 0 !important; }
      .pa-pad { padding-left: 20px !important; padding-right: 20px !important; }
      .pa-outer { padding: 0 !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background:#EEF2FA;">
  <div style="display:none; max-height:0; overflow:hidden; opacity:0; color:transparent;">Prologic Academy</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="pa-outer"
         style="background:#EEF2FA; padding:28px 12px; font-family:'Segoe UI',Arial,Helvetica,sans-serif;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" class="pa-card"
               style="width:600px; max-width:600px; background:#FFFFFF; border-radius:16px;
                      overflow:hidden; border:1px solid #DDE5F4;">
          <tr>
            <td style="height:6px; background:${BRAND_BLUE}; font-size:0; line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td class="pa-pad" style="padding:24px 32px; border-bottom:1px solid #E6ECF8;">
              <a href="${home}" style="text-decoration:none; display:inline-block;">
                <img src="cid:${LOGO_CID}" alt="Prologic Academy" width="172"
                     style="display:block; width:172px; max-width:100%; height:auto;">
              </a>
            </td>
          </tr>
          <tr>
            <td class="pa-pad pa-body"
                style="padding:30px 32px 34px; color:${INK}; font-family:'Segoe UI',Arial,Helvetica,sans-serif;
                       font-size:15px; line-height:1.65;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td class="pa-pad" style="padding:22px 32px 24px; background:${BRAND_BLUE};
                       font-family:'Segoe UI',Arial,Helvetica,sans-serif; color:#D7E2FF;
                       font-size:12px; line-height:1.7;">
              <div style="font-size:13px; font-weight:700; color:#FFFFFF; letter-spacing:0.3px;">
                &copy; ${YEAR} Prologic Academy &mdash; All rights reserved.
              </div>
              <div style="margin-top:8px;">
                <a href="mailto:prologic@prologic.com.tn" style="color:#D7E2FF; text-decoration:none;">prologic@prologic.com.tn</a>
                &middot;
                <a href="${home}" style="color:#FFFFFF; text-decoration:underline;">${host}</a>
              </div>
            </td>
          </tr>
        </table>
        <div style="max-width:600px; margin:14px auto 0; font-family:'Segoe UI',Arial,Helvetica,sans-serif;
                    font-size:11px; line-height:1.6; color:${MUTED}; text-align:center;">
          You are receiving this email from Prologic Academy.
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** Inline logo attachment, skipped harmlessly when the asset is missing. */
function logoAttachments() {
  return fs.existsSync(LOGO_PATH)
    ? [{ filename: "prologic-academy-logo.png", path: LOGO_PATH, cid: LOGO_CID }]
    : [];
}

exports.sendOTPEmail = async (to, otp) => {
  await exports.sendEmail({
    to,
    subject: "Your verification code",
    html: `
      <h1 style="margin:0 0 14px; font-size:22px; line-height:1.3; color:${INK};">Your verification code</h1>
      <p style="margin:0 0 18px; color:${MUTED};">
        Enter the code below to finish signing in to your Prologic Academy account.
      </p>
      <div style="margin:0 0 18px; padding:18px; background:#EEF2FA; border:1px dashed #B9C8EE;
                  border-radius:12px; text-align:center;">
        <span style="display:inline-block; font-family:'Courier New',Courier,monospace; font-size:30px;
                     font-weight:700; letter-spacing:8px; color:${BRAND_BLUE};">${otp}</span>
      </div>
      <p style="margin:0; color:${MUTED}; font-size:13px;">
        This code expires in <strong>5 minutes</strong>. If you did not request it, you can safely ignore this email.
      </p>
    `,
  });
  // ✅ LOG HYGIENE: the OTP code is never written to logs
};

exports.sendEmail = async ({ to, subject, html }) => {
  try {
    await transporter.sendMail({
      from: `"Prologic Academy" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      html: brandShell(html),
      attachments: logoAttachments(),
    });
    console.log(`✅ Email envoyé à ${to}`);
  } catch (error) {
    console.log("❌ Erreur envoi mail:", error);
    throw error;
  }
};
