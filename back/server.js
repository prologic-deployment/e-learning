const dotenv = require("dotenv");
dotenv.config();

const fs = require("fs");
const { createServer: createHttpServer } = require("http");
const { createServer: createHttpsServer } = require("https");
const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const app = require("./src/app");
const config = require("./src/config/env");
const connectDB = require("./src/config/db");
const redisClient = require("./src/config/redis.config");
const startDeadlineReminderJob = require("./src/jobs/deadlineReminder.job");
const { initBadges } = require("./src/services/badge.service");
const { ensureSuperUser } = require("./src/services/superUser.service");

// ✅ Fail fast on missing/invalid configuration
config.validateEnv();

// ✅ Production speaks HTTPS using the certificate and private key placed in
// src/certs; development keeps plain HTTP so no certificate is needed locally.
function createAppServer() {
  if (!config.isProd) return createHttpServer(app);

  const { certPath, keyPath } = config.ssl;
  [
    ["certificate", certPath],
    ["private key", keyPath]
  ].forEach(([label, file]) => {
    if (!fs.existsSync(file)) {
      throw new Error(
        `❌ HTTPS ${label} not found at ${file}. ` +
        "Add the files to back/src/certs (cert.pem, key.key) or set SSL_CERT_PATH / SSL_KEY_PATH."
      );
    }
  });

  return createHttpsServer(
    { cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath) },
    app
  );
}

// ✅ Create the HTTP(S) server with Socket.io
const httpServer = createAppServer();
const io = new Server(httpServer, {
  cors: {
    origin: config.corsOrigins,
    methods: ["GET", "POST"]
  }
});

// ✅ Map userId → socketId
const userSockets = new Map();

// ✅ SOCKET AUTH: the handshake must carry a valid JWT — anonymous sockets are
// rejected immediately instead of being able to register as any userId.
io.use((socket, next) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      (socket.handshake.headers?.authorization || "").replace("Bearer ", "");

    if (!token) {
      return next(new Error("Authentication required"));
    }

    const decoded = jwt.verify(token, config.jwtSecret);
    socket.data.userId = decoded.id;
    next();
  } catch (err) {
    next(new Error("Invalid token"));
  }
});

io.on("connection", (socket) => {
  const tokenUserId = socket.data.userId;

  socket.on("register", (userId) => {
    // ✅ The registered userId MUST match the authenticated token subject
    if (!userId || userId.toString() !== tokenUserId) {
      socket.emit("auth_error", { message: "userId does not match authenticated user" });
      return;
    }

    userSockets.set(userId.toString(), socket.id);
  });

  socket.on("disconnect", () => {
    userSockets.forEach((socketId, userId) => {
      if (socketId === socket.id) userSockets.delete(userId);
    });
  });
});

// ✅ Expose io and userSockets globally (used by notification.service)
global.io = io;
global.userSockets = userSockets;

const startServer = async () => {
  try {
    // 1. MongoDB
    console.log("📦 Connecting to MongoDB...");
    await connectDB();

    // 2. Badges
    console.log("🏅 Initializing badges...");
    await initBadges();

    // 2b. Super user from env — creates it only when ADMIN_EMAIL and
    // ADMIN_PASSWORD are set; otherwise (or if it already exists) nothing happens.
    const superUser = await ensureSuperUser();
    if (superUser.created) {
      console.log(`👑 Super user created: ${superUser.email}`);
    } else if (superUser.reason === "error") {
      console.warn(`⚠️  Super user not seeded: ${superUser.error}`);
    }

    // 3. Redis (optional — only when CACHE_ENABLED=true)
    await redisClient.connect();

    // 4. Cron job
    startDeadlineReminderJob();

    // 5. HTTP server
    const PORT = config.port;
    httpServer.listen(PORT, () => {
      console.log("\n" + "=".repeat(50));
      console.log(`🚀 Server started on port ${PORT}`);
      console.log(`📍 Environment: ${config.nodeEnv}`);
      console.log(`🔐 Protocol: ${config.isProd ? "HTTPS (TLS)" : "HTTP"}`);
      console.log(`🌐 URL: ${config.backendUrl}`);
      console.log(`🔌 Socket.io enabled (JWT-authenticated)`);
      console.log("=".repeat(50) + "\n");
    });
  } catch (error) {
    console.error("❌ Startup error:", error.message);
    process.exit(1);
  }
};

process.on("SIGINT", async () => {
  console.log("\n⏹️ Shutting down...");
  await redisClient.disconnect();
  const mongoose = require("mongoose");
  await mongoose.connection.close();
  console.log("✅ Shutdown complete");
  process.exit(0);
});

startServer();
