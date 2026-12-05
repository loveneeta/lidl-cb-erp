import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import {
  createBatch,
  createProductionOrder,
  logDepartmentProduction,
} from './production.service';
import { runPredictiveForecast } from '../predictive/predictive.service';

export const productionRouter = Router();

const createOrderSchema = z.object({
  orderNumber: z.string().min(2).max(40),
  productId: z.string().min(1),
  totalQuantity: z.number().int().positive().max(1000000),
  targetDeliveryDate: z.string().min(8),
  priority: z.number().int().min(1).max(5).default(3),
  notes: z.string().max(500).optional(),
  initialBatchNumber: z.string().min(2).max(40).optional(),
});

const createBatchSchema = z.object({
  batchNumber: z.string().min(2).max(40),
  plannedQuantity: z.number().int().positive().max(1000000),
  initialStageCode: z.string().optional(),
});

const logProductionSchema = z.object({
  departmentId: z.string().min(1),
  machineId: z.string().nullable().optional(),
  completedQty: z.number().int().min(0).default(0),
  rejectedQty: z.number().int().min(0).default(0),
  reworkQty: z.number().int().min(0).default(0),
  processingMinutes: z.number().int().min(0).default(0),
  notes: z.string().max(400).optional(),
});

productionRouter.get(
  '/orders',
  requireAuth,
  requirePermission('orders:read'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const orders = await prisma.productionOrder.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          product: { select: { id: true, code: true, name: true } },
          batches: {
            orderBy: { createdAt: 'asc' },
            include: {
              stageStates: {
                include: {
                  department: {
                    select: { id: true, code: true, name: true, sequenceOrder: true },
                  },
                },
              },
            },
          },
        },
      });
      res.json({ success: true, data: orders });
    } catch (err) {
      next(err);
    }
  }
);

productionRouter.post(
  '/orders',
  requireAuth,
  requirePermission('orders:write'),
  validateBody(createOrderSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const order = await createProductionOrder(req.body, req.user!.id);
      res.status(201).json({ success: true, data: order });
    } catch (err) {
      next(err);
    }
  }
);

productionRouter.post(
  '/orders/:orderId/batches',
  requireAuth,
  requirePermission('orders:write'),
  validateBody(createBatchSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const batch = await createBatch(
        {
          productionOrderId: String(req.params.orderId),
          ...req.body,
        },
        req.user!.id
      );
      res.status(201).json({ success: true, data: batch });
    } catch (err) {
      next(err);
    }
  }
);

productionRouter.get(
  '/batches',
  requireAuth,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const batches = await prisma.batch.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          product: { select: { id: true, code: true, name: true } },
          productionOrder: { select: { id: true, orderNumber: true, targetDeliveryDate: true } },
          stageStates: {
            include: {
              department: { select: { id: true, code: true, name: true, sequenceOrder: true } },
            },
          },
        },
      });
      res.json({ success: true, data: batches });
    } catch (err) {
      next(err);
    }
  }
);

productionRouter.get(
  '/departments/:departmentId/queue',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const departmentId = String(req.params.departmentId);
      const dept = await prisma.department.findUnique({
        where: { id: departmentId },
        include: { processConfig: true, machines: { orderBy: { code: 'asc' } } },
      });
      if (!dept) {
        throw new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND');
      }

      const stageStates = await prisma.batchStageState.findMany({
        where: { departmentId },
        include: {
          batch: {
            include: {
              product: { select: { id: true, code: true, name: true } },
              productionOrder: { select: { id: true, orderNumber: true, targetDeliveryDate: true } },
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
      });

      const recentLogs = await prisma.productionLog.findMany({
        where: { departmentId },
        take: 25,
        orderBy: { loggedAt: 'desc' },
        include: {
          batch: { select: { batchNumber: true } },
          machine: { select: { code: true, name: true } },
          loggedBy: { select: { fullName: true } },
        },
      });

      res.json({
        success: true,
        data: {
          department: dept,
          stageStates,
          recentLogs,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

productionRouter.post(
  '/batches/:batchId/log',
  requireAuth,
  requirePermission('production:log'),
  validateBody(logProductionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await logDepartmentProduction(
        {
          batchId: String(req.params.batchId),
          ...req.body,
        },
        req.user!.id
      );
      await runPredictiveForecast('PRODUCTION_LOGGED', req.user!.id);
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);
