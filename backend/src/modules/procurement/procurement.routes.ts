import { Router, Request, Response, NextFunction } from 'express';
import { MaterialLedgerType, PurchaseOrderStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';
import { recordMaterialMovement } from '../materials/materials.service';

export const procurementRouter = Router();

const createSupplierSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  contactPerson: z.string().max(120).optional(),
  phone: z.string().max(40).optional(),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().max(300).optional(),
});

const createPoSchema = z.object({
  poNumber: z.string().min(2).max(40),
  supplierId: z.string().min(1),
  expectedDate: z.string().optional(),
  notes: z.string().max(500).optional(),
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        orderedQty: z.number().positive(),
        unitPrice: z.number().min(0),
      })
    )
    .min(1),
});

const receivePoSchema = z.object({
  items: z
    .array(
      z.object({
        poItemId: z.string().min(1),
        receiveQty: z.number().positive(),
      })
    )
    .min(1),
  notes: z.string().max(300).optional(),
});

// ---- SUPPLIERS ----

procurementRouter.get(
  '/suppliers',
  requireAuth,
  requirePermission('materials:read'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const suppliers = await prisma.supplier.findMany({
        orderBy: { name: 'asc' },
        include: { _count: { select: { purchaseOrders: true } } },
      });
      res.json({ success: true, data: suppliers });
    } catch (err) {
      next(err);
    }
  }
);

procurementRouter.post(
  '/suppliers',
  requireAuth,
  requirePermission('procurement:manage'),
  validateBody(createSupplierSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const code = req.body.code.toUpperCase().trim();
      const existing = await prisma.supplier.findUnique({ where: { code } });
      if (existing) {
        throw new AppError(`Supplier code ${code} already exists`, 409, 'DUPLICATE_CODE');
      }

      const supplier = await prisma.$transaction(async (tx) => {
        const created = await tx.supplier.create({
          data: {
            code,
            name: req.body.name,
            contactPerson: req.body.contactPerson || null,
            phone: req.body.phone || null,
            email: req.body.email || null,
            address: req.body.address || null,
          },
        });
        await recordAuditLog(
          {
            userId: req.user!.id,
            action: 'SUPPLIER_CREATED',
            entityType: 'Supplier',
            entityId: created.id,
            afterData: created,
          },
          tx
        );
        return created;
      });

      res.status(201).json({ success: true, data: supplier });
    } catch (err) {
      next(err);
    }
  }
);

// ---- PURCHASE ORDERS ----

procurementRouter.get(
  '/purchase-orders',
  requireAuth,
  requirePermission('materials:read'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const pos = await prisma.purchaseOrder.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          supplier: { select: { id: true, code: true, name: true } },
          items: {
            include: {
              material: { select: { id: true, code: true, name: true, unit: true } },
            },
          },
        },
      });
      res.json({ success: true, data: pos });
    } catch (err) {
      next(err);
    }
  }
);

procurementRouter.post(
  '/purchase-orders',
  requireAuth,
  requirePermission('procurement:manage'),
  validateBody(createPoSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const poNumber = req.body.poNumber.toUpperCase().trim();
      const existing = await prisma.purchaseOrder.findUnique({ where: { poNumber } });
      if (existing) {
        throw new AppError(`PO number ${poNumber} already exists`, 409, 'DUPLICATE_PO');
      }

      const supplier = await prisma.supplier.findUnique({ where: { id: req.body.supplierId } });
      if (!supplier) {
        throw new AppError('Supplier not found', 404, 'SUPPLIER_NOT_FOUND');
      }

      const created = await prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.create({
          data: {
            poNumber,
            supplierId: supplier.id,
            expectedDate: req.body.expectedDate ? new Date(req.body.expectedDate) : null,
            notes: req.body.notes || null,
            status: PurchaseOrderStatus.ORDERED,
            createdById: req.user!.id,
            items: {
              create: req.body.items.map(
                (item: { materialId: string; orderedQty: number; unitPrice: number }) => ({
                  materialId: item.materialId,
                  orderedQty: item.orderedQty,
                  unitPrice: item.unitPrice,
                })
              ),
            },
          },
          include: {
            supplier: { select: { id: true, code: true, name: true } },
            items: {
              include: {
                material: { select: { id: true, code: true, name: true, unit: true } },
              },
            },
          },
        });

        await recordAuditLog(
          {
            userId: req.user!.id,
            action: 'PURCHASE_ORDER_CREATED',
            entityType: 'PurchaseOrder',
            entityId: po.id,
            afterData: { poNumber: po.poNumber, supplierId: supplier.id, itemCount: po.items.length },
          },
          tx
        );

        return po;
      });

      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);

procurementRouter.post(
  '/purchase-orders/:id/receive',
  requireAuth,
  requirePermission('materials:manage'),
  validateBody(receivePoSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const poId = String(req.params.id);
      const { items, notes } = req.body as z.infer<typeof receivePoSchema>;

      const updatedPo = await prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.findUnique({
          where: { id: poId },
          include: { items: true },
        });
        if (!po) {
          throw new AppError('Purchase order not found', 404, 'PO_NOT_FOUND');
        }
        if (po.status === PurchaseOrderStatus.CANCELLED || po.status === PurchaseOrderStatus.RECEIVED) {
          throw new AppError(`Cannot receive against PO in status ${po.status}`, 400, 'INVALID_PO_STATUS');
        }

        const itemMap = new Map(po.items.map((i) => [i.id, i]));

        for (const rec of items) {
          const poItem = itemMap.get(rec.poItemId);
          if (!poItem) {
            throw new AppError(`PO item ${rec.poItemId} not found on this order`, 404, 'PO_ITEM_NOT_FOUND');
          }
          const newReceived = Number(poItem.receivedQty) + rec.receiveQty;
          if (newReceived > Number(poItem.orderedQty)) {
            throw new AppError(
              `Cannot receive more than ordered quantity (${poItem.orderedQty}) for PO item`,
              400,
              'OVER_RECEIPT_FORBIDDEN'
            );
          }

          await tx.purchaseOrderItem.update({
            where: { id: poItem.id },
            data: { receivedQty: newReceived },
          });

          await recordMaterialMovement(
            {
              materialId: poItem.materialId,
              type: MaterialLedgerType.RECEIPT,
              quantityDelta: rec.receiveQty,
              referenceId: po.poNumber,
              notes: notes || `Receipt against ${po.poNumber}`,
            },
            req.user!.id,
            tx
          );
        }

        const refreshedItems = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id } });
        const allReceived = refreshedItems.every((i) => Number(i.receivedQty) >= Number(i.orderedQty));
        const nextStatus = allReceived ? PurchaseOrderStatus.RECEIVED : PurchaseOrderStatus.PARTIAL;

        const savedPo = await tx.purchaseOrder.update({
          where: { id: po.id },
          data: { status: nextStatus },
          include: {
            supplier: { select: { id: true, code: true, name: true } },
            items: {
              include: {
                material: { select: { id: true, code: true, name: true, unit: true } },
              },
            },
          },
        });

        await recordAuditLog(
          {
            userId: req.user!.id,
            action: 'PURCHASE_ORDER_RECEIVED',
            entityType: 'PurchaseOrder',
            entityId: po.id,
            beforeData: { status: po.status },
            afterData: { status: nextStatus, receivedItems: items },
          },
          tx
        );

        return savedPo;
      });

      res.json({ success: true, data: updatedPo });
    } catch (err) {
      next(err);
    }
  }
);
