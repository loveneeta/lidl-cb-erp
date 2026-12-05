import { Router, Request, Response, NextFunction } from 'express';
import { RoleName } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import {
  approveTransferRequest,
  confirmTransferReceipt,
  createTransferRequest,
  rejectTransferRequest,
} from './transfers.service';
import { sendTelegramAlert } from '../notifications/telegram.service';

export const transfersRouter = Router();

const createTransferSchema = z.object({
  batchId: z.string().min(1),
  fromDepartmentId: z.string().min(1),
  toDepartmentId: z.string().min(1),
  requestedQty: z.number().int().positive(),
  idempotencyKey: z.string().min(4).max(100).optional(),
});

const approveSchema = z.object({
  approvedQty: z.number().int().positive().optional(),
});

const rejectSchema = z.object({
  rejectionReason: z.string().min(3).max(300),
});

const receiveSchema = z.object({
  receivedQty: z.number().int().positive(),
});

transfersRouter.get(
  '/',
  requireAuth,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const transfers = await prisma.transferRequest.findMany({
        orderBy: { requestedAt: 'desc' },
        take: 100,
        include: {
          batch: { select: { id: true, batchNumber: true, product: { select: { code: true, name: true } } } },
          fromDepartment: { select: { id: true, code: true, name: true } },
          toDepartment: { select: { id: true, code: true, name: true } },
          requestedBy: { select: { fullName: true } },
          reviewedBy: { select: { fullName: true } },
          receivedBy: { select: { fullName: true } },
        },
      });
      res.json({ success: true, data: transfers });
    } catch (err) {
      next(err);
    }
  }
);

transfersRouter.post(
  '/',
  requireAuth,
  requirePermission('transfers:request'),
  validateBody(createTransferSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const transfer = await createTransferRequest(req.body, req.user!.id);
      void sendTelegramAlert(
        `LIDL CB Transfer Pending Approval: ${transfer.transferNumber} (${transfer.batch.batchNumber}) — ${transfer.requestedQty} pcs from ${transfer.fromDepartment.code} to ${transfer.toDepartment.code}`
      );
      res.status(201).json({ success: true, data: transfer });
    } catch (err) {
      next(err);
    }
  }
);

transfersRouter.post(
  '/:id/approve',
  requireAuth,
  requireRole(RoleName.ADMIN),
  validateBody(approveSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const updated = await approveTransferRequest(
        String(req.params.id),
        req.body.approvedQty,
        req.user!.id
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

transfersRouter.post(
  '/:id/reject',
  requireAuth,
  requireRole(RoleName.ADMIN),
  validateBody(rejectSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const updated = await rejectTransferRequest(
        String(req.params.id),
        req.body.rejectionReason,
        req.user!.id
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

transfersRouter.post(
  '/:id/receive',
  requireAuth,
  requirePermission('transfers:receive'),
  validateBody(receiveSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const updated = await confirmTransferReceipt(
        String(req.params.id),
        req.body.receivedQty,
        req.user!.id
      );
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);
