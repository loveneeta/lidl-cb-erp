import { Router, Request, Response, NextFunction } from 'express';
import { MaterialLedgerType, MaterialUnit } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';
import { recordMaterialMovement } from './materials.service';

export const materialsRouter = Router();

const createMaterialSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  category: z.string().min(2).max(60),
  unit: z.nativeEnum(MaterialUnit),
  initialStock: z.number().min(0).default(0),
  reorderLevel: z.number().min(0).default(0),
  unitCost: z.number().min(0).default(0),
});

const movementSchema = z.object({
  type: z.enum(['ISSUE_TO_PRODUCTION', 'RETURN_FROM_PRODUCTION', 'ADJUSTMENT', 'RECEIPT']),
  quantity: z.number().refine((v) => v !== 0, 'Quantity cannot be zero'),
  referenceId: z.string().optional(),
  notes: z.string().max(300).optional(),
});

materialsRouter.get(
  '/',
  requireAuth,
  requirePermission('materials:read'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const materials = await prisma.material.findMany({
        orderBy: { code: 'asc' },
      });
      res.json({ success: true, data: materials });
    } catch (err) {
      next(err);
    }
  }
);

materialsRouter.post(
  '/',
  requireAuth,
  requirePermission('materials:manage'),
  validateBody(createMaterialSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const code = req.body.code.toUpperCase().trim();
      const existing = await prisma.material.findUnique({ where: { code } });
      if (existing) {
        throw new AppError(`Material code ${code} already exists`, 409, 'DUPLICATE_CODE');
      }

      const created = await prisma.$transaction(async (tx) => {
        const mat = await tx.material.create({
          data: {
            code,
            name: req.body.name,
            category: req.body.category,
            unit: req.body.unit,
            currentStock: req.body.initialStock,
            reorderLevel: req.body.reorderLevel,
            unitCost: req.body.unitCost,
          },
        });

        if (req.body.initialStock > 0) {
          await tx.materialLedger.create({
            data: {
              materialId: mat.id,
              type: MaterialLedgerType.RECEIPT,
              quantity: req.body.initialStock,
              balanceAfter: req.body.initialStock,
              notes: 'Opening stock',
              createdById: req.user!.id,
            },
          });
        }

        await recordAuditLog(
          {
            userId: req.user!.id,
            action: 'MATERIAL_CREATED',
            entityType: 'Material',
            entityId: mat.id,
            afterData: mat,
          },
          tx
        );

        return mat;
      });

      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);

materialsRouter.post(
  '/:id/movements',
  requireAuth,
  requirePermission('materials:manage'),
  validateBody(movementSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const materialId = String(req.params.id);
      const { type, quantity, referenceId, notes } = req.body as z.infer<typeof movementSchema>;

      let delta = quantity;
      if (type === 'ISSUE_TO_PRODUCTION') {
        delta = -Math.abs(quantity);
      } else if (type === 'RETURN_FROM_PRODUCTION' || type === 'RECEIPT') {
        delta = Math.abs(quantity);
      }

      const result = await recordMaterialMovement(
        {
          materialId,
          type: type as MaterialLedgerType,
          quantityDelta: delta,
          referenceId,
          notes,
        },
        req.user!.id
      );

      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

materialsRouter.get(
  '/:id/ledger',
  requireAuth,
  requirePermission('materials:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const materialId = String(req.params.id);
      const entries = await prisma.materialLedger.findMany({
        where: { materialId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      res.json({ success: true, data: entries });
    } catch (err) {
      next(err);
    }
  }
);
