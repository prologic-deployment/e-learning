/**
 * 🏭 PRODUCTION SEED — reference data every environment needs.
 *
 *   npm run seed:prod
 *
 * What it does (idempotent — safe to run on every deploy):
 *   1. Upserts course categories & sub-categories (seeder/data/categories.js)
 *   2. Creates the badge definitions (initBadges)
 *   3. Creates the super user account from .env if it does not exist yet
 *
 * What it never does: delete or overwrite data, reset passwords, or create
 * test users/courses. Allowed in every NODE_ENV, including production.
 * When ADMIN_EMAIL / ADMIN_PASSWORD are not set, nothing is created and the
 * seed still completes — the same rule the server follows at boot.
 *
 * Super user variables (back/.env):
 *   ADMIN_EMAIL=admin@yourcompany.tn      required to create the account
 *   ADMIN_PASSWORD=...                    ≥ 8 chars, 1 uppercase, 1 digit
 *   ADMIN_FIRSTNAME=Platform              optional
 *   ADMIN_LASTNAME=Admin                  optional
 *   ADMIN_DATE_OF_BIRTH=1990-01-01        optional
 *   ADMIN_PHONE=+216...                   optional
 */
const Badge = require('../src/models/Badge');
const { initBadges } = require('../src/services/badge.service');
const { ensureSuperUser } = require('../src/services/superUser.service');
const { COLORS, log, step, count, seedCategories } = require('./lib/common');

async function seedBadges() {
  log(COLORS.cyan, '\n🏅 Seeding badge definitions...');
  await initBadges();
  count('badges', await Badge.countDocuments());
}

async function ensureAdmin() {
  log(COLORS.cyan, '\n🔐 Checking the super user account...');
  const result = await ensureSuperUser();

  if (result.created) {
    count('super user created', result.email);
    log(COLORS.dim, '  Remove ADMIN_PASSWORD from .env once you have signed in and changed it.');
    return;
  }
  if (result.reason === 'exists') {
    step(`${result.email} already exists — left unchanged`);
    return;
  }
  if (result.reason === 'error') {
    log(COLORS.yellow, `  ⚠️  Super user not seeded: ${result.error}`);
    return;
  }
  step('ADMIN_EMAIL / ADMIN_PASSWORD not set — nothing to do');
}

async function run() {
  await seedCategories();
  await seedBadges();
  await ensureAdmin();
}

module.exports = { run, seedBadges };
