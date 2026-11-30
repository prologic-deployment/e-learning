const express = require("express");
const router = express.Router();
const { protect, authorize } = require("../middlewares/auth.middleware");
const { aiLimiter } = require("../middlewares/rateLimiter");
const {
  addQuizToLesson,
  addQuiz2ToLesson,
  submitLessonQuiz,
  startLessonQuiz,
  addFinalExam,
  submitFinalExam,
  startFinalExam,
  getFinalExam,
  submitLessonQuiz2,
  getAllQuizResults,
  resetQuizAttempts,
  deleteQuizFromLesson,
  deleteQuiz2FromLesson,
  deleteFinalExam
} = require("../controllers/quiz.controller");

router.post("/lesson/:lessonId", protect, authorize("trainer", "admin"), addQuizToLesson);
// ✅ MISSING ROUTE FIX: trainer & admin dashboards call POST /quiz/lesson/:id/quiz2
// to create "Quiz 2" — the controller existed but was never wired to a route,
// so quiz2 creation from the UI returned 404 ("Route introuvable").
router.post("/lesson/:lessonId/quiz2", protect, authorize("trainer", "admin"), addQuiz2ToLesson);
// ✅ Server-issued deadline for a timed quiz (no-op when the trainer set no timer)
router.post("/lesson/:lessonId/start", protect, startLessonQuiz);
router.post("/lesson/:lessonId/submit", protect, aiLimiter, submitLessonQuiz);
router.post("/lesson/:lessonId/submit/quiz2", protect, aiLimiter, submitLessonQuiz2);
// ✅ Exam paper for the course viewer (enrolled learners, owner, admin)
router.get("/final/:courseId", protect, getFinalExam);
// ✅ Server-issued deadline for a timed final exam (no-op when untimed)
router.post("/final/:courseId/start", protect, startFinalExam);
router.post("/final/:courseId/submit", protect, aiLimiter, submitFinalExam);
// ✅ MISSING ROUTE FIX: trainer & admin dashboards call POST /quiz/final/:courseId
// to create/save the final exam — previously only the submit route existed,
// so exam creation from the UI 404'd.
router.post("/final/:courseId", protect, authorize("trainer", "admin"), addFinalExam);
router.get("/results/all", protect, authorize("admin", "trainer"), getAllQuizResults);
// ✅ "Contact your trainer to reset" — trainer/admin resets ONE learner's counter
router.patch("/attempts/reset", protect, authorize("trainer", "admin"), resetQuizAttempts);
router.delete("/lesson/:lessonId/delete", protect, authorize("trainer", "admin"), deleteQuizFromLesson);
router.delete("/lesson/:lessonId/quiz2/delete", protect, authorize("trainer", "admin"), deleteQuiz2FromLesson);
router.delete("/final/:courseId/delete", protect, authorize("trainer", "admin"), deleteFinalExam);

module.exports = router;