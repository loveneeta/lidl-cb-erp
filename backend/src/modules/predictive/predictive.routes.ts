import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { calculateBatchEstimation } from './estimation.service';
import { runPredictiveForecast } from './predictive.service';

export const predictiveRouter = Router();

const runSchema = z.object({
  horizonDays: z.number().int().min(1).max(90).default(30),
  batchIds: z.array(z.string().min(1)).optional(),
});

predictiveRouter.post(
  '/run',
  requireAuth,
  requirePermission('predictive:run'),
  validateBody(runSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const run = await runPredictiveForecast(
        'MANUAL_RECALCULATE',
        req.user!.id,
        req.body.horizonDays,
        req.body.batchIds
      );
      res.status(201).json({ success: true, data: run });
    } catch (err) {
      next(err);
    }
  }
);

predictiveRouter.get(
  '/latest',
  requireAuth,
  requirePermission('predictive:read'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const latest = await prisma.forecastRun.findFirst({
        orderBy: { runAt: 'desc' },
        include: {
          stageForecasts: {
            orderBy: [{ dayIndex: 'asc' }, { department: { sequenceOrder: 'asc' } }],
            include: {
              batch: { select: { id: true, batchNumber: true, plannedQuantity: true } },
              department: { select: { id: true, code: true, name: true, sequenceOrder: true } },
            },
          },
          recommendations: {
            include: {
              batch: { select: { id: true, batchNumber: true } },
              department: { select: { id: true, code: true, name: true } },
            },
          },
        },
      });
      res.json({ success: true, data: latest });
    } catch (err) {
      next(err);
    }
  }
);

predictiveRouter.get(
  '/batches/:batchId/estimation',
  requireAuth,
  requirePermission('predictive:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await calculateBatchEstimation(String(req.params.batchId));
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);
