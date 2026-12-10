import { ChangeDetectorRef, Component, OnInit, ChangeDetectionStrategy, ViewChild, ElementRef } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../../services/auth.service';
import { StatsService } from '../../../../services/stats.service';
import { CourseService } from '../../../../services/course.service';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../../../environments/environment';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CATEGORY_NAMES } from '../../../../shared/categories';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-trainer-dashboard',
  templateUrl: './trainer-dashboard.component.html',
  styleUrls: ['./trainer-dashboard.component.scss']
})
export class TrainerDashboardComponent implements OnInit {

  activeTab: string = 'stats';
  currentUser: any;
  apiUrl = environment.apiUrl;
  backendUrl = environment.backendUrl;   // public assets (avatars)

  // Stats
  stats: any = null;
  statsLoading = true;
  statsError = '';

  // ✅ All Courses list
  allCourses: any[] = [];
  allCoursesLoading = false;
  allCoursesSearch = '';

  // ✅ My Learning — courses this trainer follows as a learner
  myLearning: any[] = [];
  myLearningLoading = false;
  myLearningError = '';

  // Create Course
  // ✅ No price: the administrator fixes it when approving the course
  newCourse = { title: '', description: '', tags: '', category: '' };
  createCourseLoading = false;
  createCourseSuccess = '';
  createCourseError = '';
  createdCourse: any = null;

  // ✅ Course cover image (uploaded with the course, shown on the catalogue cards)
  bgImageFile: File | null = null;
  bgImagePreview: string | null = null;

  // Lessons
  newLesson = { title: '', content: '' };
  lessonFile: File | null = null;
  @ViewChild('lessonFileInput') lessonFileInput?: ElementRef<HTMLInputElement>;
  lessonLoading = false;
  lessonSuccess = '';
  lessonError = '';
  lessons: any[] = [];

  // ✅ Quiz 1
  showQuizForm = false;
  selectedLessonId = '';
  newQuiz = {
    noteMinimale: 70,
    timeLimit: 0,   // minutes — 0 = no timer
    questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
  };
  quizLoading = false;
  quizSuccess = '';
  quizError = '';

  // Final Exam
  showFinalExamForm = false;
  newFinalExam = {
    noteMinimale: 70,
    maxAttempts: 3,
    timeLimit: 0,   // minutes — 0 = no timer
    questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
  };
  finalExamLoading = false;
  finalExamSuccess = '';
  finalExamError = '';
  /** Final exam already saved on this course (null = none yet) */
  finalExamSummary: any = null;
  finalExamSummaryLoading = false;

  // ✅ Quiz Results
  quizResults: any[] = [];
  quizResultsLoading = false;
  quizResultsFilter = 'all';

  // ✅ Reset attempts (a learner blocked at maxAttempts -> let them retake)
  resetAttemptsLoadingKey = '';
  resetAttemptsMessage = '';
  resetAttemptsError = '';

  // ✅ Quiz 2
  showQuizForm2 = false;
  selectedLessonId2 = '';
  newQuiz2 = {
    noteMinimale: 70,
    questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
  };
  quizLoading2 = false;
  quizSuccess2 = '';
  quizError2 = '';

  categories = [...CATEGORY_NAMES];

  // Profile
  profile: any = null;
  profileLoading = false;
  profileData = { firstname: '', lastname: '', phone: '', address: '' };
  profileUpdateLoading = false;
  profileUpdateSuccess = '';
  profileUpdateError = '';
  selectedAvatar: File | null = null;
  avatarPreview: string | null = null;

  // Password
  passwordData = { currentPassword: '', newPassword: '', confirmPassword: '' };
  passwordLoading = false;
  passwordSuccess = '';
  passwordError = '';

  constructor(
    private authService: AuthService,
    private statsService: StatsService,
    private courseService: CourseService,
    private http: HttpClient,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  /**
   * ✅ Angular 22 uses OnPush by default and the app runs zoneless, so a view
   * is NOT repainted when an HTTP response lands. Every async handler of this
   * dashboard therefore repaints explicitly — otherwise the course list and
   * the saved final exam stay invisible (stuck spinner) until the next click.
   */
  private sync(): void {
    try { this.cdr.detectChanges(); } catch { /* view already destroyed */ }
  }

  ngOnInit(): void {
    this.currentUser = this.authService.getCurrentUser();
    this.loadStats();
  }

  setTab(tab: string): void {
    this.activeTab = tab;
    if (tab === 'create' && !this.createdCourse) {
      this.createCourseSuccess = '';
      this.createCourseError = '';
    }
    if (tab === 'profile') this.loadProfile();
    if (tab === 'courses') this.loadAllCourses();
    if (tab === 'learning') this.loadMyLearning();
    if (tab === 'quiz-results') this.loadQuizResults();
  }

  // ========== STATS ==========
  loadStats(): void {
    this.statsLoading = true;
    this.statsService.getTrainerStats().subscribe({
      next: (data) => { this.stats = data; this.statsLoading = false; this.sync(); },
      error: (err) => { this.statsError = err.error?.message || 'Error'; this.statsLoading = false; this.sync(); }
    });
  }

  // ✅ ========== ALL COURSES ==========
  loadAllCourses(): void {
    this.allCoursesLoading = true;
    this.http.get(`${this.apiUrl}/courses/trainer/all`).subscribe({
      next: (data: any) => {
        this.allCourses = data.courses || data || [];
        this.allCoursesLoading = false;
        this.sync();
      },
      error: () => {
        // fallback : charger tous les cours
        this.courseService.getAllCourses().subscribe({
          next: (data: any) => {
            this.allCourses = data.courses || [];
            this.allCoursesLoading = false;
            this.sync();
          },
          error: () => { this.allCoursesLoading = false; this.sync(); }
        });
      }
    });
  }

  // ✅ ========== MY LEARNING (trainer as a learner) ==========
  loadMyLearning(): void {
    this.myLearningLoading = true;
    this.myLearningError = '';
    this.http.get(`${this.apiUrl}/enrollments/me`).subscribe({
      next: (data: any) => {
        this.myLearning = Array.isArray(data) ? data : [];
        this.myLearningLoading = false;
        this.sync();
      },
      error: (err) => {
        this.myLearning = [];
        this.myLearningLoading = false;
        this.myLearningError = err.error?.message || 'Could not load your enrolled courses.';
        this.sync();
      }
    });
  }

  get filteredCourses(): any[] {
    if (!this.allCoursesSearch.trim()) return this.allCourses;
    const q = this.allCoursesSearch.toLowerCase();
    return this.allCourses.filter(c =>
      c.title?.toLowerCase().includes(q) ||
      c.category?.toLowerCase().includes(q)
    );
  }

  /** Course cover URL: stored as "/uploads/courses/..." (older rows lack the slash) */
  bgUrl(path: string): string {
    return this.backendUrl + (path.startsWith('/') ? path : '/' + path);
  }

  editCourse(course: any): void {
    this.createdCourse = course;
    this.newCourse = {
      title: course.title || '',
      description: course.description || '',
      tags: Array.isArray(course.tags) ? course.tags.join(', ') : course.tags || '',
      category: course.category || ''
    };
    this.bgImageFile = null;
    this.bgImagePreview = course.bgImage ? this.bgUrl(course.bgImage) : null;
    this.loadLessons(course._id);
    this.loadFinalExam(course._id);
    this.setTab('create');
  }

  deleteCourse(courseId: string): void {
    if (!confirm('Delete this course ?')) return;
    this.http.delete(`${this.apiUrl}/courses/${courseId}`).subscribe({
      next: () => { this.loadAllCourses(); },
      error: (err) => alert(err.error?.message || 'Error deleting course')
    });
  }

  updateCourse(): void {
    if (!this.createdCourse) return;
    this.createCourseLoading = true;
    this.createCourseError = '';
    this.createCourseSuccess = '';

    const formData = new FormData();
    formData.append('title', this.newCourse.title);
    formData.append('description', this.newCourse.description);
    formData.append('tags', this.newCourse.tags);
    formData.append('category', this.newCourse.category);
    if (this.bgImageFile) formData.append('bgImage', this.bgImageFile);

    this.http.put(`${this.apiUrl}/courses/${this.createdCourse._id}`, formData).subscribe({
      next: (data: any) => {
        this.createCourseLoading = false;
        this.createCourseSuccess = 'Course updated ! ';
        this.createdCourse = data.course || { ...this.createdCourse, ...this.newCourse };
        this.bgImageFile = null;
        if (data.course?.bgImage) this.bgImagePreview = this.bgUrl(data.course.bgImage);
        this.loadFinalExam(this.createdCourse._id);
        this.sync();
        setTimeout(() => this.createCourseSuccess = '', 3000);
      },
      error: (err) => {
        this.createCourseLoading = false;
        this.createCourseError = err.error?.message || 'Error updating course';
        this.sync();
      }
    });
  }

  // ========== PROFILE ==========
  loadProfile(): void {
    this.profileLoading = true;
    this.http.get(`${this.apiUrl}/profile`).subscribe({
      next: (data: any) => {
        this.profile = data;
        this.profileData = {
          firstname: data.user?.firstname || '',
          lastname: data.user?.lastname || '',
          phone: data.user?.phone || '',
          address: data.user?.address || ''
        };
        this.profileLoading = false;
      },
      error: () => { this.profileLoading = false; }
    });
  }

  updateProfile(): void {
    this.profileUpdateLoading = true;
    this.profileUpdateError = '';
    this.profileUpdateSuccess = '';
    this.http.put(`${this.apiUrl}/profile/update`, this.profileData).subscribe({
      next: () => {
        this.profileUpdateLoading = false;
        this.profileUpdateSuccess = 'Profile updated ! ';
        this.loadProfile();
        setTimeout(() => this.profileUpdateSuccess = '', 3000);
      },
      error: (err) => {
        this.profileUpdateLoading = false;
        this.profileUpdateError = err.error?.message || 'Error updating profile';
      }
    });
  }

  onAvatarSelected(event: any): void {
    const file = event.target.files[0];
    if (file) {
      this.selectedAvatar = file;
      const reader = new FileReader();
      reader.onload = (e: any) => { this.avatarPreview = e.target.result; };
      reader.readAsDataURL(file);
    }
  }

  updateAvatar(): void {
    if (!this.selectedAvatar) return;
    const formData = new FormData();
    formData.append('avatar', this.selectedAvatar);
    this.http.put(`${this.apiUrl}/profile/avatar`, formData).subscribe({
      next: (res: any) => {
        this.authService.updateCurrentUser({ avatar: res.user?.avatar });
        this.profileUpdateSuccess = 'Avatar updated ! ';
        this.loadProfile();
        this.selectedAvatar = null;
        this.avatarPreview = null;
        setTimeout(() => this.profileUpdateSuccess = '', 3000);
      },
      error: (err) => {
        this.profileUpdateError = err.error?.message || 'Error updating avatar';
      }
    });
  }

  changePassword(): void {
    if (!this.passwordData.currentPassword || !this.passwordData.newPassword) {
      this.passwordError = 'Please fill all fields !';
      return;
    }
    if (this.passwordData.newPassword !== this.passwordData.confirmPassword) {
      this.passwordError = 'Passwords do not match !';
      return;
    }
    this.passwordLoading = true;
    this.passwordError = '';
    this.passwordSuccess = '';
    this.http.put(`${this.apiUrl}/auth/change-password`, {
      currentPassword: this.passwordData.currentPassword,
      newPassword: this.passwordData.newPassword
    }).subscribe({
      next: () => {
        this.passwordLoading = false;
        this.passwordSuccess = 'Password changed ! ';
        this.passwordData = { currentPassword: '', newPassword: '', confirmPassword: '' };
        setTimeout(() => this.passwordSuccess = '', 3000);
      },
      error: (err) => {
        this.passwordLoading = false;
        this.passwordError = err.error?.message || 'Error changing password';
      }
    });
  }

  // ========== CREATE COURSE ==========
  onLessonFileSelected(event: any): void { this.lessonFile = event.target.files[0]; }

  onBgImageSelected(event: any): void {
    const file = event.target.files?.[0];
    if (!file) return;
    this.bgImageFile = file;
    const reader = new FileReader();
    reader.onload = (e: any) => { this.bgImagePreview = e.target.result; };
    reader.readAsDataURL(file);
  }

  createCourse(): void {
    this.createCourseLoading = true;
    this.createCourseError = '';
    this.createCourseSuccess = '';
    // multipart: the cover image travels with the course fields
    const formData = new FormData();
    formData.append('title', this.newCourse.title);
    formData.append('description', this.newCourse.description);
    formData.append('tags', this.newCourse.tags);
    formData.append('category', this.newCourse.category);
    if (this.bgImageFile) formData.append('bgImage', this.bgImageFile);
    this.http.post(`${this.apiUrl}/courses`, formData).subscribe({
      next: (data: any) => {
        this.createCourseLoading = false;
        this.createCourseSuccess = 'Course created ! Now add lessons ';
        this.createdCourse = data.course;
        this.finalExamSummary = null;
        this.bgImageFile = null;
        if (data.course?.bgImage) this.bgImagePreview = this.bgUrl(data.course.bgImage);
        this.loadLessons(data.course._id);
        this.sync();
      },
      error: (err) => {
        this.createCourseLoading = false;
        this.createCourseError = err.error?.message || 'Error creating course';
        this.sync();
      }
    });
  }

  // ========== LESSONS ==========
  loadLessons(courseId: string): void {
    this.http.get(`${this.apiUrl}/lessons/course/${courseId}`).subscribe({
      next: (data: any) => { this.lessons = data; this.sync(); },
      error: () => {}
    });
  }

  addLesson(): void {
    if (!this.createdCourse) return;
    this.lessonLoading = true;
    this.lessonError = '';
    this.lessonSuccess = '';
    const formData = new FormData();
    formData.append('title', this.newLesson.title);
    formData.append('content', this.newLesson.content);
    if (this.lessonFile) formData.append('contentFile', this.lessonFile);
    this.http.post(`${this.apiUrl}/lessons/course/${this.createdCourse._id}`, formData).subscribe({
      next: () => {
        this.lessonLoading = false;
        this.lessonSuccess = 'Lesson added ! ';
        this.newLesson = { title: '', content: '' };
        this.lessonFile = null;
        if (this.lessonFileInput?.nativeElement) this.lessonFileInput.nativeElement.value = '';
        this.loadLessons(this.createdCourse._id);
        setTimeout(() => this.lessonSuccess = '', 3000);
      },
      error: (err) => {
        this.lessonLoading = false;
        this.lessonError = err.error?.message || 'Error adding lesson';
      }
    });
  }

  deleteLesson(lessonId: string): void {
    this.http.delete(`${this.apiUrl}/lessons/${lessonId}`).subscribe({
      next: () => { this.loadLessons(this.createdCourse._id); },
      error: () => {}
    });
  }

  // ========== QUIZ ==========
  openQuizForm(lessonId: string): void {
    this.selectedLessonId = lessonId;
    this.showQuizForm = true;
    this.showFinalExamForm = false;
    this.newQuiz = {
      noteMinimale: 70,
      timeLimit: 0,
      questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
    };
    this.quizSuccess = '';
    this.quizError = '';
  }

  // ✅ Edit Quiz — pré-remplir
  editQuiz(lesson: any): void {
    this.selectedLessonId = lesson._id;
    this.showQuizForm = true;
    this.showFinalExamForm = false;
    this.newQuiz = {
      noteMinimale: lesson.quiz.noteMinimale || 70,
      timeLimit: Number(lesson.quiz.timeLimit) || 0,
      questions: lesson.quiz.questions.map((q: any) => ({
        texte: q.texte,
        options: [...q.options],
        correctAnswer: q.correctAnswer
      }))
    };
    this.quizSuccess = '';
    this.quizError = '';
  }

  // ✅ Delete Quiz
  deleteQuiz(lessonId: string): void {
    if (!confirm('Delete quiz from this lesson ?')) return;
    this.http.delete(`${this.apiUrl}/quiz/lesson/${lessonId}/delete`).subscribe({
      next: () => { this.loadLessons(this.createdCourse._id); },
      error: (err) => alert(err.error?.message || 'Error deleting quiz')
    });
  }

  addQuizQuestion(): void {
    this.newQuiz.questions.push({ texte: '', options: ['', '', '', ''], correctAnswer: 0 });
  }

  removeQuizQuestion(index: number): void {
    this.newQuiz.questions.splice(index, 1);
  }

  saveQuiz(): void {
    this.quizError = '';
    this.quizSuccess = '';

    const emptyQ = this.newQuiz.questions.find(q => !q.texte.trim());
    if (emptyQ) { this.quizError = 'Please fill all question texts !'; return; }
    for (const q of this.newQuiz.questions) {
      if (q.options.filter(o => o.trim()).length < 2) {
        this.quizError = 'Each question must have at least 2 options !';
        return;
      }
    }

    this.quizLoading = true;
    this.http.post(`${this.apiUrl}/quiz/lesson/${this.selectedLessonId}`, this.newQuiz).subscribe({
      next: () => {
        this.quizLoading = false;
        this.quizSuccess = 'Quiz saved ! ';
        this.showQuizForm = false;
        this.newQuiz = {
          noteMinimale: 70,
          timeLimit: 0,
          questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
        };
        this.loadLessons(this.createdCourse._id);
        setTimeout(() => this.quizSuccess = '', 3000);
      },
      error: (err) => {
        this.quizLoading = false;
        this.quizError = err.error?.message || 'Error saving quiz';
      }
    });
  }

  // ========== FINAL EXAM ==========
  openFinalExamForm(): void {
    this.showFinalExamForm = true;
    this.showQuizForm = false;
    this.newFinalExam = {
      noteMinimale: 70,
      maxAttempts: Number(this.finalExamSummary?.maxAttempts) || 3,
      timeLimit: Number(this.finalExamSummary?.timeLimit) || 0,
      questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
    };
    this.finalExamSuccess = '';
    this.finalExamError = '';
  }

  // ✅ Edit Final Exam — pré-remplir
  editFinalExam(): void {
    this.showFinalExamForm = true;
    this.showQuizForm = false;
    this.finalExamSuccess = '';
    this.finalExamError = '';

    // Already loaded: prefill straight away so the form always mirrors the
    // saved exam (questions, options, answer key and pass mark).
    if (this.finalExamSummary?.questions?.length) {
      this.applyExamToForm(this.finalExamSummary);
      return;
    }

    this.http.get(`${this.apiUrl}/courses/${this.createdCourse._id}`).subscribe({
      next: (data: any) => {
        const exam = data.course?.finalExam || data.finalExam;
        if (exam?.questions?.length > 0) {
          this.finalExamSummary = exam;
          this.applyExamToForm(exam);
        } else {
          this.finalExamSummary = null;
          this.openFinalExamForm();
        }
        this.sync();
      },
      error: (err) => {
        this.finalExamError = err.error?.message || 'Could not load the final exam';
        this.sync();
      }
    });
  }

  /** Load the saved final exam of a course (questions + answer key) */
  loadFinalExam(courseId: string): void {
    this.finalExamSummaryLoading = true;
    this.http.get(`${this.apiUrl}/courses/${courseId}`).subscribe({
      next: (data: any) => {
        const exam = data.course?.finalExam || data.finalExam;
        this.finalExamSummary = exam?.questions?.length > 0 ? exam : null;
        if (this.createdCourse) this.createdCourse.finalExam = this.finalExamSummary;
        this.finalExamSummaryLoading = false;
        this.sync();
      },
      error: () => { this.finalExamSummaryLoading = false; this.sync(); }
    });
  }

  /** Prefill the edit form with an existing exam (keeps the answer key) */
  private applyExamToForm(exam: any): void {
    this.newFinalExam = {
      noteMinimale: exam.noteMinimale || 70,
      maxAttempts: Number(exam.maxAttempts) || 3,
      timeLimit: Number(exam.timeLimit) || 0,
      questions: exam.questions.map((q: any) => ({
        texte: q.texte,
        options: [...q.options],
        correctAnswer: Number(q.correctAnswer) || 0
      }))
    };
    this.sync();
  }

  addFinalExamQuestion(): void {
    this.newFinalExam.questions.push({ texte: '', options: ['', '', '', ''], correctAnswer: 0 });
  }

  removeFinalExamQuestion(index: number): void {
    this.newFinalExam.questions.splice(index, 1);
  }

  saveFinalExam(): void {
    this.finalExamError = '';
    this.finalExamSuccess = '';

    const emptyQ = this.newFinalExam.questions.find(q => !q.texte.trim());
    if (emptyQ) { this.finalExamError = 'Please fill all question texts !'; return; }

    this.finalExamLoading = true;
    this.http.post(`${this.apiUrl}/quiz/final/${this.createdCourse._id}`, this.newFinalExam).subscribe({
      next: () => {
        this.finalExamLoading = false;
        this.finalExamSuccess = 'Final exam saved ! ';
        this.showFinalExamForm = false;
        this.newFinalExam = {
          noteMinimale: 70,
          maxAttempts: 3,
          timeLimit: 0,
          questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
        };
        // Reload the saved exam so the card below the form shows the new
        // questions, answer key and pass mark straight away.
        this.loadFinalExam(this.createdCourse._id);
        this.sync();
        setTimeout(() => this.finalExamSuccess = '', 3000);
      },
      error: (err) => {
        this.finalExamLoading = false;
        this.finalExamError = err.error?.message || 'Error saving final exam';
        this.sync();
      }
    });
  }

  // ✅ ========== QUIZ RESULTS ==========
  loadQuizResults(): void {
    this.quizResultsLoading = true;
    this.http.get(`${this.apiUrl}/quiz/results/all`).subscribe({
      next: (data: any) => {
        this.quizResults = data.results || [];
        this.quizResultsLoading = false;
        this.sync();
      },
      error: () => { this.quizResultsLoading = false; this.sync(); }
    });
  }

  get filteredQuizResults(): any[] {
    if (this.quizResultsFilter === 'passed') return this.quizResults.filter(r => r.passed);
    if (this.quizResultsFilter === 'failed') return this.quizResults.filter(r => !r.passed);
    return this.quizResults;
  }

  get passedCount(): number { return this.quizResults.filter(r => r.passed).length; }
  get failedCount(): number { return this.quizResults.filter(r => !r.passed).length; }

  /** Stable row id so only the clicked row shows its spinner */
  resultKey(result: any): string {
    return `${result.user?._id || ''}:${result.course?._id || ''}:${result.lessonId || result.quizKey || ''}`;
  }

  /**
   * ✅ Gives one learner a fresh set of attempts on one quiz/exam.
   * The counter lives server-side on the enrollment, so the trainer cannot fix
   * a "maximum attempts reached" block from the browser — this calls the API
   * that clears it (course ownership is checked there).
   */
  resetAttempts(result: any): void {
    const name = `${result.user?.firstname || ''} ${result.user?.lastname || ''}`.trim()
      || result.user?.email || 'this student';

    if (!confirm(`Reset the attempts of ${name} on "${result.lessonTitle}"?\n\nThey will be able to retake it.`)) {
      return;
    }

    this.resetAttemptsLoadingKey = this.resultKey(result);
    this.resetAttemptsMessage = '';
    this.resetAttemptsError = '';

    this.http.patch(`${this.apiUrl}/quiz/attempts/reset`, {
      userId: result.user?._id,
      courseId: result.course?._id,
      lessonId: result.lessonId || null,
      quizKey: result.quizKey || 'quiz'
    }).subscribe({
      next: () => {
        this.resetAttemptsLoadingKey = '';
        this.resetAttemptsMessage =
          `Attempts reset for ${name} on "${result.lessonTitle}" — they can retake it now.`;
        this.loadQuizResults();
        this.sync();
      },
      error: (err) => {
        this.resetAttemptsLoadingKey = '';
        this.resetAttemptsError = err.error?.message || 'Could not reset these attempts.';
        this.sync();
      }
    });
  }

  // ========== HELPERS ==========
  getDropoutRate(item: any): number {
    if (!item.totalEnrollments) return 0;
    return Math.round(((item.totalEnrollments - item.completedEnrollments) / item.totalEnrollments) * 100);
  }

  getProgressBarColor(progress: number): string {
    if (progress >= 70) return 'bg-success';
    if (progress >= 30) return 'bg-warning';
    return 'bg-danger';
  }

  trackByIndex(index: number): number {
    return index;
  }

  // ========== EXPORT ==========
  exportPDF(): void {
    const doc = new jsPDF();
    doc.setFontSize(20); doc.setTextColor(44, 62, 80);
    doc.text('Trainer Performance Report', 14, 20);
    doc.setFontSize(12); doc.setTextColor(100);
    doc.text(`Trainer: ${this.currentUser?.firstname} ${this.currentUser?.lastname}`, 14, 30);
    doc.text(`Date: ${new Date().toLocaleDateString('fr-FR')}`, 14, 38);
    autoTable(doc, {
      startY: 50,
      head: [['Metric', 'Value']],
      body: [
        ['Total Courses', this.stats.overview.totalCourses],
        ['Approved Courses', this.stats.overview.approvedCourses],
        ['Total Enrollments', this.stats.overview.totalEnrollments],
        ['Completion Rate', `${this.stats.overview.completionRate}%`],
      ],
      theme: 'grid', headStyles: { fillColor: [44, 62, 80] }
    });
    const finalY = (doc as any).lastAutoTable.finalY + 10;
    autoTable(doc, {
      startY: finalY,
      head: [['Course', 'Students', 'Completed', 'Dropout', 'Progress', 'Revenue']],
      body: this.stats.courseStats.map((c: any) => [
        c.course.title, c.totalEnrollments, c.completedEnrollments,
        `${this.getDropoutRate(c)}%`, `${c.averageProgress}%`, `${c.revenue} TND`
      ]),
      theme: 'striped', headStyles: { fillColor: [52, 152, 219] }
    });
    doc.save(`trainer_report_${new Date().toISOString().split('T')[0]}.pdf`);
  }

  exportExcel(): void {
    const overviewData = [
      ['Metric', 'Value'],
      ['Total Courses', this.stats.overview.totalCourses],
      ['Approved Courses', this.stats.overview.approvedCourses],
      ['Total Enrollments', this.stats.overview.totalEnrollments],
      ['Completion Rate', `${this.stats.overview.completionRate}%`],
    ];
    const coursesData = [
      ['Course', 'Status', 'Students', 'Completed', 'Dropout', 'Progress', 'Revenue'],
      ...this.stats.courseStats.map((c: any) => [
        c.course.title, c.course.isApproved ? 'Approved' : 'Pending',
        c.totalEnrollments, c.completedEnrollments,
        `${this.getDropoutRate(c)}%`, `${c.averageProgress}%`, `${c.revenue} TND`
      ])
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(overviewData), 'Overview');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(coursesData), 'Courses');
    XLSX.writeFile(wb, `trainer_report_${new Date().toISOString().split('T')[0]}.xlsx`);
  }


  logout(): void {
    this.authService.logout();
    this.router.navigate(['/profile-authentication']);
  }


  // ✅ Open Quiz 2 form
  openQuizForm2(lessonId: string): void {
    this.selectedLessonId2 = lessonId;
    this.showQuizForm2 = true;
    this.showQuizForm = false;
    this.showFinalExamForm = false;
    this.newQuiz2 = {
      noteMinimale: 70,
      questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
    };
    this.quizSuccess2 = '';
    this.quizError2 = '';
  }

  // ✅ Edit Quiz 2 — pré-remplir
  editQuiz2(lesson: any): void {
    this.selectedLessonId2 = lesson._id;
    this.showQuizForm2 = true;
    this.showQuizForm = false;
    this.showFinalExamForm = false;
    this.newQuiz2 = {
      noteMinimale: lesson.quiz2.noteMinimale || 70,
      questions: lesson.quiz2.questions.map((q: any) => ({
        texte: q.texte,
        options: [...q.options],
        correctAnswer: q.correctAnswer
      }))
    };
    this.quizSuccess2 = '';
    this.quizError2 = '';
  }

  // ✅ Delete Quiz 2
  deleteQuiz2(lessonId: string): void {
    if (!confirm('Delete Quiz 2 from this lesson ?')) return;
    this.http.delete(`${this.apiUrl}/quiz/lesson/${lessonId}/quiz2/delete`).subscribe({
      next: () => { this.loadLessons(this.createdCourse._id); },
      error: (err) => alert(err.error?.message || 'Error deleting quiz 2')
    });
  }

  // ✅ Add question Quiz 2
  addQuizQuestion2(): void {
    this.newQuiz2.questions.push({ texte: '', options: ['', '', '', ''], correctAnswer: 0 });
  }

  // ✅ Remove question Quiz 2
  removeQuizQuestion2(index: number): void {
    this.newQuiz2.questions.splice(index, 1);
  }

  // ✅ Save Quiz 2
  saveQuiz2(): void {
    this.quizError2 = '';
    this.quizSuccess2 = '';

    const emptyQ = this.newQuiz2.questions.find(q => !q.texte.trim());
    if (emptyQ) { this.quizError2 = 'Please fill all question texts !'; return; }

    this.quizLoading2 = true;
    this.http.post(`${this.apiUrl}/quiz/lesson/${this.selectedLessonId2}/quiz2`, this.newQuiz2).subscribe({
      next: () => {
        this.quizLoading2 = false;
        this.quizSuccess2 = 'Quiz 2 saved ! ';
        this.showQuizForm2 = false;
        this.newQuiz2 = {
          noteMinimale: 70,
          questions: [{ texte: '', options: ['', '', '', ''], correctAnswer: 0 }]
        };
        this.loadLessons(this.createdCourse._id);
        setTimeout(() => this.quizSuccess2 = '', 3000);
      },
      error: (err) => {
        this.quizLoading2 = false;
        this.quizError2 = err.error?.message || 'Error saving quiz 2';
      }
    });
  }

}