import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';

export const qcRouter = Router();

const createQcSchema = z.object({
  batchId: z.string().min(1),
  departmentId: z.string().min(1),
  inspectedQty: z.number().int().positive(),
  passedQty: z.number().int().min(0),
  rejectedQty: z.number().int().min(0),
  reworkQty: z.number().int().min(0),
  reworkTargetDepartmentId: z.string().nullable().optional(),
  defectNotes: z.string().max(400).optional(),
});

qcRouter.get(
  '/inspections',
  requireAuth,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const inspections = await prisma.qcInspection.findMany({
        take: 100,
        orderBy: { inspectedAt: 'desc' },
      });
      res.json({ success: true, data: inspections });
    } catch (err) {
      next(err);
    }
  }
);

qcRouter.post(
  '/inspections',
  requireAuth,
  requirePermission('qc:inspect'),
  validateBody(createQcSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { inspectedQty, passedQty, rejectedQty, reworkQty } = req.body;
      if (passedQty + rejectedQty + reworkQty !== inspectedQty) {
        throw new AppError(
          'passedQty + rejectedQty + reworkQty must equal inspectedQty',
          400,
          'QC_SUM_MISMATCH'
        );
      }

      const inspection = await prisma.$transaction(async (tx) => {
        const created = await tx.qcInspection.create({
          data: {
            batchId: req.body.batchId,
            departmentId: req.body.departmentId,
            inspectedQty,
            passedQty,
            rejectedQty,
            reworkQty,
            reworkTargetDepartmentId: req.body.reworkTargetDepartmentId || null,
            defectNotes: req.body.defectNotes || null,
            inspectorId: req.user!.id,
          },
        });

        // If rework is routed to a target department, credit its availableWip atomically
        if (reworkQty > 0 && req.body.reworkTargetDepartmentId) {
          await tx.batchStageState.updateMany({
            where: {
              batchId: req.body.batchId,
              departmentId: req.body.reworkTargetDepartmentId,
            },
            data: {
              receivedQty: { increment: reworkQty },
              availableWip: { increment: reworkQty },
            },
          });
        }

        await recordAuditLog(
          {
            userId: req.user!.id,
            action: 'QC_INSPECTION_RECORDED',
            entityType: 'QcInspection',
            entityId: created.id,
            afterData: created,
          },
          tx
        );

        return created;
      });

      res.status(201).json({ success: true, data: inspection });
    } catch (err) {
      next(err);
    }
  }
);
