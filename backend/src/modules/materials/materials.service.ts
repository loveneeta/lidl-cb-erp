import { MaterialLedgerType, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';

export async function recordMaterialMovement(
  input: {
    materialId: string;
    type: MaterialLedgerType;
    quantityDelta: number; // positive for RECEIPT/RETURN, negative for ISSUE, +/- for ADJUSTMENT
    referenceId?: string;
    notes?: string;
  },
  actorId: string,
  tx?: Prisma.TransactionClient
) {
  const run = async (client: Prisma.TransactionClient) => {
    const material = await client.material.findUnique({ where: { id: input.materialId } });
    if (!material) {
      throw new AppError('Material not found', 404, 'MATERIAL_NOT_FOUND');
    }

    const current = Number(material.currentStock);
    const nextBalance = current + input.quantityDelta;
    if (nextBalance < 0) {
      throw new AppError(
        `Insufficient stock for ${material.code}: available ${current} ${material.unit}, requested deduction ${Math.abs(input.quantityDelta)} ${material.unit}`,
        409,
        'NEGATIVE_STOCK_FORBIDDEN'
      );
    }

    const updated = await client.material.update({
      where: { id: material.id },
      data: { currentStock: nextBalance },
    });

    const ledger = await client.materialLedger.create({
      data: {
        materialId: material.id,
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
        action: `MATERIAL_${input.type}`,
        entityType: 'Material',
        entityId: material.id,
        beforeData: { currentStock: current },
        afterData: { currentStock: nextBalance, delta: input.quantityDelta, notes: input.notes },
      },
      client
    );

    return { material: updated, ledger };
  };

  if (tx) {
    return run(tx);
  }
  return prisma.$transaction(run);
}
