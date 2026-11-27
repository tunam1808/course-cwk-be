import express from "express";
import cors from "cors";
import dotenv from "dotenv";

import authRoutes from "./routes/auth.routes";
import userRoutes from "./routes/user.routes";
import courseRoutes from "./routes/course.routes";
import progressRoutes from "./routes/progress.routes";
import videoRoutes from "./routes/video.routes";
import introRoute from "./routes/intro.router";
import newPageRouter from "./routes/landingpage-intro.router"; // router cho landing page mới
import countdownRouter from "./routes/countdown.router";
import resourceRoutes from "./routes/resource.routes";
import scheduleRoutes from "./routes/schedule.router";
import pushRoutes from "./routes/push.routes";
import scoreRoutes from "./routes/score.routes";
import { startScheduleNotificationCron } from "./services/scheduleNotification.service";

dotenv.config();

const app = express();

// middleware
app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "https://course-cwk.vercel.app",
      "https://coursecwk.com",
      "https://www.coursecwk.com",
    ],
  }),
);

app.use(express.json({ limit: "6gb" }));
app.use(express.urlencoded({ limit: "6gb", extended: true }));

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/progress", progressRoutes);
app.use("/api/videos", videoRoutes);
app.use("/api/intro", introRoute);
app.use("/api/new-page", newPageRouter);
app.use("/api/countdown", countdownRouter);
app.use("/api", resourceRoutes);
app.use("/api/schedule", scheduleRoutes);
app.use("/api/push", pushRoutes);
app.use("/api/scores", scoreRoutes);

app.get("/", (req, res) => {
  res.send("Backend API running...");
});

const PORT = process.env.PORT || 4000;

// 👈 Tăng timeout lên 30 phút
const server = app.listen(PORT, () => {
  console.log(`Server đang chạy tại http://localhost:${PORT}`);
  // Bắt đầu quét lịch mỗi phút để gửi push nhắc "còn 1 tiếng nữa"
  startScheduleNotificationCron();
});

server.timeout = 30 * 60 * 1000;
server.keepAliveTimeout = 30 * 60 * 1000;
