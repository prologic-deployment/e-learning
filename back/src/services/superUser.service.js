/**
 * 👑 Super user bootstrap.
 *
 * Creates the platform super user (admin) from the environment:
 *
 *   ADMIN_EMAIL=admin@yourcompany.tn      required
 *   ADMIN_PASSWORD=...                    required (≥ 8 chars, 1 uppercase, 1 digit)
 *   ADMIN_FIRSTNAME=Platform              optional
 *   ADMIN_LASTNAME=Admin                  optional
 *   ADMIN_DATE_OF_BIRTH=1990-01-01        optional
 *   ADMIN_PHONE=+216...                   optional
 *
 * Idempotent and silent: when the variables are absent, or the account already
 * exists, nothing happens — startup and seeding are never blocked by this.
 * Runs at boot (server.js) and from the production seeder.
 */
const User = require("../models/User");

async function ensureSuperUser() {
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";

  // Only seed when both values are provided.
  if (!email || !password) {
    return { created: false, reason: "not-configured" };
  }

  try {
    const existing = await User.findOne({ email }).select("_id role");
    if (existing) {
      return { created: false, reason: "exists", email };
    }

    await User.create({
      firstname: process.env.ADMIN_FIRSTNAME || "Platform",
      lastname: process.env.ADMIN_LASTNAME || "Admin",
      email,
      password, // hashed by the User pre-save hook
      dateOfBirth: new Date(process.env.ADMIN_DATE_OF_BIRTH || "1990-01-01"),
      phone: process.env.ADMIN_PHONE || undefined,
      role: ["admin"],
      isActive: true,
    });

    return { created: true, reason: "created", email };
  } catch (error) {
    // A bad ADMIN_PASSWORD or a transient DB error must not stop the server.
    return { created: false, reason: "error", email, error: error.message };
  }
}

module.exports = { ensureSuperUser };
