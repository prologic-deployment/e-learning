const mongoose = require("mongoose");

const courseSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true
    },
    description: {
      type: String,
      required: true
    },
    trainer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    tags: [
      {
        type: String,
        trim: true
      }
    ],
    category: {
      type: String,
      default: ''
    },
    // ✅ Sub-category (e.g. "Kubernetes" under "DevOps") — was sent by the
    // course forms but silently dropped because the field was missing here
    subCategory: {
      type: String,
      default: '',
      trim: true
    },
    // ✅ contentFile gardé pour compatibilité mais on utilise les lessons
    contentFile: {
      type: String,
      default: null
    },
    // ✅ Cover image uploaded by the trainer — shown on the catalogue cards
    bgImage: {
      type: String,
      default: null
    },
    isApproved: {
      type: Boolean,
      default: false
    },
    enrolledUsers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }
    ],
    price: {
      type: Number,
      required: true,
      default: 0
    },
    // ✅ Promotion set by an admin: shown as the new price (old price struck
    // through). null = no promotion. Ends automatically after saleEndsAt.
    salePrice: { type: Number, default: null, min: 0 },
    saleEndsAt: { type: Date, default: null },
    deadline: {
      type: Date,
      default: null
    },
    isPaid: {
      type: Boolean,
      default: true
    },
    // ✅ Chapitres/Leçons du cours
    lessons: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Lesson"
      }
    ],
    // ✅ Examen final
    finalExam: {
      questions: [{
        texte: { type: String },
        options: [{ type: String }],
        correctAnswer: { type: Number, select: false },
        points: { type: Number, default: 1 }
      }],
      noteMinimale: { type: Number, default: 70 },
      maxAttempts: { type: Number, default: 3 },
      // ✅ Optional time limit set by the trainer (minutes). 0 = no timer.
      timeLimit: { type: Number, default: 0 }
    },

    // ✅ Archive fields (were referenced by controllers but missing from the schema)
    isArchived: { type: Boolean, default: false, select: false },
    archivedAt: { type: Date, default: null, select: false }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model("Course", courseSchema);