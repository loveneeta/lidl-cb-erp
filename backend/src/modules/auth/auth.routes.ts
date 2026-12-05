import { Router, Request, Response, NextFunction } from 'express';
import { RoleName } from '@prisma/client';
import { z } from 'zod';
import { validateBody } from '../../middleware/validate';
import { requireAuth, requireRole } from '../../middleware/auth';
import { createRateLimiter } from '../../middleware/rateLimit';
import { prisma } from '../../config/prisma';
import {
  createUserAccount,
  loginUser,
  logoutUser,
  refreshAccessToken,
} from './auth.service';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2).max(120),
  roleName: z.nativeEnum(RoleName),
  departmentId: z.string().nullable().optional(),
});

const loginLimiter = createRateLimiter(15 * 60 * 1000, 30);

authRouter.post(
  '/login',
  loginLimiter,
  validateBody(loginSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await loginUser(req.body.email, req.body.password, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  '/refresh',
  validateBody(refreshSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await refreshAccessToken(req.body.refreshToken);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post('/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await logoutUser(req.body?.refreshToken, req.user?.id);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req: Request, res: Response) => {
  res.json({ success: true, data: req.user });
});

authRouter.get(
  '/users',
  requireAuth,
  requireRole(RoleName.ADMIN),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const users = await prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          fullName: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          role: { select: { name: true, description: true } },
          department: { select: { id: true, code: true, name: true } },
        },
      });
      res.json({ success: true, data: users });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  '/users',
  requireAuth,
  requireRole(RoleName.ADMIN),
  validateBody(createUserSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const created = await createUserAccount(req.body, req.user!.id);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);
