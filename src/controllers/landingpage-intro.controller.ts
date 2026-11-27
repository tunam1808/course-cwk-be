// controllers/new-page.controller.ts
import { Request, Response } from "express";
import { prisma } from "../database";
import { bunnyService } from "../services/bunny.service";
import crypto from "crypto";

const INTRO_KEY = 1;
const MAX_NAME = 80; // tên ngành
const MAX_TITLE = 191; // VARCHAR(191)

// ─── Helpers ──────────────────────────────────────────────────────────────────
function parseId(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

/** Lấy và kiểm tra thông tin video client gửi lên */
function parseVideo(body: any) {
  const videoId = cleanText(body?.videoId);
  const title = cleanText(body?.title).slice(0, MAX_TITLE);
  const size = Number(body?.fileSize);

  if (!videoId || !title) return null;
  return { videoId, title, fileSize: size > 0 ? size : null };
}

/** Xóa video trên Bunny: lỗi thì chỉ ghi log, không làm hỏng request */
async function removeFromBunny(videoIds: string[]) {
  await Promise.all(
    videoIds.map(async (videoId) => {
      try {
        await bunnyService.deleteVideo(videoId);
      } catch (error) {
        console.error(`[NewPage] Không xóa được video ${videoId}:`, error);
      }
    }),
  );
}

/** Đổi mã lỗi Prisma thành response dễ hiểu */
function handleError(
  res: Response,
  error: unknown,
  messages: { duplicate?: string; notFound?: string } = {},
) {
  const code = (error as { code?: string })?.code;

  if (code === "P2002" && messages.duplicate) {
    return res.status(409).json({ message: messages.duplicate });
  }
  // P2025: không có bản ghi, P2003: khóa ngoại không tồn tại
  if ((code === "P2025" || code === "P2003") && messages.notFound) {
    return res.status(404).json({ message: messages.notFound });
  }

  console.error("[NewPage]", error);
  return res.status(500).json({ message: "Lỗi server, vui lòng thử lại" });
}

export const NewPageController = {
  // ═══ UPLOAD (dùng chung cho intro và video mẫu) ═════════════════════════════

  /**
   * POST /api/new-page/prepare
   * Body: { title? }
   */
  async prepareUpload(req: Request, res: Response) {
    try {
      const title = cleanText(req.body?.title) || "new-page";
      const videoId = await bunnyService.createVideo(title);
      res.json({ videoId });
    } catch (error) {
      handleError(res, error);
    }
  },

  /**
   * POST /api/new-page/sign
   * Body: { videoId }
   */
  async signUpload(req: Request, res: Response) {
    try {
      const videoId = cleanText(req.body?.videoId);
      if (!videoId) {
        return res.status(400).json({ message: "Thiếu videoId" });
      }

      const { BUNNY_LIBRARY_ID, BUNNY_ACCESS_KEY } = process.env;
      if (!BUNNY_LIBRARY_ID || !BUNNY_ACCESS_KEY) {
        throw new Error("Thiếu cấu hình BUNNY_LIBRARY_ID / BUNNY_ACCESS_KEY");
      }

      // Không cấp chữ ký để ghi đè video đã lưu
      const saved = await prisma.newPageVideo.findUnique({
        where: { videoId },
      });
      if (saved) {
        return res.status(409).json({ message: "Video này đã được lưu" });
      }

      const expire = Math.floor(Date.now() / 1000) + 60 * 60; // 1 giờ
      const signature = crypto
        .createHash("sha256")
        .update(`${BUNNY_LIBRARY_ID}${BUNNY_ACCESS_KEY}${expire}${videoId}`)
        .digest("hex");

      res.json({ signature, expire });
    } catch (error) {
      handleError(res, error);
    }
  },

  // ═══ VIDEO INTRO ════════════════════════════════════════════════════════════

  /**
   * GET /api/new-page/intro
   * Trả về video intro hoặc null
   */
  async getIntro(_req: Request, res: Response) {
    try {
      const intro = await prisma.newPageVideo.findUnique({
        where: { introKey: INTRO_KEY },
      });
      res.json(intro);
    } catch (error) {
      handleError(res, error);
    }
  },

  /**
   * POST /api/new-page/intro
   * Body: { videoId, title, fileSize? }
   */
  async saveIntro(req: Request, res: Response) {
    try {
      const video = parseVideo(req.body);
      if (!video) {
        return res.status(400).json({ message: "Thiếu videoId hoặc title" });
      }

      const existing = await prisma.newPageVideo.findUnique({
        where: { introKey: INTRO_KEY },
      });

      const intro = await prisma.newPageVideo.upsert({
        where: { introKey: INTRO_KEY },
        update: video,
        create: { ...video, introKey: INTRO_KEY },
      });

      // Chỉ xóa video cũ sau khi DB đã lưu thành công
      if (existing && existing.videoId !== video.videoId) {
        await removeFromBunny([existing.videoId]);
      }

      res.json({ message: "Lưu video intro thành công", intro });
    } catch (error) {
      handleError(res, error, { duplicate: "Video này đã được sử dụng" });
    }
  },

  /**
   * DELETE /api/new-page/intro
   */
  async deleteIntro(_req: Request, res: Response) {
    try {
      const intro = await prisma.newPageVideo.delete({
        where: { introKey: INTRO_KEY },
      });
      await removeFromBunny([intro.videoId]);

      res.json({ message: "Xóa video intro thành công" });
    } catch (error) {
      handleError(res, error, { notFound: "Chưa có video intro" });
    }
  },

  // ═══ NGÀNH NGHỀ ═════════════════════════════════════════════════════════════

  /**
   * GET /api/new-page/industries
   * Danh sách ngành kèm video mẫu
   */
  async getIndustries(_req: Request, res: Response) {
    try {
      const industries = await prisma.industry.findMany({
        orderBy: { createdAt: "desc" },
        include: { videos: { orderBy: { createdAt: "asc" } } },
      });
      res.json(industries);
    } catch (error) {
      handleError(res, error);
    }
  },

  /**
   * POST /api/new-page/industries
   * Body: { name }
   */
  async createIndustry(req: Request, res: Response) {
    try {
      const name = cleanText(req.body?.name);
      if (!name || name.length > MAX_NAME) {
        return res
          .status(400)
          .json({ message: `Tên ngành phải từ 1 đến ${MAX_NAME} ký tự` });
      }

      const industry = await prisma.industry.create({
        data: { name },
        include: { videos: true },
      });

      res.status(201).json(industry);
    } catch (error) {
      handleError(res, error, { duplicate: "Ngành nghề này đã tồn tại" });
    }
  },

  /**
   * PUT /api/new-page/industries/:id
   * Body: { name }
   */
  async updateIndustry(req: Request, res: Response) {
    try {
      const id = parseId(req.params.id);
      const name = cleanText(req.body?.name);

      if (!id) {
        return res.status(400).json({ message: "id không hợp lệ" });
      }
      if (!name || name.length > MAX_NAME) {
        return res
          .status(400)
          .json({ message: `Tên ngành phải từ 1 đến ${MAX_NAME} ký tự` });
      }

      const industry = await prisma.industry.update({
        where: { id },
        data: { name },
        include: { videos: { orderBy: { createdAt: "asc" } } },
      });

      res.json(industry);
    } catch (error) {
      handleError(res, error, {
        duplicate: "Ngành nghề này đã tồn tại",
        notFound: "Không tìm thấy ngành nghề",
      });
    }
  },

  /**
   * DELETE /api/new-page/industries/:id
   * Xóa ngành và toàn bộ video của ngành
   */
  async deleteIndustry(req: Request, res: Response) {
    try {
      const id = parseId(req.params.id);
      if (!id) {
        return res.status(400).json({ message: "id không hợp lệ" });
      }

      // Lấy danh sách video TRƯỚC khi xóa, vì Cascade sẽ xóa luôn bản ghi
      const industry = await prisma.industry.findUnique({
        where: { id },
        include: { videos: { select: { videoId: true } } },
      });
      if (!industry) {
        return res.status(404).json({ message: "Không tìm thấy ngành nghề" });
      }

      await prisma.industry.delete({ where: { id } });
      await removeFromBunny(industry.videos.map((v) => v.videoId));

      res.json({ message: "Xóa ngành nghề thành công" });
    } catch (error) {
      handleError(res, error, { notFound: "Không tìm thấy ngành nghề" });
    }
  },

  // ═══ VIDEO MẪU ══════════════════════════════════════════════════════════════

  /**
   * POST /api/new-page/industries/:id/videos
   * Body: { videoId, title, fileSize? }
   */
  async saveSampleVideo(req: Request, res: Response) {
    try {
      const industryId = parseId(req.params.id);
      const video = parseVideo(req.body);

      if (!industryId) {
        return res.status(400).json({ message: "id không hợp lệ" });
      }
      if (!video) {
        return res.status(400).json({ message: "Thiếu videoId hoặc title" });
      }

      const saved = await prisma.newPageVideo.create({
        data: { ...video, industryId },
      });

      res.status(201).json(saved);
    } catch (error) {
      handleError(res, error, {
        duplicate: "Video này đã được sử dụng",
        notFound: "Không tìm thấy ngành nghề",
      });
    }
  },

  /**
   * DELETE /api/new-page/videos/:id
   */
  async deleteSampleVideo(req: Request, res: Response) {
    try {
      const id = parseId(req.params.id);
      if (!id) {
        return res.status(400).json({ message: "id không hợp lệ" });
      }

      // Chỉ xóa video thuộc một ngành => không xóa nhầm video intro
      const video = await prisma.newPageVideo.delete({
        where: { id, industryId: { not: null } },
      });
      await removeFromBunny([video.videoId]);

      res.json({ message: "Xóa video thành công" });
    } catch (error) {
      handleError(res, error, { notFound: "Không tìm thấy video" });
    }
  },
};
