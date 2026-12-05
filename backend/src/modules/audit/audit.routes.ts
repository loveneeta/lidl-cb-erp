import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission } from '../../middleware/auth';

export const auditRouter = Router();

auditRouter.get(
  '/',
  requireAuth,
  requirePermission('audit:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const limit = Math.min(Number(req.query.limit ?? 50), 200);
      const logs = await prisma.auditLog.findMany({
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, email: true, fullName: true } },
        },
      });
      res.json({ success: true, data: logs });
    } catch (err) {
      next(err);
    }
  }
);
