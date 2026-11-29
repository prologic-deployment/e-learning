require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../src/models/User');
const Course = require('../src/models/Course');
const Enrollment = require('../src/models/Enrollment');

(async () => {
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/elearning');
  const users = await User.find().select('email role firstname lastname').limit(30).lean();
  console.log('USERS', users.length);
  users.forEach(u => console.log(' -', u.email, u.role));
  const courses = await Course.find().select('title trainer finalExam.questions noteMinimale isApproved price').lean();
  console.log('COURSES', courses.length);
  courses.forEach(c => console.log(' -', String(c._id), JSON.stringify(c.title), 'examQs=', c.finalExam?.questions?.length, 'trainer=', String(c.trainer), 'approved=', c.isApproved, 'price=', c.price));
  const enr = await Enrollment.find().select('user course lessonsCompleted finalExamAttempts').lean();
  console.log('ENROLLMENTS', enr.length);
  enr.slice(0, 20).forEach(e => console.log(' -', String(e.user), '->', String(e.course), 'lessons=', e.lessonsCompleted?.length, 'examAttempts=', e.finalExamAttempts));
  await mongoose.disconnect();
})().catch(e => { console.error(e); process.exit(1); });
