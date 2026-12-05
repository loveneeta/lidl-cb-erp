import { CentralStoreLedgerType, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';

export async function recordCentralStoreMovement(
  input: {
    productId: string;
    type: CentralStoreLedgerType;
    quantityDelta: number;
    referenceId?: string;
    notes?: string;
  },
  actorId: string,
  tx?: Prisma.TransactionClient
) {
  const run = async (client: Prisma.TransactionClient) => {
    const product = await client.product.findUnique({ where: { id: input.productId } });
    if (!product) {
      throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
    }

    const existingStock = await client.centralStoreStock.findUnique({
      where: { productId: product.id },
    });
    const currentQty = existingStock?.quantityOnHand ?? 0;
    const nextBalance = currentQty + input.quantityDelta;

    if (nextBalance < 0) {
      throw new AppError(
        `Insufficient central store stock for ${product.code}: available ${currentQty} pcs, requested deduction ${Math.abs(input.quantityDelta)} pcs`,
        409,
        'NEGATIVE_STORE_STOCK_FORBIDDEN'
      );
    }

    const stock = await client.centralStoreStock.upsert({
      where: { productId: product.id },
      update: { quantityOnHand: nextBalance },
      create: { productId: product.id, quantityOnHand: nextBalance },
    });

    const ledger = await client.centralStoreLedger.create({
      data: {
        productId: product.id,
        type: input.type,
        quantity: input.quantityDelta,
        balanceAfter: nextBalance,
        referenceId: input.referenceId,
        notes: input.notes,
        createdById: actorId,
      },
    });

    await recordAuditLog(
      {
        userId: actorId,
        action: `STORE_${input.type}`,
        entityType: 'CentralStoreStock',
        entityId: stock.id,
        beforeData: { quantityOnHand: currentQty },
        afterData: { quantityOnHand: nextBalance, delta: input.quantityDelta, referenceId: input.referenceId },
      },
      client
    );

    return { stock, ledger };
  };

  if (tx) return run(tx);
  return prisma.$transaction(run);
}
