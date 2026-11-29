require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const Lesson = require('../src/models/Lesson');
const Course = require('../src/models/Course');
const Enrollment = require('../src/models/Enrollment');

const API = process.env.API_BASE || 'http://localhost:3501/api';
const EMAIL = process.env.E2E_EMAIL || 'user7@test.com';
const PASSWORD = process.env.E2E_PASSWORD || 'User1234';

const j = async (res) => ({ status: res.status, body: await res.json().catch(() => ({})) });
const post = (p, token, body) => fetch(API + p, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body || {})
}).then(j);
const get = (p, token) => fetch(API + p, {
  headers: token ? { Authorization: `Bearer ${token}` } : {}
}).then(j);

(async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const login = await post('/auth/login', null, { email: EMAIL, password: PASSWORD });
  const token = login.body?.data?.token;
  console.log('login', login.status, !!token);
  if (!token) process.exit(1);

  const courseTitle = 'Node.js & Express';
  const course = await Course.findOne({ title: new RegExp(courseTitle) }).lean();
  const courseId = String(course._id);
  console.log('course', courseId, course.title);

  const detail = await get(`/courses/${courseId}`, token);
  console.log('course detail', detail.status,
    'enrolled=', detail.body.isEnrolled,
    'examQuestions=', detail.body.finalExam?.questions?.length ?? detail.body.finalExam?.questionsCount);

  const lessons = await Lesson.find({ course: courseId }).sort({ order: 1 })
    .select('+quiz.questions.correctAnswer +quiz2.questions.correctAnswer').lean();
  console.log('lessons', lessons.length);

  for (const l of lessons) {
    if (l.quiz?.questions?.length) {
      const answers = l.quiz.questions.map(q => q.correctAnswer);
      const r = await post(`/quiz/lesson/${l._id}/submit`, token, { answers });
      console.log(` quiz "${l.title}"`, r.status, 'score=', r.body.score, 'passed=', r.body.passed, r.body.message || '');
    }
    if (l.quiz2?.questions?.length) {
      const answers = l.quiz2.questions.map(q => q.correctAnswer);
      const r = await post(`/quiz/lesson/${l._id}/submit/quiz2`, token, { answers });
      console.log(` quiz2 "${l.title}"`, r.status, 'score=', r.body.score, 'passed=', r.body.passed, r.body.message || '');
    }
  }

  const enr = await Enrollment.findOne({ user: (await (await get('/profile', token)).body)?.user?._id || undefined, course: courseId }).lean();
  const me = await get('/enrollments/me', token);
  const mine = (me.body || []).find(e => String(e.course?._id || e.course) === courseId);
  console.log('enrollment progress', mine?.progress, 'completedLessons', mine?.lessonsCompleted?.length,
    'completed', mine?.completed, 'examResult', JSON.stringify(mine?.finalExamResult || null));

  const after = await get(`/courses/${courseId}`, token);
  console.log('after quizzes: examQuestions=', after.body.finalExam?.questions?.length ?? after.body.finalExam?.questionsCount);

  const exam = await Course.findById(courseId).select('+finalExam.questions.correctAnswer').lean();
  if (exam.finalExam?.questions?.length) {
    const answers = exam.finalExam.questions.map(q => q.correctAnswer);
    const r = await post(`/quiz/final/${courseId}/submit`, token, { answers });
    console.log('FINAL EXAM submit', r.status, JSON.stringify(r.body).slice(0, 400));
  }

  await mongoose.disconnect();
})().catch(e => { console.error('E2E error:', e); process.exit(1); });
