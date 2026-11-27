// routes/new-page.route.ts
import { Router, RequestHandler } from "express";
import multer from "multer";
import { NewPageController } from "../controllers/landingpage-intro.controller";
import { FeedbackController } from "../controllers/feedback.controller";
import { authenticate, authorizeAdmin } from "../middlewares/auth.middleware";

const router = Router();

/* ===================== UPLOAD ẢNH ======================== */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }, // tối đa 5MB
});

// Trả lỗi của multer về dạng JSON
const uploadImage: RequestHandler = (req, res, next) => {
  upload.single("image")(req, res, (error: unknown) => {
    if (!error) return next();

    const tooLarge =
      error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE";
    res
      .status(400)
      .json({ message: tooLarge ? "Ảnh tối đa 5MB" : "File ảnh không hợp lệ" });
  });
};

/* ===================== PUBLIC ROUTES ===================== */
router.get("/intro", NewPageController.getIntro);
router.get("/industries", NewPageController.getIndustries);
router.get("/feedback", FeedbackController.getAll);

/* ===================== ADMIN ROUTES ====================== */
// Upload (dùng chung cho intro và video mẫu)
router.post(
  "/prepare",
  authenticate,
  authorizeAdmin,
  NewPageController.prepareUpload,
);
router.post(
  "/sign",
  authenticate,
  authorizeAdmin,
  NewPageController.signUpload,
);

// Video intro
router.post(
  "/intro",
  authenticate,
  authorizeAdmin,
  NewPageController.saveIntro,
);
router.delete(
  "/intro",
  authenticate,
  authorizeAdmin,
  NewPageController.deleteIntro,
);

// Ngành nghề
router.post(
  "/industries",
  authenticate,
  authorizeAdmin,
  NewPageController.createIndustry,
);
router.put(
  "/industries/:id",
  authenticate,
  authorizeAdmin,
  NewPageController.updateIndustry,
);
router.delete(
  "/industries/:id",
  authenticate,
  authorizeAdmin,
  NewPageController.deleteIndustry,
);

// Video mẫu
router.post(
  "/industries/:id/videos",
  authenticate,
  authorizeAdmin,
  NewPageController.saveSampleVideo,
);
router.delete(
  "/videos/:id",
  authenticate,
  authorizeAdmin,
  NewPageController.deleteSampleVideo,
);

// Ảnh feedback
router.post(
  "/feedback",
  authenticate,
  authorizeAdmin,
  uploadImage, // đặt sau xác thực để người lạ không upload được
  FeedbackController.create,
);
router.delete(
  "/feedback/:id",
  authenticate,
  authorizeAdmin,
  FeedbackController.remove,
);

export default router;
