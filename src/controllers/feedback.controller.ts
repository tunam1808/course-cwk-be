// controllers/feedback.controller.ts
import { Request, Response } from "express";
import crypto from "crypto";
import { prisma } from "../database";
import { bunnyStorageService } from "../services/bunny-storage.service";

// Đuôi file lấy theo MIME type, không tin vào tên file client gửi lên
const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function handleError(res: Response, error: unknown) {
  console.error("[Feedback]", error);
  res.status(500).json({ message: "Lỗi server, vui lòng thử lại" });
}

export const FeedbackController = {
  /** GET /api/new-page/feedback */
  async getAll(_req: Request, res: Response) {
    try {
      const items = await prisma.customerFeedback.findMany({
        orderBy: { createdAt: "desc" },
      });
      res.json(items);
    } catch (error) {
      handleError(res, error);
    }
  },

  /** POST /api/new-page/feedback — multipart, field "image" */
  async create(req: Request, res: Response) {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ message: "Chưa chọn ảnh" });
      }

      const ext = IMAGE_TYPES[file.mimetype];
      if (!ext) {
        return res
          .status(400)
          .json({ message: "Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP" });
      }

      const imageKey = `feedback/${crypto.randomUUID()}.${ext}`;
      const imageUrl = await bunnyStorageService.upload(
        file.buffer,
        imageKey,
        file.mimetype,
      );

      try {
        const item = await prisma.customerFeedback.create({
          data: { imageKey, imageUrl },
        });
        res.status(201).json(item);
      } catch (error) {
        // Lưu DB lỗi thì xóa ảnh vừa upload để không để lại file rác
        await bunnyStorageService.delete(imageKey);
        throw error;
      }
    } catch (error) {
      handleError(res, error);
    }
  },

  /** DELETE /api/new-page/feedback/:id */
  async remove(req: Request, res: Response) {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ message: "id không hợp lệ" });
      }

      const item = await prisma.customerFeedback.findUnique({ where: { id } });
      if (!item) {
        return res.status(404).json({ message: "Không tìm thấy ảnh" });
      }

      await prisma.customerFeedback.delete({ where: { id } });
      await bunnyStorageService.delete(item.imageKey);

      res.json({ message: "Xóa ảnh thành công" });
    } catch (error) {
      handleError(res, error);
    }
  },
};
