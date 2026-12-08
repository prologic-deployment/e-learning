const User = require("../models/User");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const { sendEmail } = require('../services/email.service');
const { createNotification } = require('../services/notification.service');
const config = require('../config/env');

// Notify every admin that a trainer sign-up is waiting for review
async function notifyAdminsOfTrainerRequest(trainer) {
  const admins = await User.find({ role: "admin", isActive: true }).select("_id");
  await Promise.all(admins.map(a => createNotification(
    a._id,
    "TRAINER_REQUEST",
    "New trainer request",
    `${trainer.firstname} ${trainer.lastname} (${trainer.email}) signed up as a trainer and is waiting for approval.`,
    { userId: trainer._id }
  )));
}

const signToken = (user) =>
  jwt.sign(
    { id: user._id, role: user.role, tokenVersion: user.tokenVersion || 0 },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );

// ===== REGISTER =====
exports.register = async (req, res, next) => {
  try {
    // ✅ SECURITY: the client can only ask for "user" or "trainer".
    // - "user"    → active learner account
    // - "trainer" → trainer account LOCKED as "pending" until an admin approves
    //               it (no sign-in before that), see admin trainer-requests.
    // Admin / manager accounts are never self-assignable.
    const { firstname, lastname, email, password, dateOfBirth, phone } = req.body;
    const wantsTrainer = req.body.role === "trainer";
    const forbiddenRole = req.body.role && !["user", "trainer"].includes(req.body.role);

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ success: false, message: "Email already exists" });
    }

    const user = new User({
      firstname, lastname, email, password,
      role: wantsTrainer ? "trainer" : "user",
      approvalStatus: wantsTrainer ? "pending" : "approved",
      dateOfBirth, phone
    });
    await user.save();

    if (forbiddenRole) {
      console.warn(`🚨 Registration attempt with elevated role rejected: ${email}`);
    }

    if (wantsTrainer) {
      // Let every admin know there is a request to review (best effort)
      notifyAdminsOfTrainerRequest(user).catch(() => { });
      return res.status(201).json({
        success: true,
        pendingApproval: true,
        message: "Trainer account created. An administrator must approve it before you can sign in.",
        data: { id: user._id, firstname, lastname, email, role: "trainer", approvalStatus: "pending" }
      });
    }

    // Learner accounts are active right away: return a session (same shape as
    // /login) so the app signs them in and opens their dashboard directly.
    const token = signToken({ _id: user._id, role: "user", tokenVersion: user.tokenVersion || 0 });
    res.status(201).json({
      success: true,
      message: "User registered successfully",
      data: {
        id: user._id, firstname, lastname, email, role: "user",
        token,
        user: { id: user._id, firstname, lastname, email, role: "user" }
      }
    });
  } catch (error) {
    next(error);
  }
};

// ===== LOGIN =====
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select("+password");

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid email or password"
      });
    }

    // Vérifier blocage login
    if (user.loginBlockedUntil && user.loginBlockedUntil > Date.now()) {
      const remainingMs = user.loginBlockedUntil - Date.now();
      const remainingMin = Math.ceil(remainingMs / 60000);
      return res.status(403).json({
        success: false,
        message: `Account temporarily blocked. Try again in ${remainingMin} minute(s).`
      });
    }

    const isMatch = await user.comparePassword(password);

    if (!isMatch) {
      user.loginAttempts += 1;
      if (user.loginAttempts >= 5) {
        user.loginBlockedUntil = new Date(Date.now() + 10 * 60 * 1000);
        user.loginAttempts = 0;
      }
      await user.save();
      return res.status(400).json({
        success: false,
        message: "Invalid email or password"
      });
    }

    // ✅ Soft-deleted accounts can never sign in again. Checked after the
    // password so the status is not revealed to someone who does not own it.
    if (user.deletedAt) {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_DELETED",
        message: "This account has been deleted. Please contact the Prologic Academy team."
      });
    }

    // ✅ Trainer accounts awaiting / refused admin approval stay locked.
    // Checked only after the password matched, so the status is never
    // revealed to someone who does not own the account.
    if (user.approvalStatus === "pending") {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_PENDING",
        message: "Your trainer account is awaiting approval by an administrator. You'll be able to sign in once it is approved."
      });
    }
    if (user.approvalStatus === "rejected") {
      return res.status(403).json({
        success: false,
        code: "ACCOUNT_REJECTED",
        message: "Your trainer application was not approved. Please contact the Prologic Academy team."
      });
    }

    // ✅ Reset tentatives
    user.loginAttempts = 0;
    user.loginBlockedUntil = null;

    // ✅ Normalize role (legacy accounts may still hold an array)
    const userRole = Array.isArray(user.role) ? user.role[0] : user.role;
    if (Array.isArray(user.role)) {
      user.role = userRole;
    }

    await user.save();

    // ✅ Single-step login: valid credentials issue the session token directly
    // (no OTP step). Brute force is still limited by loginLimiter (per IP) and
    // the per-account lockout above (5 failures → 10 min).
    const token = signToken({ _id: user._id, role: userRole, tokenVersion: user.tokenVersion || 0 });

    res.status(200).json({
      success: true,
      message: "Login successful",
      data: {
        token,
        user: {
          id: user._id,
          firstname: user.firstname,
          lastname: user.lastname,
          email: user.email,
          role: userRole
        }
      }
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      // ✅ prod/preprod: never leak internals to the client
      message: config.prodLike ? "Server error" : error.message
    });
  }
};

// ===== FORGOT PASSWORD =====
exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    // ✅ SECURITY: always answer the same way — no account enumeration.
    const genericResponse = { success: true, message: "If that account exists, a reset link has been sent" };

    const user = await User.findOne({ email });
    // Deleted accounts get the same generic answer — no reset, no enumeration.
    if (!user || user.deletedAt) {
      return res.status(200).json(genericResponse);
    }

    const resetToken = crypto.randomBytes(32).toString("hex");

    // ✅ SECURITY: store only the SHA-256 HASH of the token — a DB leak cannot
    // be replayed as valid reset links.
    user.resetPasswordToken = crypto.createHash("sha256").update(resetToken).digest("hex");
    user.resetPasswordExpires = Date.now() + 10 * 60 * 1000;

    await user.save();

    const resetLink = `${config.frontendUrl}/reset-password/${resetToken}`;

    // ✅ Envoyer en arrière-plan
    sendEmail({
      to: user.email,
      subject: 'Reset Your Password',
      html: `
        <h2 style="margin:0 0 14px; font-size:20px; color:#0B1526;">Password reset request</h2>
        <p style="margin:0 0 14px;">Hello <strong>${user.firstname}</strong>,</p>
        <p style="margin:0 0 22px; color:#5B6883;">
          We received a request to reset the password of your Prologic Academy account.
        </p>
        <a href="${resetLink}"
           style="display:inline-block; background:#0032A1; color:#FFFFFF; padding:14px 26px;
                  border-radius:10px; text-decoration:none; font-weight:700; font-size:14px;">
          Reset my password
        </a>
        <p style="margin:22px 0 8px; font-size:13px; color:#5B6883;">
          This link expires in <strong>10 minutes</strong>.
        </p>
        <p style="margin:0; font-size:13px; color:#5B6883;">
          If you did not request this, no action is needed &mdash; your password stays unchanged.
        </p>
      `
    }).catch(err => console.error('❌ Email error:', err.message));

    res.json(genericResponse);

  } catch (error) {
    console.error('forgotPassword error:', error.message);
    res.status(500).json({ message: "Server error" });
  }
};

// ===== RESET PASSWORD =====
exports.resetPassword = async (req, res) => {
  try {
    const { token } = req.params;
    const { newPassword, password } = req.body;
    const pwd = newPassword || password;

    if (!pwd) {
      return res.status(400).json({ message: "New password is required" });
    }

    // Token is stored hashed — hash the presented token before lookup
    const user = await User.findOne({
      resetPasswordToken: crypto.createHash("sha256").update(token).digest("hex"),
      resetPasswordExpires: { $gt: Date.now() },
      deletedAt: null
    });

    if (!user) {
      return res.status(400).json({ message: "Invalid or expired token" });
    }

    user.password = pwd;
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    // ✅ Invalidate every existing session after a password reset
    user.tokenVersion = (user.tokenVersion || 0) + 1;

    await user.save();

    // ✅ Envoyer en arrière-plan
    sendEmail({
      to: user.email,
      subject: '🔐 Password Changed Successfully',
      html: `
        <h2 style="margin:0 0 14px; font-size:20px; color:#0B1526;">Password changed</h2>
        <p style="margin:0 0 14px;">Hello <strong>${user.firstname}</strong>,</p>
        <p style="margin:0 0 18px; color:#5B6883;">
          Your Prologic Academy password has been changed successfully.
        </p>
        <div style="background:#EEF2FA; border-left:3px solid #0032A1; padding:14px 16px;
                    border-radius:8px; margin:0 0 18px;">
          <p style="margin:0; font-size:13px; color:#5B6883;">
            Date: <strong style="color:#0B1526;">${new Date().toLocaleString()}</strong>
          </p>
        </div>
        <p style="margin:0; font-size:13px; color:#5B6883;">
          If you did not make this change, contact us immediately.
        </p>
      `
    }).catch(err => console.error('❌ Email error:', err.message));

    res.json({ success: true, message: "Password updated successfully" });

  } catch (error) {
    console.error('resetPassword error:', error.message);
    res.status(500).json({ message: "Server error" });
  }
};

// ===== CHANGE PASSWORD =====
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user.id).select("+password");

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Current password incorrect" });
    }

    user.password = newPassword;
    // ✅ Invalidate every existing session after a password change
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    // ✅ Envoyer en arrière-plan
    sendEmail({
      to: user.email,
      subject: '🔐 Password Changed Successfully',
      html: `
        <h2 style="margin:0 0 14px; font-size:20px; color:#0B1526;">Password changed</h2>
        <p style="margin:0 0 14px;">Hello <strong>${user.firstname}</strong>,</p>
        <p style="margin:0 0 18px; color:#5B6883;">
          Your Prologic Academy password has been changed successfully.
        </p>
        <div style="background:#EEF2FA; border-left:3px solid #0032A1; padding:14px 16px;
                    border-radius:8px; margin:0 0 18px;">
          <p style="margin:0; font-size:13px; color:#5B6883;">
            Date: <strong style="color:#0B1526;">${new Date().toLocaleString()}</strong>
          </p>
        </div>
        <p style="margin:0; font-size:13px; color:#5B6883;">
          If you did not make this change, contact us immediately.
        </p>
      `
    }).catch(err => console.error('❌ Email error:', err.message));

    res.json({ message: "Password changed successfully" });
  } catch (error) {
    console.error("changePassword error:", error.message);
    // ✅ prod/preprod: never leak internals to the client
    res.status(500).json({ message: config.prodLike ? "Server error" : error.message });
  }
};