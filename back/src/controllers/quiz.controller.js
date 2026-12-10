const Lesson = require("../models/Lesson");
const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment");
const Certificate = require("../models/Certificate");
const { createNotification } = require("../services/notification.service");
const { sendEmail } = require("../services/email.service");
const { completeIfEligible } = require("../services/certificate.service");
const { checkCompletionBadges, checkQuizBadges, checkCertificateBadges } = require("../services/badge.service");
const config = require("../config/env");
const { invalidateCache } = require("../middlewares/cache.middleware");

// ============================================================
// ✅ Unified quiz/exam grading engine (replaces quiz + quiz2 duplication)
// ============================================================

const gradeSubmission = (questions, answers) => {
  const total = questions.length;
  let correct = 0;

  questions.forEach((q, index) => {
    const userAnswer = parseInt(answers?.[index]);
    if (isNaN(userAnswer) || userAnswer < 0 || userAnswer >= q.options.length) return;
    const selectedOption = q.options[userAnswer];
    if (!selectedOption || String(selectedOption).trim() === '') return;
    if (userAnswer === parseInt(q.correctAnswer)) correct++;
  });

  const score = total > 0 ? Math.round((correct / total) * 100) : 0;
  return { correct, total, score };
};

// Server-side attempt counter — client cannot reset it
const getAttemptEntry = (enrollment, lessonId, quizKey) => {
  if (!Array.isArray(enrollment.quizAttemptCounts)) enrollment.quizAttemptCounts = [];
  let entry = enrollment.quizAttemptCounts.find(
    a => a.lesson?.toString() === lessonId.toString() && a.quizKey === quizKey
  );
  if (!entry) {
    enrollment.quizAttemptCounts.push({ lesson: lessonId, quizKey, count: 0, startedAt: null });
    entry = enrollment.quizAttemptCounts[enrollment.quizAttemptCounts.length - 1];
  }
  return entry;
};

const recordAttempt = (enrollment, lessonId, quizKey) => {
  const entry = getAttemptEntry(enrollment, lessonId, quizKey);
  entry.count += 1;
  return entry.count;
};

// ✅ Trainer-set time limit (minutes). Empty/invalid/negative → no timer.
const normalizeTimeLimit = (value, fallback = 0) => {
  if (value === undefined || value === null || value === '') return fallback;
  const minutes = Math.floor(Number(value));
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.min(600, minutes);
};

// Allowance for the last auto-submission to reach the server.
const TIME_LIMIT_GRACE_SECONDS = 10;

const getAttemptCount = (enrollment, lessonId, quizKey) => {
  const entry = (enrollment.quizAttemptCounts || []).find(
    a => a.lesson?.toString() === lessonId?.toString() && a.quizKey === quizKey
  );
  return entry?.count || 0;
};

const tooManyAttempts = (res, maxAttempts) => {
  return res.status(429).json({
    success: false,
    message: `Maximum number of attempts reached (${maxAttempts}). Contact your trainer to reset.`
  });
};

// ============================================================
// QUIZ CRUD (trainer of the course or admin only)
// ============================================================

const loadLessonWithOwnership = async (req, res) => {
  const lesson = await Lesson.findById(req.params.lessonId);
  if (!lesson) {
    res.status(404).json({ success: false, message: "Lesson not found" });
    return null;
  }
  const course = await Course.findById(lesson.course);
  if (!course) {
    res.status(404).json({ success: false, message: "Parent course not found" });
    return null;
  }
  const userRole = Array.isArray(req.user.role) ? req.user.role[0] : req.user.role;
  if (userRole !== "admin" && course.trainer.toString() !== req.user._id.toString()) {
    res.status(403).json({ success: false, message: "You do not own this course." });
    return null;
  }
  return lesson;
};

const normalizeQuestions = (questions) => {
  if (!Array.isArray(questions)) return [];
  return questions.map(q => ({
    texte: String(q.texte || ''),
    options: (q.options || []).map(o => String(o)),
    correctAnswer: Number(q.correctAnswer) || 0,
    points: Number(q.points) || 1
  }));
};

// ✅ T1: refuse a quiz/exam whose correct answer is empty or missing.
const validateQuestions = (questions) => {
  if (!Array.isArray(questions) || questions.length === 0) return 'At least one question is required';
  for (const q of questions) {
    const opts = (q.options || []).map(o => String(o || '').trim());
    const nonEmpty = opts.filter(o => o !== '');
    if (nonEmpty.length < 2) return 'Each question must have at least 2 options';
    const idx = Number(q.correctAnswer);
    if (!Number.isInteger(idx) || idx < 0 || idx >= opts.length || opts[idx] === '') {
      return 'The correct answer cannot be empty';
    }
    if (!String(q.texte || '').trim()) return 'Each question must have a text';
  }
  return null;
};

exports.addQuizToLesson = async (req, res) => {
  try {
    const lesson = await loadLessonWithOwnership(req, res);
    if (!lesson) return;

    const { questions, noteMinimale, maxAttempts, timeLimit } = req.body;
    const qErr = validateQuestions(questions);
    if (qErr) return res.status(400).json({ success: false, message: qErr });
    lesson.quiz = {
      questions: normalizeQuestions(questions),
      noteMinimale: noteMinimale || 70,
      maxAttempts: Math.max(1, Number(maxAttempts) || 3),
      // ✅ A form that does not send timeLimit (e.g. the admin quiz editor)
      // keeps the trainer's current setting instead of silently removing it.
      timeLimit: normalizeTimeLimit(timeLimit, Number(lesson.quiz?.timeLimit) || 0)
    };
    await lesson.save();

    res.status(200).json({ success: true, message: "Quiz added to lesson" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// Legacy quiz2 endpoints — kept for data compatibility, same engine
exports.addQuiz2ToLesson = async (req, res) => {
  try {
    const lesson = await loadLessonWithOwnership(req, res);
    if (!lesson) return;

    const { questions, noteMinimale, maxAttempts } = req.body;
    const qErr2 = validateQuestions(questions);
    if (qErr2) return res.status(400).json({ success: false, message: qErr2 });
    lesson.quiz2 = {
      questions: normalizeQuestions(questions),
      noteMinimale: noteMinimale || 70,
      maxAttempts: Math.max(1, Number(maxAttempts) || 3)
    };
    await lesson.save();

    res.status(200).json({ success: true, message: "Quiz 2 added to lesson" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// ✅ Start a timed quiz: the server issues the deadline, so a page reload or a
// tampered client clock cannot buy extra time.
exports.startLessonQuiz = async (req, res) => {
  try {
    const lesson = await Lesson.findById(req.params.lessonId)
      .select("course quiz.questions._id quiz.timeLimit");
    if (!lesson || !lesson.quiz?.questions?.length) {
      return res.status(404).json({ success: false, message: "Quiz not found" });
    }

    const enrollment = await Enrollment.findOne({
      user: req.user._id,
      course: lesson.course
    });
    if (!enrollment) {
      return res.status(403).json({ success: false, message: "You are not enrolled in this course" });
    }

    const timeLimit = normalizeTimeLimit(lesson.quiz.timeLimit);
    if (timeLimit === 0) {
      return res.status(200).json({ success: true, timeLimit: 0, startedAt: null, endsAt: null });
    }

    const entry = getAttemptEntry(enrollment, lesson._id, "quiz");

    // ✅ ONE clock per learner and quiz: the first start fixes the deadline for
    // every attempt after it, so passing the quiz and retaking it never buys a
    // fresh countdown. Only a trainer reset (resetQuizAttempts) clears it.
    if (!entry.startedAt) {
      entry.startedAt = new Date();
      await enrollment.save();
    }

    res.status(200).json({
      success: true,
      timeLimit,
      startedAt: new Date(entry.startedAt).getTime(),
      endsAt: new Date(entry.startedAt).getTime() + timeLimit * 60 * 1000
    });
  } catch (error) {
    console.error('startLessonQuiz error:', error.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

exports.deleteQuizFromLesson = async (req, res) => {
  try {
    const lesson = await loadLessonWithOwnership(req, res);
    if (!lesson) return;
    lesson.quiz = { questions: [], noteMinimale: 70, maxAttempts: 3 };
    await lesson.save();
    res.status(200).json({ success: true, message: "Quiz deleted" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server error" });
  }
};

exports.deleteQuiz2FromLesson = async (req, res) => {
  try {
    const lesson = await loadLessonWithOwnership(req, res);
    if (!lesson) return;
    lesson.quiz2 = { questions: [], noteMinimale: 70, maxAttempts: 3 };
    await lesson.save();
    res.status(200).json({ success: true, message: "Quiz 2 deleted" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server error" });
  }
};

exports.addFinalExam = async (req, res) => {
  try {
    const course = await Course.findById(req.params.courseId);
    if (!course) return res.status(404).json({ success: false, message: "Course not found" });

    const userRole = Array.isArray(req.user.role) ? req.user.role[0] : req.user.role;
    if (userRole !== "admin" && course.trainer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "You do not own this course." });
    }

    const { questions, noteMinimale, maxAttempts, timeLimit } = req.body;
    const qErr3 = validateQuestions(questions);
    if (qErr3) return res.status(400).json({ success: false, message: qErr3 });
    course.finalExam = {
      questions: normalizeQuestions(questions),
      noteMinimale: noteMinimale || 70,
      // ✅ Editing an exam must not silently reset its attempt limit when the
      // form does not send one back.
      maxAttempts: Math.max(1, Number(maxAttempts) || Number(course.finalExam?.maxAttempts) || 3),
      // ✅ Same rule for the trainer-set timer: an editor that omits timeLimit
      // keeps the saved value instead of removing the deadline.
      timeLimit: normalizeTimeLimit(timeLimit, Number(course.finalExam?.timeLimit) || 0)
    };
    await course.save();
    await invalidateCache(`cache:GET:/api/courses/${course._id}:*`);

    res.status(200).json({ success: true, message: "Final exam added" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server error" });
  }
};

exports.deleteFinalExam = async (req, res) => {
  try {
    const course = await Course.findById(req.params.courseId);
    if (!course) return res.status(404).json({ success: false, message: "Course not found" });

    const userRole = Array.isArray(req.user.role) ? req.user.role[0] : req.user.role;
    if (userRole !== "admin" && course.trainer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "You do not own this course." });
    }

    course.finalExam = { questions: [], noteMinimale: 70, maxAttempts: 3, timeLimit: 0 };
    await course.save();
    await invalidateCache(`cache:GET:/api/courses/${course._id}:*`);
    res.status(200).json({ success: true, message: "Final exam deleted" });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// ============================================================
// TRAINER / ADMIN — reset ONE learner's attempts
// The block message tells the learner to "contact your trainer to reset", so
// this is the trainer side of that promise. It clears the server-side counter
// that gates submissions (lesson quiz, quiz 2, or final exam) for a single
// learner on a single course. Course ownership is enforced like quiz CRUD, so
// a trainer can never touch another trainer's learners.
// ============================================================

exports.resetQuizAttempts = async (req, res) => {
  try {
    const { userId, courseId, lessonId, quizKey } = req.body;

    if (!userId || !courseId) {
      return res.status(400).json({ success: false, message: "userId and courseId are required." });
    }

    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ success: false, message: "Course not found" });

    const userRole = Array.isArray(req.user.role) ? req.user.role[0] : req.user.role;
    if (userRole !== "admin" && course.trainer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "You do not own this course." });
    }

    const enrollment = await Enrollment.findOne({ user: userId, course: courseId });
    if (!enrollment) {
      return res.status(404).json({ success: false, message: "This student is not enrolled in this course." });
    }

    const key = quizKey === "final" ? "final" : quizKey === "quiz2" ? "quiz2" : "quiz";
    let maxAttempts;
    let label;

    if (key === "final") {
      maxAttempts = course.finalExam?.maxAttempts || 3;
      label = "Final exam";

      enrollment.finalExamAttempts = 0;
      // The stored score stays as history; only the counter that gates a new
      // submission is rolled back, so the two stay in lockstep.
      if (enrollment.finalExamResult) enrollment.finalExamResult.attempts = 0;
      // ✅ A reset also restarts the timed exam, exactly like a lesson quiz.
      enrollment.finalExamStartedAt = null;
    } else {
      if (!lessonId) {
        return res.status(400).json({ success: false, message: "lessonId is required for a lesson quiz." });
      }

      const lesson = await Lesson.findById(lessonId).select("title course quiz.maxAttempts quiz2.maxAttempts");
      if (!lesson) return res.status(404).json({ success: false, message: "Lesson not found" });
      if (lesson.course?.toString() !== courseId.toString()) {
        return res.status(400).json({ success: false, message: "This lesson does not belong to that course." });
      }

      maxAttempts = (key === "quiz2" ? lesson.quiz2?.maxAttempts : lesson.quiz?.maxAttempts) || 3;
      label = lesson.title || "Lesson quiz";

      if (!Array.isArray(enrollment.quizAttemptCounts)) enrollment.quizAttemptCounts = [];
      const counter = enrollment.quizAttemptCounts.find(
        a => a.lesson?.toString() === lessonId.toString() && a.quizKey === key
      );
      if (counter) {
        counter.count = 0;
        // ✅ A reset also restarts the timed quiz: the learner gets a full fresh
        // countdown for the new attempt they just unlocked.
        counter.startedAt = null;
      }

      const storedResults = key === "quiz2" ? (enrollment.quiz2Results || []) : enrollment.quizResults;
      const savedResult = storedResults.find(r => r.lesson?.toString() === lessonId.toString());
      if (savedResult) savedResult.attempts = 0;
    }

    await enrollment.save();

    res.status(200).json({
      success: true,
      message: `Attempts reset for this student (${label}). They can try again.`,
      attemptsUsed: 0,
      maxAttempts
    });
  } catch (error) {
    console.error('resetQuizAttempts error:', error.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// ============================================================
// SUBMISSIONS (enrolled users — answers never sent to clients)
// ============================================================

exports.submitLessonQuiz = async (req, res) => {
  try {
    const { answers } = req.body;
    const lessonId = req.params.lessonId;

    // ✅ GRADING FIX: correctAnswer is select:false (never leave the server —
    // good) but that also hid it from THIS grading query, making every
    // submission score 0. Explicitly re-include it for grading only; the
    // response contains scores, never questions.
    const lesson = await Lesson.findById(lessonId)
      .select("+quiz.questions.correctAnswer");
    if (!lesson || !lesson.quiz || !lesson.quiz.questions?.length) {
      return res.status(404).json({ success: false, message: "Quiz not found" });
    }

    const enrollment = await Enrollment.findOne({
      user: req.user._id,
      course: lesson.course
    });

    if (!enrollment) {
      return res.status(403).json({ success: false, message: "You are not enrolled in this course" });
    }

    // ✅ Time limit (trainer-set, minutes; 0 = untimed). The deadline comes from
    // the server-issued start, never from the client.
    const timeLimit = normalizeTimeLimit(lesson.quiz.timeLimit);
    let timerEntry = null;
    if (timeLimit > 0) {
      timerEntry = getAttemptEntry(enrollment, lessonId, "quiz");
      if (!timerEntry.startedAt) {
        return res.status(400).json({ success: false, message: "Start the quiz before submitting your answers." });
      }
      const elapsedSeconds = (Date.now() - new Date(timerEntry.startedAt).getTime()) / 1000;
      if (elapsedSeconds > timeLimit * 60 + TIME_LIMIT_GRACE_SECONDS) {
        // ✅ The deadline is kept (it is the same clock the learner sees), so a
        // retake cannot start a new countdown — only a trainer reset can.
        return res.status(403).json({
          success: false,
          timedOut: true,
          message: `Time is up — this quiz must be submitted within ${timeLimit} minute${timeLimit > 1 ? 's' : ''}. Ask your trainer to reset your attempts to get a new timed attempt.`
        });
      }
    }

    // ✅ Attempt limit — enforced server-side
    const maxAttempts = lesson.quiz.maxAttempts || 3;
    const used = getAttemptCount(enrollment, lessonId, "quiz");
    if (used >= maxAttempts) return tooManyAttempts(res, maxAttempts);
    recordAttempt(enrollment, lessonId, "quiz");
    // ✅ The start is intentionally NOT cleared: every later attempt reuses the
    // same deadline instead of restarting the countdown.

    const { correct, total, score } = gradeSubmission(lesson.quiz.questions, answers);
    const passed = score >= (lesson.quiz.noteMinimale || 70);

    const existingResult = enrollment.quizResults.find(
      r => r.lesson.toString() === lessonId
    );

    if (existingResult) {
      existingResult.score = score;
      existingResult.passed = passed;
      existingResult.attempts += 1;
      existingResult.completedAt = new Date();
    } else {
      enrollment.quizResults.push({
        lesson: lessonId,
        score,
        passed,
        attempts: 1,
        completedAt: new Date()
      });
    }

    if (passed) {
      const alreadyCompleted = enrollment.lessonsCompleted
        .map(l => l.toString())
        .includes(lessonId.toString());

      if (!alreadyCompleted) {
        enrollment.lessonsCompleted.push(lessonId);
      }

      // ✅ Single source of truth: progress is computed server-side
      const totalLessons = await Lesson.countDocuments({ course: lesson.course });
      if (totalLessons > 0) {
        enrollment.progress = Math.round(
          (enrollment.lessonsCompleted.length / totalLessons) * 100
        );
      }

      checkQuizBadges(req.user._id, score).catch(console.error);
    }

    await enrollment.save();

    // ✅ Course finished (all quiz lessons passed + final exam if any)
    // → enrollment completed + branded certificate (single service)
    let certificate = null;
    if (passed) {
      certificate = await completeIfEligible(enrollment)
        .catch(err => { console.error('⚠️ Certificate error:', err.message); return null; });
    }

    res.status(200).json({
      score,
      passed,
      courseCompleted: !!certificate,
      certificateId: certificate?._id || null,
      correct,
      total,
      attemptsUsed: used + 1,
      maxAttempts,
      noteMinimale: lesson.quiz.noteMinimale || 70,
      message: passed ? "✅ Quiz passed !" : "❌ Quiz failed, try again !"
    });
  } catch (error) {
    console.error('submitLessonQuiz error:', error.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

exports.submitLessonQuiz2 = async (req, res) => {
  try {
    const { answers } = req.body;
    const lessonId = req.params.lessonId;

    // ✅ Same grading fix as submitLessonQuiz (quiz2 answer key)
    const lesson = await Lesson.findById(lessonId)
      .select("+quiz2.questions.correctAnswer");
    if (!lesson || !lesson.quiz2 || !lesson.quiz2.questions?.length) {
      return res.status(404).json({ success: false, message: "Quiz 2 not found" });
    }

    const enrollment = await Enrollment.findOne({
      user: req.user._id,
      course: lesson.course
    });

    if (!enrollment) {
      return res.status(403).json({ success: false, message: "You are not enrolled in this course" });
    }

    const maxAttempts = lesson.quiz2.maxAttempts || 3;
    const used = getAttemptCount(enrollment, lessonId, "quiz2");
    if (used >= maxAttempts) return tooManyAttempts(res, maxAttempts);
    recordAttempt(enrollment, lessonId, "quiz2");

    const { correct, total, score } = gradeSubmission(lesson.quiz2.questions, answers);
    const passed = score >= (lesson.quiz2.noteMinimale || 70);

    const existingResult = (enrollment.quiz2Results || []).find(
      r => r.lesson.toString() === lessonId
    );

    if (existingResult) {
      existingResult.score = score;
      existingResult.passed = passed;
      existingResult.attempts += 1;
      existingResult.completedAt = new Date();
    } else {
      if (!enrollment.quiz2Results) enrollment.quiz2Results = [];
      enrollment.quiz2Results.push({
        lesson: lessonId,
        score,
        passed,
        attempts: 1,
        completedAt: new Date()
      });
    }

    // ✅ SAME RULE AS QUIZ 1: the final-exam gate and the certificate rule both
    // count a quiz2-bearing lesson as pending until it is listed in
    // lessonsCompleted. This branch used to skip that, so a learner who passed
    // "Quiz 2" could never unlock the final exam nor earn the certificate.
    if (passed) {
      const alreadyCompleted = (enrollment.lessonsCompleted || [])
        .map(l => l.toString())
        .includes(lessonId.toString());

      if (!alreadyCompleted) {
        enrollment.lessonsCompleted.push(lessonId);
      }

      const totalLessons = await Lesson.countDocuments({ course: lesson.course });
      if (totalLessons > 0) {
        enrollment.progress = Math.round(
          (enrollment.lessonsCompleted.length / totalLessons) * 100
        );
      }

      checkQuizBadges(req.user._id, score).catch(console.error);
    }

    await enrollment.save();

    // ✅ Course finished (all quiz lessons passed + final exam if any)
    // → enrollment completed + branded certificate (single service)
    let certificate = null;
    if (passed) {
      certificate = await completeIfEligible(enrollment)
        .catch(err => { console.error('⚠️ Certificate error:', err.message); return null; });
    }

    res.status(200).json({
      score, passed, correct, total,
      courseCompleted: !!certificate,
      certificateId: certificate?._id || null,
      attemptsUsed: used + 1,
      maxAttempts,
      noteMinimale: lesson.quiz2.noteMinimale || 70,
      message: passed ? "✅ Quiz 2 passed !" : "❌ Quiz 2 failed, try again !"
    });
  } catch (error) {
    console.error('submitLessonQuiz2 error:', error.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// ✅ Start a timed final exam: the server issues the deadline, so a reload or a
// tampered client clock cannot buy extra time. Mirrors startLessonQuiz.
exports.startFinalExam = async (req, res) => {
  try {
    const course = await Course.findById(req.params.courseId)
      .select("finalExam.questions._id finalExam.timeLimit");
    if (!course || !course.finalExam?.questions?.length) {
      return res.status(404).json({ success: false, message: "Final exam not found" });
    }

    const enrollment = await Enrollment.findOne({
      user: req.user._id,
      course: course._id
    });
    if (!enrollment) {
      return res.status(403).json({ success: false, message: "You are not enrolled in this course" });
    }

    const timeLimit = normalizeTimeLimit(course.finalExam.timeLimit);
    if (timeLimit === 0) {
      return res.status(200).json({ success: true, timeLimit: 0, startedAt: null, endsAt: null });
    }

    // ✅ ONE clock per learner and exam: a retake after passing (or failing) the
    // exam reuses the original deadline. Only a trainer reset issues a new one.
    if (!enrollment.finalExamStartedAt) {
      enrollment.finalExamStartedAt = new Date();
      await enrollment.save();
    }

    res.status(200).json({
      success: true,
      timeLimit,
      startedAt: new Date(enrollment.finalExamStartedAt).getTime(),
      endsAt: new Date(enrollment.finalExamStartedAt).getTime() + timeLimit * 60 * 1000
    });
  } catch (error) {
    console.error('startFinalExam error:', error.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// ============================================================
// FINAL EXAM PAPER — enrolled learners, course owner and admin
// The learner-facing course sheet can be cached, so the viewer fetches the
// exam paper from here when it needs it. Never includes the answer key.
// ============================================================

exports.getFinalExam = async (req, res) => {
  try {
    const course = await Course.findById(req.params.courseId).select("title trainer finalExam");
    if (!course || !course.finalExam || !course.finalExam.questions?.length) {
      return res.status(404).json({ success: false, message: "Final exam not found" });
    }

    const userRole = Array.isArray(req.user.role) ? req.user.role[0] : req.user.role;
    const isOwnerOrAdmin = userRole === "admin" ||
      course.trainer.toString() === req.user._id.toString();

    if (!isOwnerOrAdmin) {
      const enrolled = await Enrollment.exists({ user: req.user._id, course: course._id });
      if (!enrolled) {
        return res.status(403).json({ success: false, message: "Enroll in this course to access its final exam." });
      }
    }

    res.status(200).json({
      success: true,
      courseId: course._id,
      noteMinimale: course.finalExam.noteMinimale || 70,
      maxAttempts: course.finalExam.maxAttempts || 3,
      timeLimit: normalizeTimeLimit(course.finalExam.timeLimit),
      // correctAnswer is select:false in the schema, so it is never read here.
      questions: course.finalExam.questions.map(q => ({
        texte: q.texte,
        options: q.options,
        points: q.points
      }))
    });
  } catch (error) {
    console.error('getFinalExam error:', error.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

exports.submitFinalExam = async (req, res) => {
  try {
    const { answers } = req.body;
    const courseId = req.params.courseId;

    // ✅ GRADING FIX: re-include the select:false answer key for grading only
    // (identical to the lesson-quiz fix — responses carry scores only).
    const course = await Course.findById(courseId)
      .select("+finalExam.questions.correctAnswer");
    if (!course || !course.finalExam || !course.finalExam.questions?.length) {
      return res.status(404).json({ success: false, message: "Final exam not found" });
    }

    const enrollment = await Enrollment.findOne({
      user: req.user._id,
      course: courseId
    });

    if (!enrollment) {
      return res.status(403).json({ success: false, message: "You are not enrolled in this course" });
    }

    // ✅ Time limit (trainer-set, minutes; 0 = untimed). The deadline comes from
    // the server-issued start, never from the client.
    const timeLimit = normalizeTimeLimit(course.finalExam.timeLimit);
    if (timeLimit > 0) {
      if (!enrollment.finalExamStartedAt) {
        return res.status(400).json({ success: false, message: "Start the final exam before submitting your answers." });
      }
      const elapsedSeconds = (Date.now() - new Date(enrollment.finalExamStartedAt).getTime()) / 1000;
      if (elapsedSeconds > timeLimit * 60 + TIME_LIMIT_GRACE_SECONDS) {
        // ✅ The deadline is kept, so a retake cannot start a new countdown —
        // only a trainer reset can.
        return res.status(403).json({
          success: false,
          timedOut: true,
          message: `Time is up — the final exam must be submitted within ${timeLimit} minute${timeLimit > 1 ? 's' : ''}. Ask your trainer to reset your attempts to get a new timed attempt.`
        });
      }
    }

    // ✅ ELIGIBILITY GATE: the final exam unlocks only when every lesson of the
    // course is completed — i.e. every quiz-bearing lesson has been PASSED
    // (lessonsCompleted is pushed only on a passing quiz score server-side).
    // The client-side lock is never trusted; this is the authoritative check.
    const courseLessons = await Lesson.find({ course: courseId }).select("_id quiz quiz2").lean();
    const completedIds = (enrollment.lessonsCompleted || []).map(l => l.toString());
    const requiredLessons = courseLessons.filter(
      l => (l.quiz?.questions?.length || 0) > 0 || (l.quiz2?.questions?.length || 0) > 0
    );
    const missing = requiredLessons.filter(l => !completedIds.includes(l._id.toString()));
    // A course whose lessons carry no quiz has nothing left to gate on — the
    // exam itself is then the only requirement.
    if (missing.length > 0) {
      return res.status(403).json({
        success: false,
        message: "Complete all lesson quizzes before taking the final exam."
      });
    }

    // ✅ Attempt limit
    const maxAttempts = course.finalExam.maxAttempts || 3;
    if (enrollment.finalExamAttempts >= maxAttempts) {
      return tooManyAttempts(res, maxAttempts);
    }
    enrollment.finalExamAttempts += 1;

    const { correct, total, score } = gradeSubmission(course.finalExam.questions, answers);
    const passed = score >= (course.finalExam.noteMinimale || 70);

    enrollment.finalExamResult = {
      score,
      passed,
      attempts: enrollment.finalExamAttempts,
      completedAt: new Date()
    };

    if (passed) {
      enrollment.completed = true;
      enrollment.progress = 100;

      checkCompletionBadges(req.user._id, enrollment).catch(console.error);
      checkQuizBadges(req.user._id, score).catch(console.error);
    }

    await enrollment.save();

    // ✅ Course finished (all quiz lessons passed + final exam if any)
    // → enrollment completed + branded certificate (single service)
    let certificate = null;
    if (passed) {
      certificate = await completeIfEligible(enrollment)
        .catch(err => { console.error('⚠️ Certificate error:', err.message); return null; });
    }

    res.status(200).json({
      score,
      passed,
      certificateId: certificate?._id || null,
      correct,
      total,
      attemptsUsed: enrollment.finalExamAttempts,
      maxAttempts,
      noteMinimale: course.finalExam.noteMinimale || 70,
      message: passed ? "🎓 Exam passed ! Certificate generated !" : "❌ Exam failed, try again !",
      certificate: certificate ? "generated" : null
    });
  } catch (error) {
    console.error('submitFinalExam error:', error.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// Trainer/admin — results scoped to their own courses
exports.getAllQuizResults = async (req, res) => {
  try {
    const userRole = Array.isArray(req.user.role) ? req.user.role[0] : req.user.role;

    // ✅ Trainers only see results for THEIR courses
    let courseFilter = {};
    if (userRole === "trainer") {
      const ownCourses = await Course.find({ trainer: req.user._id }).select("_id");
      courseFilter = { course: { $in: ownCourses.map(c => c._id) } };
    }

    const enrollments = await Enrollment.find({
      ...courseFilter,
      $or: [
        { 'quizResults.0': { $exists: true } },
        { 'finalExamResult.score': { $exists: true } }
      ]
    })
      .populate('user', 'firstname lastname email')
      .populate('course', 'title category trainer finalExam.maxAttempts')
      .populate('quizResults.lesson', 'title quiz.maxAttempts');

    const results = [];

    enrollments.forEach(enrollment => {
      enrollment.quizResults.forEach(qr => {
        // ✅ lessonId/quizKey let the trainer reset THIS learner's counter,
        // maxAttempts + blocked drive the "Reset attempts" action in the UI.
        const lessonMax = qr.lesson?.quiz?.maxAttempts || 3;
        results.push({
          user: enrollment.user,
          course: enrollment.course,
          lessonId: qr.lesson?._id || null,
          quizKey: 'quiz',
          lessonTitle: qr.lesson?.title || 'Lesson Quiz',
          type: 'lesson_quiz',
          score: qr.score,
          passed: qr.passed,
          attempts: qr.attempts,
          maxAttempts: lessonMax,
          blocked: !qr.passed && (qr.attempts || 0) >= lessonMax,
          completedAt: qr.completedAt
        });
      });

      if (enrollment.finalExamResult?.score !== undefined) {
        const examMax = enrollment.course?.finalExam?.maxAttempts || 3;
        results.push({
          user: enrollment.user,
          course: enrollment.course,
          lessonId: null,
          quizKey: 'final',
          lessonTitle: 'Final Exam',
          type: 'final_exam',
          score: enrollment.finalExamResult.score,
          passed: enrollment.finalExamResult.passed,
          attempts: enrollment.finalExamResult.attempts,
          maxAttempts: examMax,
          blocked: !enrollment.finalExamResult.passed &&
            (enrollment.finalExamResult.attempts || 0) >= examMax,
          completedAt: enrollment.finalExamResult.completedAt
        });
      }
    });

    results.sort((a, b) =>
      new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
    );

    res.status(200).json({ results, total: results.length });
  } catch (error) {
    console.error('getAllQuizResults error:', error.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
};
