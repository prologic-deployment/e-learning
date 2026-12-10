const User = require("../models/User");
const bcrypt = require("bcrypt");
const { sendEmail } = require("../services/email.service");
const config = require("../config/env");

// ================= UPDATE SON PROFIL (self-service) =================
exports.updateProfile = async (req, res) => {
  try {
    const userId = req.user._id; // depuis auth middleware
    const { firstname, lastname, email } = req.body;

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: "User not found" });

    if (firstname) user.firstname = firstname;
    if (lastname) user.lastname = lastname;
    if (email) user.email = email;

    // ✅ SECURITY FIX: profile updates no longer accept a password. Password
    // changes go through /api/auth/change-password which requires the current
    // password (this endpoint was a privilege side-channel).
    if (req.body.password) {
      return res.status(400).json({
        message: "Use /api/auth/change-password to change your password"
      });
    }

    await user.save();

    res.status(200).json({
      message: "Profile updated successfully",
      user: {
        id: user._id,
        firstname: user.firstname,
        lastname: user.lastname,
        email: user.email,
        role: user.role
      }
    });

  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// ================= UPDATE ROLE / STATUS (admin only) =================
const ALLOWED_ROLES = ["user", "trainer", "admin"];

exports.updateUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    const { role, isActive } = req.body;

    // ✅ SECURITY: validate the role against the platform enum — an invalid
    // value would otherwise be stored and poison every role check.
    if (role !== undefined && !ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({
        message: `Invalid role. Allowed values: ${ALLOWED_ROLES.join(", ")}`
      });
    }

    // ✅ SAFETY: an admin cannot demote/lock their own account (would lock
    // the whole platform out of the admin backoffice).
    if (req.user._id.toString() === id &&
        ((role !== undefined && role !== "admin") || isActive === false)) {
      return res.status(400).json({ message: "Admins cannot change their own role or lock their own account" });
    }

    const user = await User.findById(id);
    if (!user) return res.status(404).json({ message: "User not found" });

    // ✅ Non-approved (pending/rejected) trainer accounts must be handled via
    // the trainer-requests flow, not the users tab — block role changes there.
    if (["pending", "rejected"].includes(user.approvalStatus)) {
      return res.status(403).json({ message: "Cannot change role of a non-approved account" });
    }

    // ✅ Soft-deleted accounts are read-only history — flag, never edit.
    if (user.deletedAt) {
      return res.status(400).json({ message: "Cannot change the role of a deleted account" });
    }

    if (role) user.role = role;
    if (isActive !== undefined) user.isActive = isActive;

    await user.save();

    res.status(200).json({
      message: "User role/status updated successfully",
      user: {
        id: user._id,
        role: user.role,
        isActive: user.isActive
      }
    });

  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// ================= DELETE USER (admin only, soft delete) =================
// ✅ SOFT DELETE: the account is flagged, never removed. Enrollments,
// purchases, reviews, certificates and courses stay intact so the platform
// keeps its history and certificates keep resolving the account.
exports.deleteUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (req.user._id.toString() === id) {
      return res.status(400).json({ message: "Admins cannot delete their own account" });
    }

    // tokenVersion is select:false — load it so live sessions can be revoked.
    const user = await User.findById(id).select("+tokenVersion");
    if (!user) return res.status(404).json({ message: "User not found" });

    if (user.deletedAt) {
      return res.status(400).json({ message: "This account is already deleted" });
    }

    user.deletedAt = new Date();
    user.deletedBy = req.user._id;
    user.isActive = false;
    user.tokenVersion = (user.tokenVersion || 0) + 1; // revoke existing sessions
    await user.save();

    res.status(200).json({
      message: "User deleted successfully",
      softDeleted: true,
      user: { id: user._id, deletedAt: user.deletedAt }
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// ================= RESTORE USER (admin only) =================
// ✅ Reverses a soft delete: clears the deletion flag, re-activates the
// account so it can sign in again. History (enrollments, purchases, etc.)
// was never removed, so nothing else needs to be rebuilt.
exports.restoreUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (req.user._id.toString() === id) {
      return res.status(400).json({ message: "Admins cannot restore their own account" });
    }

    const user = await User.findById(id);
    if (!user) return res.status(404).json({ message: "User not found" });

    if (!user.deletedAt) {
      return res.status(400).json({ message: "This account is not deleted" });
    }

    user.deletedAt = null;
    user.deletedBy = null;
    user.isActive = true;
    await user.save();

    res.status(200).json({
      message: "User restored successfully",
      user: { id: user._id, deletedAt: user.deletedAt, isActive: user.isActive }
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.createTrainer = async (req, res) => {
  try {
    // ✅ Defense-in-depth: route also has authorize("admin") but normalize here too
    const role = Array.isArray(req.user.role) ? req.user.role[0] : req.user.role;
    if (role !== "admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const { firstname, lastname, email, password, dateOfBirth } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: "Email already exists" });
    }

    const trainer = new User({
      firstname, lastname, email, password,
      role: "trainer", dateOfBirth
    });

    await trainer.save();

    // 📧 Email credentials — link instead of raw password when possible
    await sendEmail({
      to: email,
      subject: "🎓 Bienvenue — Vos identifiants Trainer",
      html: `
        <h2>Bienvenue ${firstname} ${lastname} ! 👋</h2>
        <p>Votre compte <strong>Trainer</strong> a été créé sur la plateforme E-Learning.</p>
        <div style="background:#f5f5f5;padding:20px;border-radius:8px;margin:20px 0;">
          <h3>🔐 Vos identifiants de connexion</h3>
          <p><strong>Email :</strong> ${email}</p>
          <p><strong>Mot de passe temporaire :</strong> ${password}</p>
        </div>
        <p style="color:red;">⚠️ Ce mot de passe est temporaire — changez-le dès la première connexion !</p>
        <a href="${config.frontendUrl}/profile-authentication" 
           style="background:#0032A1;color:#FFFFFF;padding:14px 26px;text-decoration:none;border-radius:10px;display:inline-block;font-weight:700;">
          🚀 Se connecter
        </a>
      `
    });

    res.status(201).json({
      message: "Trainer created successfully",
      trainer: {
        id: trainer._id, firstname: trainer.firstname,
        lastname: trainer.lastname, email: trainer.email, role: trainer.role
      }
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};


exports.updateAvatar = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    const avatarUrl = `/uploads/avatars/${req.file.filename}`;

    await User.findByIdAndUpdate(req.user._id, { avatar: avatarUrl });

    res.status(200).json({ message: "Avatar updated", avatarUrl });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// ================= CREATE ADMIN ACCOUNT (admin only) =================
const crypto = require("crypto");

function generateTempPassword() {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const all = upper + lower + digits;
  let pwd = "";
  pwd += upper[Math.floor(Math.random() * upper.length)];
  pwd += lower[Math.floor(Math.random() * lower.length)];
  pwd += digits[Math.floor(Math.random() * digits.length)];
  for (let i = 0; i < 9; i++) pwd += all[Math.floor(Math.random() * all.length)];
  // shuffle
  return pwd.split("").sort(() => Math.random() - 0.5).join("");
}

exports.createAdmin = async (req, res) => {
  try {
    const { firstname, lastname, email } = req.body || {};
    if (!firstname || !lastname || !email) {
      return res.status(400).json({ message: "firstname, lastname and email are required" });
    }

    const existing = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ message: "An account with this email already exists" });
    }

    const password = generateTempPassword();

    const user = await User.create({
      firstname: String(firstname).trim(),
      lastname: String(lastname).trim(),
      email: String(email).toLowerCase().trim(),
      dateOfBirth: new Date("1990-01-01"),
      password,
      role: "admin",
      approvalStatus: "approved",
      isActive: true
    });

    // Send credentials by email (best-effort: account is created even if SMTP fails)
    try {
      await sendEmail({
        to: user.email,
        subject: "Your Prologic Academy admin account",
        html: `
          <h1 style="margin:0 0 14px; font-size:22px; line-height:1.3;">Welcome to Prologic Academy</h1>
          <p style="margin:0 0 18px;">An administrator account has been created for you. Use the credentials below to sign in:</p>
          <div style="margin:0 0 18px; padding:18px; background:#EEF2FA; border:1px solid #B9C8EE; border-radius:12px;">
            <p style="margin:0 0 8px;"><strong>Email:</strong> ${user.email}</p>
            <p style="margin:0;"><strong>Password:</strong> ${password}</p>
          </div>
          <p style="margin:0 0 18px;">Please change your password after your first sign-in.</p>
          <p style="margin:0;"><a href="${config.frontendUrl}/profile-authentication">Sign in to Prologic Academy</a></p>
        `
      });
    } catch (e) {
      console.log("❌ Erreur envoi mail credentials:", e);
    }

    res.status(201).json({
      message: "Admin account created; credentials sent by email",
      user: { id: user._id, firstname: user.firstname, lastname: user.lastname, email: user.email, role: user.role }
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};
