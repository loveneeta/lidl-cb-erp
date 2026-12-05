import { OrderStatus, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';

export async function createProductionOrder(
  input: {
    orderNumber: string;
    productId: string;
    totalQuantity: number;
    targetDeliveryDate: string;
    priority?: number;
    notes?: string;
    initialBatchNumber?: string;
  },
  actorId: string
) {
  const orderNumber = input.orderNumber.toUpperCase().trim();
  const existing = await prisma.productionOrder.findUnique({ where: { orderNumber } });
  if (existing) {
    throw new AppError(`Order number ${orderNumber} already exists`, 409, 'DUPLICATE_ORDER');
  }

  const product = await prisma.product.findUnique({
    where: { id: input.productId },
    include: {
      routeSteps: {
        orderBy: { stepOrder: 'asc' },
        include: { department: true },
      },
    },
  });
  if (!product) {
    throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
  }
  if (product.routeSteps.length === 0) {
    throw new AppError('Product has no configured production route', 400, 'MISSING_ROUTE');
  }

  return prisma.$transaction(async (tx) => {
    const order = await tx.productionOrder.create({
      data: {
        orderNumber,
        productId: product.id,
        totalQuantity: input.totalQuantity,
        targetDeliveryDate: new Date(input.targetDeliveryDate),
        priority: input.priority ?? 3,
        notes: input.notes || null,
        status: OrderStatus.PLANNED,
      },
    });

    await recordAuditLog(
      {
        userId: actorId,
        action: 'PRODUCTION_ORDER_CREATED',
        entityType: 'ProductionOrder',
        entityId: order.id,
        afterData: order,
      },
      tx
    );

    if (input.initialBatchNumber) {
      await createBatchTx(
        tx,
        {
          batchNumber: input.initialBatchNumber,
          productionOrderId: order.id,
          plannedQuantity: input.totalQuantity,
        },
        actorId
      );
    }

    return tx.productionOrder.findUnique({
      where: { id: order.id },
      include: {
        product: { select: { id: true, code: true, name: true } },
        batches: {
          include: {
            stageStates: {
              include: { department: { select: { id: true, code: true, name: true, sequenceOrder: true } } },
            },
          },
        },
      },
    });
  });
}

async function createBatchTx(
  tx: Prisma.TransactionClient,
  input: {
    batchNumber: string;
    productionOrderId: string;
    plannedQuantity: number;
    initialStageCode?: string;
  },
  actorId: string
) {
  const batchNumber = input.batchNumber.toUpperCase().trim();
  const dup = await tx.batch.findUnique({ where: { batchNumber } });
  if (dup) {
    throw new AppError(`Batch number ${batchNumber} already exists`, 409, 'DUPLICATE_BATCH');
  }

  const order = await tx.productionOrder.findUnique({
    where: { id: input.productionOrderId },
    include: {
      batches: true,
      product: {
        include: {
          routeSteps: {
            orderBy: { stepOrder: 'asc' },
            include: { department: true },
          },
        },
      },
    },
  });

  if (!order) {
    throw new AppError('Production order not found', 404, 'ORDER_NOT_FOUND');
  }

  const allocated = order.batches.reduce((sum, b) => sum + b.plannedQuantity, 0);
  if (allocated + input.plannedQuantity > order.totalQuantity) {
    throw new AppError(
      `Batch quantity (${input.plannedQuantity}) exceeds unallocated order quantity (${order.totalQuantity - allocated})`,
      400,
      'BATCH_EXCEEDS_ORDER'
    );
  }

  const routeSteps = order.product.routeSteps;
  const startStep = input.initialStageCode
    ? routeSteps.find((s) => s.department.code === input.initialStageCode)
    : routeSteps[0];

  if (!startStep) {
    throw new AppError('Invalid initial stage for product route', 400, 'INVALID_STAGE');
  }

  const batch = await tx.batch.create({
    data: {
      batchNumber,
      productionOrderId: order.id,
      productId: order.productId,
      plannedQuantity: input.plannedQuantity,
      currentStageCode: startStep.department.code,
      status: OrderStatus.PLANNED,
      stageStates: {
        create: routeSteps.map((step) => {
          const isStart = step.departmentId === startStep.departmentId;
          return {
            departmentId: step.departmentId,
            openingWip: isStart ? input.plannedQuantity : 0,
            availableWip: isStart ? input.plannedQuantity : 0,
          };
        }),
      },
    },
    include: {
      stageStates: {
        include: { department: { select: { id: true, code: true, name: true, sequenceOrder: true } } },
      },
    },
  });

  await recordAuditLog(
    {
      userId: actorId,
      action: 'BATCH_CREATED',
      entityType: 'Batch',
      entityId: batch.id,
      afterData: {
        batchNumber: batch.batchNumber,
        plannedQuantity: batch.plannedQuantity,
        initialStageCode: startStep.department.code,
      },
    },
    tx
  );

  return batch;
}

export async function createBatch(
  input: {
    batchNumber: string;
    productionOrderId: string;
    plannedQuantity: number;
    initialStageCode?: string;
  },
  actorId: string
) {
  return prisma.$transaction((tx) => createBatchTx(tx, input, actorId));
}

export async function logDepartmentProduction(
  input: {
    batchId: string;
    departmentId: string;
    machineId?: string | null;
    completedQty: number;
    rejectedQty: number;
    reworkQty: number;
    processingMinutes: number;
    notes?: string;
  },
  actorId: string
) {
  const totalProcessed = input.completedQty + input.rejectedQty + input.reworkQty;
  if (totalProcessed <= 0) {
    throw new AppError(
      'At least one of completedQty, rejectedQty, or reworkQty must be greater than 0',
      400,
      'INVALID_QUANTITIES'
    );
  }

  return prisma.$transaction(async (tx) => {
    const batch = await tx.batch.findUnique({
      where: { id: input.batchId },
      include: { productionOrder: true },
    });
    if (!batch) {
      throw new AppError('Batch not found', 404, 'BATCH_NOT_FOUND');
    }
    if (batch.status === OrderStatus.CANCELLED || batch.status === OrderStatus.COMPLETED) {
      throw new AppError(`Cannot log production on batch in status ${batch.status}`, 400, 'INVALID_BATCH_STATUS');
    }

    const department = await tx.department.findUnique({
      where: { id: input.departmentId },
      include: { processConfig: true },
    });
    if (!department) {
      throw new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND');
    }

    if (department.processConfig?.requiresMachineAssignment) {
      if (!input.machineId) {
        throw new AppError(
          `Department ${department.code} requires machine assignment`,
          400,
          'MACHINE_REQUIRED'
        );
      }
      const machine = await tx.machine.findUnique({ where: { id: input.machineId } });
      if (!machine || machine.departmentId !== department.id) {
        throw new AppError('Selected machine does not belong to this department', 400, 'INVALID_MACHINE');
      }
    }

    const stageState = await tx.batchStageState.findUnique({
      where: {
        batchId_departmentId: {
          batchId: batch.id,
          departmentId: department.id,
        },
      },
    });
    if (!stageState) {
      throw new AppError(
        `Stage ${department.code} is not part of this batch's route`,
        400,
        'STAGE_NOT_IN_ROUTE'
      );
    }

    if (totalProcessed > stageState.availableWip) {
      throw new AppError(
        `Processed quantity (${totalProcessed}) exceeds available WIP (${stageState.availableWip}) at ${department.code}`,
        409,
        'INSUFFICIENT_WIP'
      );
    }

    const updatedState = await tx.batchStageState.update({
      where: { id: stageState.id },
      data: {
        completedQty: { increment: input.completedQty },
        rejectedQty: { increment: input.rejectedQty },
        reworkQty: { increment: input.reworkQty },
        availableWip: { decrement: totalProcessed },
        eligibleForTransferQty: { increment: input.completedQty },
      },
    });

    const logEntry = await tx.productionLog.create({
      data: {
        batchId: batch.id,
        departmentId: department.id,
        machineId: input.machineId || null,
        completedQty: input.completedQty,
        rejectedQty: input.rejectedQty,
        reworkQty: input.reworkQty,
        processingMinutes: input.processingMinutes,
        notes: input.notes || null,
        loggedById: actorId,
      },
    });

    if (batch.status === OrderStatus.PLANNED) {
      await tx.batch.update({
        where: { id: batch.id },
        data: { status: OrderStatus.IN_PROGRESS, startedAt: new Date() },
      });
    }
    if (batch.productionOrder.status === OrderStatus.PLANNED) {
      await tx.productionOrder.update({
        where: { id: batch.productionOrderId },
        data: { status: OrderStatus.IN_PROGRESS },
      });
    }

    await recordAuditLog(
      {
        userId: actorId,
        action: 'PRODUCTION_LOGGED',
        entityType: 'BatchStageState',
        entityId: updatedState.id,
        beforeData: {
          availableWip: stageState.availableWip,
          completedQty: stageState.completedQty,
          eligibleForTransferQty: stageState.eligibleForTransferQty,
        },
        afterData: {
          departmentCode: department.code,
          completedQty: input.completedQty,
          rejectedQty: input.rejectedQty,
          reworkQty: input.reworkQty,
          availableWipAfter: updatedState.availableWip,
          eligibleForTransferQtyAfter: updatedState.eligibleForTransferQty,
        },
      },
      tx
    );

    return { stageState: updatedState, log: logEntry };
  });
}
