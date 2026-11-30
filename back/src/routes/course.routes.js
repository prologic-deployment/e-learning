const express = require("express");
const router = express.Router();
const { protect, authorize, stripAnswers, optionalAuth } = require("../middlewares/auth.middleware");
const { cacheConfig } = require("../middlewares/cache.middleware");
const upload = require("../config/multer");
const {
  createCourse,
  getAllCourses,
  getCourseFacets,
  setSale,
  getCourseById,
  updateCourse,
  deleteCourse,
  approveCourse,
  getAllCoursesForTrainer,
  enrollCourse,
  archiveCourse,
  restoreCourse
} = require("../controllers/course.controller");
const { getArchivedCourses } = require("../controllers/archived-course.controller");

// ✅ single definition (was registered twice before — first one won and leaked data)
router.get("/", cacheConfig.medium, getAllCourses);
// ✅ Public filter counts for the catalogue — declared before GET /:id
router.get("/facets", getCourseFacets); // not cached: counts must follow approvals immediately
router.get("/trainer/all", protect, authorize("trainer", "admin"), getAllCoursesForTrainer);
// ✅ Admin backoffice archived listing (frontend calls GET /courses/archived) —
// MUST be declared before GET /:id or "archived" would be swallowed as an :id.
router.get("/archived", protect, authorize("admin"), getArchivedCourses);

// ✅ PUBLIC course sheet — anonymous storefront works (safe fields only)
// optionalAuth: enrolled learners need the exam paper (answer key stripped);
// it runs before the cache so the per-user cache key is right.
router.get("/:id", optionalAuth, cacheConfig.short, getCourseById);
router.get("/:id/full", protect, authorize("trainer", "admin"), getCourseById);
router.patch("/:id/sale", protect, authorize("admin"), setSale);   // ✅ promotion (admin)

router.post("/", protect, authorize("trainer", "admin"), upload.single("bgImage"), createCourse);

router.put("/:id", protect, authorize("trainer", "admin"), upload.single("bgImage"), updateCourse);

router.delete("/:id", protect, authorize("trainer", "admin"), deleteCourse);

router.put("/:id/approve", protect, authorize("admin"), approveCourse);

// Trainers may also be learners, so they can enroll too
router.post("/:id/enroll", protect, authorize("user", "trainer"), enrollCourse);

router.patch('/:id/archive', protect, authorize('admin'), archiveCourse);
router.patch('/:id/restore', protect, authorize('admin'), restoreCourse);

module.exports = router;