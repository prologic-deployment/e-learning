import { Component, OnInit, OnDestroy, ChangeDetectorRef, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../services/auth.service';

@Component({
    changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-course-viewer',
  templateUrl: './course-viewer.component.html',
  styleUrls: ['./course-viewer.component.scss']
})
export class CourseViewerComponent implements OnInit, OnDestroy {

  course: any = null;
  loading = true;
  error = '';
  apiUrl = environment.apiUrl;
  backendUrl = environment.backendUrl;

  isEnrolled = false;
  isPurchased = false;
  contentUrl = '';
  safeContentUrl: SafeResourceUrl = '';
  contentError = '';
  isVideo = false;
  isPDF = false;
  isImage = false;
  isFile = false;

  enrollLoading = false;
  enrollSuccess = '';
  enrollError = '';

  lessons: any[] = [];
  currentLesson: any = null;
  currentLessonIndex: number = 0;
  lessonsLoading = false;

  showQuiz = false;
  quizAnswers: number[] = [];
  quizSubmitted = false;
  quizScore = 0;
  quizPassed = false;
  quizLoading = false;
  quizError = '';
  completedLessons: string[] = [];

  // ✅ Trainer-set quiz timer (minutes; 0 = no timer)
  quizTimeLimit = 0;
  quizRemainingSeconds = 0;
  quizTimeUp = false;
  private quizDeadline = 0;
  private quizTick: any = null;

  showFinalExam = false;
  finalExamAnswers: number[] = [];
  finalExamSubmitted = false;
  finalExamScore = 0;
  finalExamPassed = false;
  finalExamAttemptsUsed = 0;
  finalExamMaxAttempts = 3;
  finalExamLoading = false;
  finalExamLoadingPaper = false;
  finalExamError = '';

  // ✅ Trainer-set final exam timer (minutes; 0 = no timer)
  finalExamTimeLimit = 0;
  finalExamRemainingSeconds = 0;
  finalExamTimeUp = false;
  private finalExamDeadline = 0;
  private finalExamTick: any = null;

  allLessonsCompleted = false;
  courseCompleted = false;
  certLoading = false;
  certError = '';

  reviews: any[] = [];
  avgRating = 0;
  totalReviews = 0;
  newReview = { rating: 5, comment: '' };
  reviewLoading = false;
  reviewSuccess = '';
  reviewError = '';
  editingReview: any = null;
  currentUserId = '';
  hasReviewed = false;

  constructor(
    private route: ActivatedRoute,
    private http: HttpClient,
    private authService: AuthService,
    private sanitizer: DomSanitizer,
    public router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    const user = this.authService.getCurrentUser();
    this.currentUserId = user?._id?.toString() || user?.id?.toString() || '';
    console.log('👤 currentUserId from localStorage:', this.currentUserId);
    if (id) this.loadCourse(id);
  }

  loadCourse(id: string): void {
    this.loading = true;
    this.http.get(`${this.apiUrl}/courses/${id}`).subscribe({
      next: (data: any) => {
        this.course = data;
        this.isPurchased = data.isPurchased;
        this.loading = false;
        this.loadLessons(id);
        this.checkEnrollment(id);

        // ✅ S'assurer que currentUserId est défini avant de charger les reviews
        if (!this.currentUserId) {
          this.http.get(`${this.apiUrl}/profile`).subscribe({
            next: (profileData: any) => {
              this.currentUserId = profileData.user?._id?.toString() || '';
              console.log('✅ currentUserId from profile:', this.currentUserId);
              this.loadReviews(id);
              this.cdr.detectChanges();
            },
            error: () => {
              this.loadReviews(id);
            }
          });
        } else {
          this.loadReviews(id);
        }
      },
      error: (err) => {
        this.error = err.error?.message || 'Error loading course';
        this.loading = false;
      }
    });
  }

  loadLessons(courseId: string): void {
    this.lessonsLoading = true;
    this.http.get(`${this.apiUrl}/lessons/course/${courseId}`).subscribe({
      next: (data: any) => {
        this.lessons = Array.isArray(data) ? data : [];
        if (this.lessons.length > 0) this.selectLesson(0);
        this.refreshCompletion();
        this.lessonsLoading = false;
      },
      error: () => { this.lessonsLoading = false; }
    });
  }

  selectLesson(index: number): void {
    this.currentLessonIndex = index;
    this.currentLesson = this.lessons[index];
    this.showQuiz = false;
    this.quizSubmitted = false;
    this.quizAnswers = [];
    this.stopQuizTimer();
    this.quizTimeUp = false;
    this.quizTimeLimit = 0;
    this.showFinalExam = false;
    this.contentError = '';

    // ✅ SECURITY: content is delivered through the authenticated, access-checked
    // streaming endpoint — the old approach exposed raw /uploads URLs.
    if (this.currentLesson?._id && (this.currentLesson?.contentType || this.currentLesson?.contentFile)) {
      this.isVideo = this.currentLesson.contentType === 'video';
      this.isPDF = this.currentLesson.contentType === 'pdf';
      this.isImage = this.currentLesson.contentType === 'image';
      // Anything that is not video/image/PDF is download-only.
      this.isFile = !this.isVideo && !this.isPDF && !this.isImage;
      this.contentUrl = '';
      this.safeContentUrl = '';
      this.loadStreamUrl(this.currentLesson._id);
    } else {
      this.isVideo = false;
      this.isPDF = false;
      this.isImage = false;
      this.isFile = false;
      this.contentUrl = '';
      this.safeContentUrl = '';
    }
  }

  /**
   * ✅ <video>/<iframe> requests bypass Angular's HTTP interceptor, so they
   * cannot send the Authorization header. Ask the API for a short-lived token
   * scoped to this lesson and carry it in the URL instead.
   */
  private loadStreamUrl(lessonId: string): void {
    this.http.get(`${this.apiUrl}/files/lesson/${lessonId}/stream-token`).subscribe({
      next: (res: any) => {
        if (this.currentLesson?._id !== lessonId) return; // user switched lesson meanwhile
        this.contentUrl = `${this.apiUrl}/files/lesson/${lessonId}?token=${encodeURIComponent(res.token)}`;
        this.safeContentUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.contentUrl);
        this.contentError = '';
        this.cdr.detectChanges();
      },
      error: (err) => {
        if (this.currentLesson?._id !== lessonId) return;
        this.contentUrl = '';
        this.safeContentUrl = '';
        this.contentError = err.error?.message || 'Could not load this lesson content.';
        this.cdr.detectChanges();
      }
    });
  }

  checkEnrollment(courseId: string): void {
    this.http.get(`${this.apiUrl}/enrollments/me`).subscribe({
      next: (data: any) => {
        const enrollments = Array.isArray(data) ? data : [];
        const enrollment = enrollments.find(
          (e: any) => e.course?._id === courseId || e.course === courseId
        );
        this.isEnrolled = !!enrollment;

        if (enrollment) {
          this.completedLessons = (enrollment.lessonsCompleted || []).map((l: any) => (l?._id || l).toString());
          // completed is set by the server only when the certificate rules are met
          // (all quizzes + final exam). progress can be 100% before the exam.
          this.courseCompleted = enrollment.completed === true;
        }
        this.refreshCompletion();
        this.cdr.detectChanges();
      },
      error: () => {}
    });
  }

  enrollCourse(): void {
    this.enrollLoading = true;
    this.enrollError = '';
    this.enrollSuccess = '';

    this.http.post(`${this.apiUrl}/enrollments/${this.course._id}/enroll`, {}).subscribe({
      next: () => {
        this.enrollLoading = false;
        this.enrollSuccess = 'Enrolled successfully ! ';
        this.isEnrolled = true;
        this.reloadCourseData();
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.enrollLoading = false;
        if (err.status === 400) {
          this.isEnrolled = true;
        } else {
          this.enrollError = err.error?.message || 'Error enrolling';
        }
      }
    });
  }

  // ========== QUIZ ==========
  openQuiz(): void {
    if (!this.currentLesson?.quiz?.questions?.length) return;
    this.showQuiz = true;
    this.quizSubmitted = false;
    this.quizScore = 0;
    this.quizPassed = false;
    this.quizError = '';
    this.quizTimeUp = false;
    this.quizAnswers = new Array(this.currentLesson.quiz.questions.length).fill(-1);

    this.stopQuizTimer();
    this.quizTimeLimit = Math.max(0, Number(this.currentLesson.quiz.timeLimit) || 0);
    if (this.quizTimeLimit > 0) {
      this.quizRemainingSeconds = this.quizTimeLimit * 60;
      this.startQuizTimer();
    } else {
      this.quizRemainingSeconds = 0;
    }
  }

  /** Ask the server for the deadline (it stores the start on the enrolment). */
  private startQuizTimer(): void {
    this.http.post(`${this.apiUrl}/quiz/lesson/${this.currentLesson._id}/start`, {}).subscribe({
      next: (res: any) => {
        this.quizDeadline = Number(res.endsAt) || (Date.now() + this.quizTimeLimit * 60000);
        this.tickQuizTimer();
        // ✅ A retake reuses the original deadline, which may already be over —
        // no countdown then, the quiz stays closed until a trainer reset.
        if (this.quizTimeUp) {
          this.cdr.detectChanges();
          return;
        }
        this.quizTick = setInterval(() => this.tickQuizTimer(), 1000);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.quizError = err.error?.message || 'Could not start the quiz timer';
        this.cdr.detectChanges();
      }
    });
  }

  private tickQuizTimer(): void {
    this.quizRemainingSeconds = Math.max(0, Math.ceil((this.quizDeadline - Date.now()) / 1000));
    if (this.quizRemainingSeconds > 0) return;

    this.stopQuizTimer();
    if (this.quizSubmitted || !this.showQuiz) return;

    // ✅ Time is up: send the answers as they are (unanswered = wrong).
    this.quizTimeUp = true;

    // A retake that reopens an expired deadline has nothing to submit yet, and
    // the server rejects a paper sent after the deadline — just show the state.
    if (!this.quizAnswers.some((a: number) => a !== -1)) {
      this.cdr.detectChanges();
      return;
    }

    this.submitQuiz(true);
  }

  private stopQuizTimer(): void {
    if (this.quizTick) {
      clearInterval(this.quizTick);
      this.quizTick = null;
    }
  }

  get quizClock(): string {
    const total = Math.max(0, this.quizRemainingSeconds);
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  }

  submitQuiz(force = false): void {
    if (this.quizLoading) return;

    if (!force && this.quizAnswers.includes(-1)) {
      this.quizError = 'Please answer all questions !';
      return;
    }

    this.quizLoading = true;
    this.quizError = '';

    this.http.post(`${this.apiUrl}/quiz/lesson/${this.currentLesson._id}/submit`, {
      answers: this.quizAnswers
    }).subscribe({
      next: (res: any) => {
        this.quizLoading = false;
        this.quizSubmitted = true;
        this.quizScore = res.score;
        this.quizPassed = res.passed;
        this.stopQuizTimer();

        if (res.passed) {
          if (!this.completedLessons.includes(this.currentLesson._id)) {
            this.completedLessons.push(this.currentLesson._id);
          }
          this.refreshCompletion();
        }
        // the server issues the certificate itself when this was the last step
        if (res.courseCompleted) this.courseCompleted = true;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.quizLoading = false;
        this.stopQuizTimer();
        if (err.error?.timedOut) this.quizTimeUp = true;
        this.quizError = err.error?.message || 'Error submitting quiz';
        this.cdr.detectChanges();
      }
    });
  }

  ngOnDestroy(): void {
    this.stopQuizTimer();
    this.stopFinalExamTimer();
  }

  isLessonCompleted(lessonId: string): boolean {
    return this.completedLessons.includes(lessonId);
  }

  canGoNext(): boolean {
    if (!this.currentLesson?.quiz?.questions?.length) return true;
    return this.isLessonCompleted(this.currentLesson._id);
  }

  // ========== FINAL EXAM ==========
  openFinalExam(): void {
    if (!this.course?._id) return;
    this.showFinalExam = true;
    this.showQuiz = false;
    this.finalExamSubmitted = false;
    this.finalExamScore = 0;
    this.finalExamPassed = false;
    this.finalExamError = '';
    this.finalExamAnswers = [];

    this.stopFinalExamTimer();
    this.finalExamTimeUp = false;
    this.finalExamRemainingSeconds = 0;
    this.finalExamTimeLimit = Math.max(0, Number(this.course?.finalExam?.timeLimit) || 0);

    // ✅ The course sheet can be cached (or fetched before the exam existed),
    // so always ask the API for the current exam paper. The embedded copy is
    // only a fallback when that request fails.
    this.finalExamLoadingPaper = true;
    this.http.get(`${this.apiUrl}/quiz/final/${this.course._id}`).subscribe({
      next: (res: any) => {
        this.finalExamLoadingPaper = false;
        this.course.finalExam = res;
        this.initFinalExamAnswers();
        this.startFinalExamTimerIfNeeded();
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.finalExamLoadingPaper = false;
        if (this.course.finalExam?.questions?.length) {
          this.initFinalExamAnswers();
          this.startFinalExamTimerIfNeeded();
        } else {
          this.finalExamError = err.error?.message || 'Could not load the final exam. Please try again.';
        }
        this.cdr.detectChanges();
      }
    });
  }

  private initFinalExamAnswers(): void {
    this.finalExamAnswers = new Array(this.course.finalExam.questions.length).fill(-1);
  }

  private startFinalExamTimerIfNeeded(): void {
    this.finalExamTimeLimit = Math.max(0, Number(this.course?.finalExam?.timeLimit) || 0);
    if (this.finalExamTimeLimit === 0) return;
    this.finalExamRemainingSeconds = this.finalExamTimeLimit * 60;
    this.startFinalExamTimer();
  }

  /** Ask the server for the deadline (it stores the start on the enrolment). */
  private startFinalExamTimer(): void {
    this.http.post(`${this.apiUrl}/quiz/final/${this.course._id}/start`, {}).subscribe({
      next: (res: any) => {
        this.finalExamDeadline = Number(res.endsAt) || (Date.now() + this.finalExamTimeLimit * 60000);
        this.tickFinalExamTimer();
        // ✅ A retake reuses the original deadline, which may already be over.
        if (this.finalExamTimeUp) {
          this.cdr.detectChanges();
          return;
        }
        this.finalExamTick = setInterval(() => this.tickFinalExamTimer(), 1000);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.finalExamError = err.error?.message || 'Could not start the final exam timer';
        this.cdr.detectChanges();
      }
    });
  }

  private tickFinalExamTimer(): void {
    this.finalExamRemainingSeconds = Math.max(0, Math.ceil((this.finalExamDeadline - Date.now()) / 1000));
    if (this.finalExamRemainingSeconds > 0) return;

    this.stopFinalExamTimer();
    if (this.finalExamSubmitted || !this.showFinalExam) return;

    this.finalExamTimeUp = true;

    // Nothing answered yet (e.g. an already-expired retake): just show the state.
    if (!this.finalExamAnswers.some((a: number) => a !== -1)) {
      this.cdr.detectChanges();
      return;
    }

    this.submitFinalExam(true);
  }

  private stopFinalExamTimer(): void {
    if (this.finalExamTick) {
      clearInterval(this.finalExamTick);
      this.finalExamTick = null;
    }
  }

  get finalExamClock(): string {
    const total = Math.max(0, this.finalExamRemainingSeconds);
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  }

  submitFinalExam(force = false): void {
    if (this.finalExamLoading) return;

    if (!force && this.finalExamAnswers.includes(-1)) {
      this.finalExamError = 'Please answer all questions !';
      return;
    }

    this.finalExamLoading = true;
    this.finalExamError = '';

    this.http.post(`${this.apiUrl}/quiz/final/${this.course._id}/submit`, {
      answers: this.finalExamAnswers
    }).subscribe({
      next: (res: any) => {
        this.finalExamLoading = false;
        this.finalExamSubmitted = true;
        this.finalExamScore = res.score;
        this.finalExamPassed = res.passed;
        this.finalExamAttemptsUsed = res.attemptsUsed || this.finalExamAttemptsUsed;
        this.finalExamMaxAttempts = res.maxAttempts || this.finalExamMaxAttempts;
        this.stopFinalExamTimer();
        if (res.passed) this.courseCompleted = true;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.finalExamLoading = false;
        this.stopFinalExamTimer();
        if (err.error?.timedOut) this.finalExamTimeUp = true;
        this.finalExamError = err.error?.message || 'Error submitting final exam';
        this.cdr.detectChanges();
      }
    });
  }

  // ========== REVIEWS ==========
  loadReviews(courseId: string): void {
    this.http.get(`${this.apiUrl}/reviews/course/${courseId}`).subscribe({
      next: (data: any) => {
        this.reviews = [...(data.reviews || [])];
        this.avgRating = data.avgRating || 0;
        this.totalReviews = data.total || 0;

        // ✅ Recalculer hasReviewed
        this.hasReviewed = this.reviews.some(r =>
          r.user?._id?.toString() === this.currentUserId?.toString()
        );

        console.log('📝 currentUserId:', this.currentUserId);
        console.log('📝 hasReviewed:', this.hasReviewed);
        console.log('📝 reviews:', this.reviews.map(r => ({
          userId: r.user?._id,
          match: r.user?._id?.toString() === this.currentUserId?.toString()
        })));

        this.cdr.detectChanges();
      },
      error: () => {}
    });
  }

  submitReview(): void {
    if (!this.newReview.comment.trim()) {
      this.reviewError = 'Please write a comment !';
      return;
    }
    this.reviewLoading = true;
    this.reviewError = '';
    this.reviewSuccess = '';

    this.http.post(`${this.apiUrl}/reviews/course/${this.course._id}`, this.newReview).subscribe({
      next: () => {
        this.reviewLoading = false;
        this.reviewSuccess = 'Review added ! ';
        this.newReview = { rating: 5, comment: '' };
        this.loadReviews(this.course._id);
        setTimeout(() => this.reviewSuccess = '', 3000);
      },
      error: (err) => {
        this.reviewLoading = false;
        this.reviewError = err.error?.message || 'Error adding review';
      }
    });
  }

  editReview(review: any): void {
    this.editingReview = { ...review };
    this.cdr.detectChanges();
  }

  updateReview(): void {
    this.reviewLoading = true;
    this.reviewError = '';

    this.http.put(`${this.apiUrl}/reviews/${this.editingReview._id}`, {
      rating: this.editingReview.rating,
      comment: this.editingReview.comment
    }).subscribe({
      next: () => {
        this.reviewLoading = false;
        this.reviewSuccess = 'Review updated ! ';
        this.editingReview = null;
        this.loadReviews(this.course._id);
        setTimeout(() => this.reviewSuccess = '', 3000);
      },
      error: (err) => {
        this.reviewLoading = false;
        this.reviewError = err.error?.message || 'Error updating review';
      }
    });
  }

  deleteReview(reviewId: string): void {
    if (!confirm('Delete this review ?')) return;
    this.http.delete(`${this.apiUrl}/reviews/${reviewId}`).subscribe({
      next: () => {
        this.hasReviewed = false;
        this.loadReviews(this.course._id);
      },
      error: () => {}
    });
  }

  isMyReview(review: any): boolean {
    if (!this.currentUserId) return false;
    const reviewUserId = review.user?._id?.toString() ||
                         review.user?.id?.toString() ||
                         review.user?.toString() || '';
    return reviewUserId === this.currentUserId.toString();
  }

  getStars(rating: number): string {
    return '★'.repeat(Math.round(rating));
  }

  downloadContent(): void {
    if (!this.contentUrl) return;
    const link = document.createElement('a');
    // `download=1` makes the API answer with Content-Disposition: attachment,
    // so any file type lands in the student's downloads with its real name.
    link.href = this.contentUrl + (this.contentUrl.includes('?') ? '&' : '?') + 'download=1';
    link.download = this.currentLesson?.title || this.course?.title || 'lesson';
    link.target = '_blank';
    link.click();
  }

  /** Label used by the lesson type badge and the download button */
  get downloadLabel(): string {
    if (this.isPDF) return 'PDF';
    if (this.isImage) return 'Image';
    if (this.isVideo) return 'Video';
    return 'File';
  }

  lessonType(lesson: any): string {
    switch (lesson?.contentType) {
      case 'video': return 'Video';
      case 'image': return 'Image';
      case 'pdf': return 'PDF';
      default: return 'File';
    }
  }

  canAccessContent(): boolean {
    if (this.course?.price === 0) return true;
    return this.isPurchased;
  }

  // ✅ Progress is computed server-side now; the client only signals completion
  // of the current lesson — no more fabricated { progress: 100 } calls.
  /** Lessons that must be passed: those with a quiz (same rule as the server) */
  private requiresQuiz(l: any): boolean {
    return (l?.quiz?.questions?.length || 0) > 0 || (l?.quiz2?.questions?.length || 0) > 0;
  }

  refreshCompletion(): void {
    const required = this.lessons.filter(l => this.requiresQuiz(l));
    this.allLessonsCompleted = required.length > 0 &&
      required.every(l => this.completedLessons.includes(l._id));

    // ✅ The course sheet is loaded once, and an instructor may publish the
    // final exam afterwards. Ask the API as soon as the lessons are finished
    // so the exam unlocks without a page reload (the page used to keep saying
    // "No final exam for this course").
    if (this.allLessonsCompleted && !this.courseCompleted && !this.hasFinalExam) {
      this.refreshFinalExamAccess();
    }

    this.cdr.detectChanges();
  }

  /** Ask the API whether this course now has a final exam, and keep the paper */
  private refreshFinalExamAccess(): void {
    if (!this.course?._id || this.finalExamLoadingPaper) return;
    const courseId = this.course._id;
    this.finalExamLoadingPaper = true;
    this.http.get(`${this.apiUrl}/quiz/final/${courseId}`).subscribe({
      next: (res: any) => {
        this.finalExamLoadingPaper = false;
        if (this.course?._id !== courseId) return;
        this.course.finalExam = res;
        this.cdr.detectChanges();
      },
      error: () => {
        // 404 = the course has no final exam yet: nothing to unlock
        this.finalExamLoadingPaper = false;
        this.cdr.detectChanges();
      }
    });
  }

  get hasFinalExam(): boolean {
    return (this.course?.finalExam?.questions?.length || this.course?.finalExam?.questionsCount || 0) > 0;
  }

  private reloadCourseData(): void {
    if (!this.course?._id) return;
    this.http.get(`${this.apiUrl}/courses/${this.course._id}`).subscribe({
      next: (data: any) => { this.course = data; this.isPurchased = data.isPurchased; this.cdr.detectChanges(); },
      error: () => {}
    });
  }

  /** Courses without a final exam: ask the server for the certificate */
  claimCertificate(): void {
    this.certLoading = true;
    this.certError = '';
    this.http.post(`${this.apiUrl}/certificates/generate`, { courseId: this.course._id }).subscribe({
      next: () => {
        this.certLoading = false;
        this.courseCompleted = true;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.certLoading = false;
        this.certError = err.error?.message || 'Could not issue the certificate.';
        this.cdr.detectChanges();
      }
    });
  }

  goToCertificates(): void {
    this.router.navigate(['/dashboard'], { queryParams: { tab: 'certificates' } });
  }

  updateProgress(): void {
    this.http.get(`${this.apiUrl}/enrollments/me`).subscribe({
      next: (data: any) => {
        const enrollments = Array.isArray(data) ? data : [];
        const enrollment = enrollments.find(
          (e: any) => e.course?._id === this.course._id || e.course === this.course._id
        );

        if (enrollment) {
          this.http.put(`${this.apiUrl}/enrollments/${enrollment._id}/progress`, {})
            .subscribe({ error: () => {} });
        }
      },
      error: () => {}
    });
  }


}