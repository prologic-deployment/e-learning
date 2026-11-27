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

/** Wrap any email body in the branded shell: logo header + address footer. */
function brandShell(bodyHtml) {
  const home = config.frontendUrl;
  return `
    <div style="background:#F4F6FB; padding:24px 12px; font-family:Arial,Helvetica,sans-serif;">
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%"
             style="max-width:600px; margin:0 auto; background:#FFFFFF; border-radius:12px; overflow:hidden; border:1px solid #E3E8F4;">
        <tr>
          <td style="padding:22px 28px; border-bottom:1px solid #E3E8F4;">
            <a href="${home}" style="text-decoration:none; display:inline-block;">
              <img src="cid:${LOGO_CID}" alt="Prologic Academy" width="168"
                   style="display:block; width:168px; max-width:100%; height:auto; border:0;">
            </a>
          </td>
        </tr>
        <tr>
          <td style="padding:26px 28px; color:#0B0D12; font-size:14px; line-height:1.6;">
            ${bodyHtml}
          </td>
        </tr>
        <tr>
          <td style="padding:16px 28px; background:#0B0D12; color:#9DB4EE; font-size:11px; line-height:1.6;">
            Prologic Academy — 2, Rue Apollo XI, 1082 Tunis, Mahrajene · prologic@prologic.com.tn<br>
            <a href="${home}" style="color:#9DB4EE; text-decoration:none;">${home.replace(/^https?:\/\//, "")}</a>
          </td>
        </tr>
      </table>
    </div>
  `;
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
    subject: "Your OTP Code",
    html: `
      <h2>🔐 Your Login OTP</h2>
      <p>Your verification code is:</p>
      <h1 style="color:#1E3A8A; letter-spacing:4px;">${otp}</h1>
      <p>This code expires in 5 minutes.</p>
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
