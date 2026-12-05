import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { CentralStoreLedgerType } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { recordCentralStoreMovement } from './store.service';

export const storeRouter = Router();

const dispatchSchema = z.object({
  productId: z.string().min(1),
  customerName: z.string().min(2).max(150),
  quantity: z.number().int().positive(),
  notes: z.string().max(300).optional(),
});

const adjustmentSchema = z.object({
  productId: z.string().min(1),
  type: z.enum(['RETURN', 'ADJUSTMENT']),
  quantityDelta: z.number().int().refine((v) => v !== 0, 'Delta cannot be zero'),
  notes: z.string().min(3).max(300),
});

storeRouter.get(
  '/',
  requireAuth,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [stocks, ledger, dispatches] = await Promise.all([
        prisma.centralStoreStock.findMany({
          include: { product: { select: { id: true, code: true, name: true, category: true } } },
          orderBy: { product: { code: 'asc' } },
        }),
        prisma.centralStoreLedger.findMany({
          take: 50,
          orderBy: { createdAt: 'desc' },
          include: { product: { select: { code: true, name: true } } },
        }),
        prisma.dispatchOrder.findMany({
          take: 50,
          orderBy: { dispatchedAt: 'desc' },
          include: { product: { select: { code: true, name: true } } },
        }),
      ]);
      res.json({ success: true, data: { stocks, ledger, dispatches } });
    } catch (err) {
      next(err);
    }
  }
);

storeRouter.post(
  '/dispatches',
  requireAuth,
  requirePermission('dispatch:manage'),
  validateBody(dispatchSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dispatchNumber = `DSP-${Date.now().toString().slice(-8)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      const result = await prisma.$transaction(async (tx) => {
        const movement = await recordCentralStoreMovement(
          {
            productId: req.body.productId,
            type: CentralStoreLedgerType.DISPATCH,
            quantityDelta: -Math.abs(req.body.quantity),
            referenceId: dispatchNumber,
            notes: `Dispatched to ${req.body.customerName}`,
          },
          req.user!.id,
          tx
        );

        const dispatch = await tx.dispatchOrder.create({
          data: {
            dispatchNumber,
            productId: req.body.productId,
            customerName: req.body.customerName,
            quantity: req.body.quantity,
            notes: req.body.notes || null,
            dispatchedById: req.user!.id,
          },
          include: { product: { select: { code: true, name: true } } },
        });

        return { dispatch, stock: movement.stock };
      });

      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

storeRouter.post(
  '/adjustments',
  requireAuth,
  requirePermission('store:manage'),
  validateBody(adjustmentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const delta =
        req.body.type === 'RETURN'
          ? Math.abs(req.body.quantityDelta)
          : req.body.quantityDelta;

      const result = await recordCentralStoreMovement(
        {
          productId: req.body.productId,
          type: req.body.type as CentralStoreLedgerType,
          quantityDelta: delta,
          notes: req.body.notes,
        },
        req.user!.id
      );

      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);
