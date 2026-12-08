const express = require("express");
const router = express.Router();
const fs = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");
const config = require("../config/env");
const { protect, requireCourseAccess } = require("../middlewares/auth.middleware");
const Lesson = require("../models/Lesson");
const User = require("../models/User");

const STREAM_TOKEN_PURPOSE = "lesson-stream";
const STREAM_TOKEN_TTL = "2h";

/**
 * ✅ <video>/<iframe> cannot send an Authorization header, so media requests
 * authenticate with a short-lived token scoped to one lesson (obtained from
 * GET /api/files/lesson/:lessonId/stream-token) instead of the session JWT.
 * Requests that DO carry a Bearer header keep using the regular middleware.
 */
const protectLessonStream = async (req, res, next) => {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) return protect(req, res, next);

  const token = req.query.token;
  if (!token) return protect(req, res, next); // no credentials at all → 401

  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const scoped =
      decoded.purpose === STREAM_TOKEN_PURPOSE &&
      String(decoded.lessonId) === String(req.params.lessonId);
    if (!scoped) {
      return res.status(401).json({ success: false, message: "Invalid media token." });
    }

    const user = await User.findById(decoded.id).select("-password");
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: "User not found or inactive." });
    }
    if (user.approvalStatus === "pending" || user.approvalStatus === "rejected") {
      return res.status(403).json({ success: false, message: "This account is not approved yet." });
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: "Invalid or expired media token." });
  }
};

/**
 * ✅ AUTHENTICATED FILE DELIVERY — replaces the old public /uploads static mount.
 * Every request is checked against enrollment/purchase/staff rules, with
 * HTTP Range support so video seek works.
 */

const MIME_BY_EXT = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".avi": "video/x-msvideo",
  ".mkv": "video/x-matroska",
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".zip": "application/zip",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav"
};

const safeJoin = (relativePath) => {
  const uploadsRoot = path.resolve(__dirname, "../../uploads");
  const resolved = path.resolve(uploadsRoot, relativePath);
  if (!resolved.startsWith(uploadsRoot + path.sep)) return null; // path traversal
  return resolved;
};

const streamFile = (req, res, absolutePath, downloadName) => {
  if (!fs.existsSync(absolutePath)) {
    return res.status(404).json({ success: false, message: "File not found" });
  }

  const stat = fs.statSync(absolutePath);
  const ext = path.extname(absolutePath).toLowerCase();
  const mime = MIME_BY_EXT[ext] || "application/octet-stream";

  if (downloadName) {
    res.setHeader("Content-Disposition", `attachment; filename="${downloadName}"`);
  }

  // ✅ HTTP Range support (video seek)
  const range = req.headers.range;
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (match) {
      let start = match[1] ? parseInt(match[1], 10) : 0;
      let end = match[2] ? parseInt(match[2], 10) : stat.size - 1;

      // Cap each chunk at 5 MB to keep memory predictable
      const MAX_CHUNK = 5 * 1024 * 1024;
      if (end - start + 1 > MAX_CHUNK) {
        end = start + MAX_CHUNK - 1;
      }
      if (start >= stat.size || end >= stat.size || start > end) {
        res.setHeader("Content-Range", `bytes */${stat.size}`);
        return res.status(416).end();
      }

      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
        "Content-Type": mime,
        "Cache-Control": "private, no-store"
      });
      return fs.createReadStream(absolutePath, { start, end }).pipe(res);
    }
  }

  res.writeHead(200, {
    "Content-Length": stat.size,
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store"
  });
  fs.createReadStream(absolutePath).pipe(res);
};

// GET /api/files/lesson/:lessonId/stream-token — short-lived media URL token
router.get("/lesson/:lessonId/stream-token", protect, requireCourseAccess(), (req, res) => {
  const token = jwt.sign(
    {
      id: req.user._id.toString(),
      purpose: STREAM_TOKEN_PURPOSE,
      lessonId: String(req.params.lessonId)
    },
    config.jwtSecret,
    { expiresIn: STREAM_TOKEN_TTL }
  );

  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ success: true, token });
});

// GET /api/files/lesson/:lessonId — lesson video/PDF, access-checked
router.get("/lesson/:lessonId", protectLessonStream, requireCourseAccess(), async (req, res) => {
  try {
    const lesson = req.lesson || (await Lesson.findById(req.params.lessonId));
    if (!lesson || !lesson.contentFile) {
      return res.status(404).json({ success: false, message: "Content not found" });
    }

    const relative = lesson.contentFile.replace(/\\/g, "/").replace(/^uploads\//, "");
    const absolute = safeJoin(relative);
    if (!absolute) {
      return res.status(400).json({ success: false, message: "Invalid file path" });
    }

    const ext = path.extname(absolute).toLowerCase();
    const download = req.query.download === "1";
    const name = download
      ? `${lesson.title || "content"}${ext}`.replace(/[^\w.\-]/g, "_")
      : undefined;

    streamFile(req, res, absolute, name);
  } catch (error) {
    console.error("file.route error:", error.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// GET /api/files/certificate/:id — own certificate or staff
router.get("/certificate/:id", protect, async (req, res) => {
  try {
    const Certificate = require("../models/Certificate");
    const certificate = await Certificate.findById(req.params.id);
    if (!certificate) {
      return res.status(404).json({ success: false, message: "Certificate not found" });
    }

    // Revoked certificates cannot be downloaded
    if (!certificate.isValid) {
      return res.status(403).json({ success: false, message: "Certificate revoked" });
    }

    const role = Array.isArray(req.user.role) ? req.user.role[0] : req.user.role;
    const isOwner = certificate.user.toString() === req.user._id.toString();
    const isStaff = role === "admin" || role === "manager";
    if (!isOwner && !isStaff) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    // Older records (e.g. seeded) may have no PDF yet — render it on demand,
    // the same way issueCertificate does, instead of failing the download.
    if (!certificate.certificateUrl) {
      try {
        const { renderPdf } = require("../services/certificate.service");
        await renderPdf(certificate);
      } catch (e) {
        console.error("certificate render error:", e.message);
        return res.status(500).json({ success: false, message: "Could not generate the certificate" });
      }
    }

    let relative = certificate.certificateUrl.replace(/\\/g, "/").replace(/^\/?uploads\//, "");
    let absolute = safeJoin(relative);
    if (!absolute) return res.status(400).json({ success: false, message: "Invalid file path" });

    // Older layouts (no QR code) or a missing file → render the current design
    const { renderPdf, PDF_VERSION } = require("../services/certificate.service");
    if ((certificate.pdfVersion || 1) < PDF_VERSION || !fs.existsSync(absolute)) {
      await renderPdf(certificate);
      relative = certificate.certificateUrl.replace(/^\/?uploads\//, "");
      absolute = safeJoin(relative);
    }

    streamFile(req, res, absolute, "certificate.pdf");
  } catch (error) {
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// GET /api/files/invoice/:purchaseId — own invoice or staff (PDF generated on demand)
router.get("/invoice/:purchaseId", protect, async (req, res) => {
  try {
    const Purchase = require("../models/Purchase");
    const purchase = await Purchase.findById(req.params.purchaseId)
      .populate("course", "title price");
    if (!purchase) return res.status(404).json({ success: false, message: "Purchase not found" });

    const role = Array.isArray(req.user.role) ? req.user.role[0] : req.user.role;
    const isOwner = purchase.user.toString() === req.user._id.toString();
    if (!isOwner && role !== "admin") {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    // One invoice per order: every purchase sharing the order reference
    const orderPurchases = purchase.orderReference
      ? await Purchase.find({ orderReference: purchase.orderReference, user: purchase.user }).populate("course", "title price").sort({ createdAt: 1 })
      : [purchase];
    const User = require("../models/User");
    const customer = await User.findById(purchase.user).select("firstname lastname email");

    const { generateInvoicePDF } = require("../utils/generateInvoicePDF");
    const { filePath } = await generateInvoicePDF(orderPurchases, customer);
    streamFile(req, res, filePath, `invoice_${purchase._id}.pdf`);
  } catch (error) {
    console.error("invoice error:", error.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

module.exports = router;
