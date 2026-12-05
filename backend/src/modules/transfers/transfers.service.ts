import crypto from 'crypto';
import { CentralStoreLedgerType, TransferStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';
import { recordCentralStoreMovement } from '../store/store.service';

export async function createTransferRequest(
  input: {
    batchId: string;
    fromDepartmentId: string;
    toDepartmentId: string;
    requestedQty: number;
    idempotencyKey?: string;
  },
  actorId: string
) {
  if (input.fromDepartmentId === input.toDepartmentId) {
    throw new AppError('Source and destination departments must differ', 400, 'SAME_DEPARTMENT');
  }

  const key = input.idempotencyKey?.trim() || crypto.randomUUID();
  const existingKey = await prisma.transferRequest.findUnique({ where: { idempotencyKey: key } });
  if (existingKey) {
    throw new AppError('Duplicate transfer request detected', 409, 'DUPLICATE_TRANSFER_REQUEST');
  }

  return prisma.$transaction(async (tx) => {
    const fromState = await tx.batchStageState.findUnique({
      where: {
        batchId_departmentId: {
          batchId: input.batchId,
          departmentId: input.fromDepartmentId,
        },
      },
      include: { department: true },
    });

    if (!fromState) {
      throw new AppError('Source stage not found for this batch', 404, 'STAGE_NOT_FOUND');
    }

    const toState = await tx.batchStageState.findUnique({
      where: {
        batchId_departmentId: {
          batchId: input.batchId,
          departmentId: input.toDepartmentId,
        },
      },
      include: { department: true },
    });

    if (!toState) {
      throw new AppError('Destination stage not in batch route', 400, 'INVALID_DESTINATION_STAGE');
    }

    if (input.requestedQty > fromState.eligibleForTransferQty) {
      throw new AppError(
        `Requested transfer (${input.requestedQty}) exceeds eligible quantity (${fromState.eligibleForTransferQty}) at ${fromState.department.code}`,
        409,
        'INSUFFICIENT_ELIGIBLE_QTY'
      );
    }

    // Reserve eligible quantity immediately to prevent concurrent double-allocation
    await tx.batchStageState.update({
      where: { id: fromState.id },
      data: {
        eligibleForTransferQty: { decrement: input.requestedQty },
        transferredOutQty: { increment: input.requestedQty },
      },
    });

    const transferNumber = `TRF-${Date.now().toString().slice(-8)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const transfer = await tx.transferRequest.create({
      data: {
        transferNumber,
        batchId: input.batchId,
        fromDepartmentId: input.fromDepartmentId,
        toDepartmentId: input.toDepartmentId,
        requestedQty: input.requestedQty,
        status: TransferStatus.PENDING_ADMIN,
        idempotencyKey: key,
        requestedById: actorId,
      },
      include: {
        batch: { select: { id: true, batchNumber: true } },
        fromDepartment: { select: { id: true, code: true, name: true } },
        toDepartment: { select: { id: true, code: true, name: true } },
      },
    });

    await recordAuditLog(
      {
        userId: actorId,
        action: 'TRANSFER_REQUESTED',
        entityType: 'TransferRequest',
        entityId: transfer.id,
        afterData: {
          transferNumber: transfer.transferNumber,
          from: fromState.department.code,
          to: toState.department.code,
          requestedQty: input.requestedQty,
        },
      },
      tx
    );

    return transfer;
  });
}

export async function approveTransferRequest(
  transferId: string,
  approvedQty: number | undefined,
  adminUserId: string
) {
  return prisma.$transaction(async (tx) => {
    const trf = await tx.transferRequest.findUnique({ where: { id: transferId } });
    if (!trf) {
      throw new AppError('Transfer request not found', 404, 'TRANSFER_NOT_FOUND');
    }
    if (trf.status !== TransferStatus.PENDING_ADMIN) {
      throw new AppError(`Transfer is already in status ${trf.status}`, 400, 'INVALID_TRANSFER_STATUS');
    }

    const finalApproved = approvedQty ?? trf.requestedQty;
    if (finalApproved <= 0 || finalApproved > trf.requestedQty) {
      throw new AppError(
        `Approved quantity (${finalApproved}) must be between 1 and ${trf.requestedQty}`,
        400,
        'INVALID_APPROVED_QTY'
      );
    }

    const unapprovedDelta = trf.requestedQty - finalApproved;
    if (unapprovedDelta > 0) {
      await tx.batchStageState.update({
        where: {
          batchId_departmentId: {
            batchId: trf.batchId,
            departmentId: trf.fromDepartmentId,
          },
        },
        data: {
          eligibleForTransferQty: { increment: unapprovedDelta },
          transferredOutQty: { decrement: unapprovedDelta },
        },
      });
    }

    const updated = await tx.transferRequest.update({
      where: { id: trf.id },
      data: {
        status: TransferStatus.APPROVED_IN_TRANSIT,
        approvedQty: finalApproved,
        reviewedById: adminUserId,
        reviewedAt: new Date(),
      },
      include: {
        batch: { select: { id: true, batchNumber: true } },
        fromDepartment: { select: { id: true, code: true, name: true } },
        toDepartment: { select: { id: true, code: true, name: true } },
      },
    });

    await recordAuditLog(
      {
        userId: adminUserId,
        action: 'TRANSFER_APPROVED',
        entityType: 'TransferRequest',
        entityId: updated.id,
        beforeData: { status: trf.status, requestedQty: trf.requestedQty },
        afterData: { status: updated.status, approvedQty: finalApproved },
      },
      tx
    );

    return updated;
  });
}

export async function rejectTransferRequest(
  transferId: string,
  rejectionReason: string,
  adminUserId: string
) {
  return prisma.$transaction(async (tx) => {
    const trf = await tx.transferRequest.findUnique({ where: { id: transferId } });
    if (!trf) {
      throw new AppError('Transfer request not found', 404, 'TRANSFER_NOT_FOUND');
    }
    if (trf.status !== TransferStatus.PENDING_ADMIN) {
      throw new AppError(`Transfer is already in status ${trf.status}`, 400, 'INVALID_TRANSFER_STATUS');
    }

    // Restore reserved eligible quantity on source stage
    await tx.batchStageState.update({
      where: {
        batchId_departmentId: {
          batchId: trf.batchId,
          departmentId: trf.fromDepartmentId,
        },
      },
      data: {
        eligibleForTransferQty: { increment: trf.requestedQty },
        transferredOutQty: { decrement: trf.requestedQty },
      },
    });

    const updated = await tx.transferRequest.update({
      where: { id: trf.id },
      data: {
        status: TransferStatus.REJECTED,
        rejectionReason,
        reviewedById: adminUserId,
        reviewedAt: new Date(),
      },
      include: {
        batch: { select: { id: true, batchNumber: true } },
        fromDepartment: { select: { id: true, code: true, name: true } },
        toDepartment: { select: { id: true, code: true, name: true } },
      },
    });

    await recordAuditLog(
      {
        userId: adminUserId,
        action: 'TRANSFER_REJECTED',
        entityType: 'TransferRequest',
        entityId: updated.id,
        beforeData: { status: trf.status },
        afterData: { status: updated.status, rejectionReason },
      },
      tx
    );

    return updated;
  });
}

export async function confirmTransferReceipt(
  transferId: string,
  receivedQty: number,
  receiverUserId: string
) {
  return prisma.$transaction(async (tx) => {
    const trf = await tx.transferRequest.findUnique({
      where: { id: transferId },
      include: { toDepartment: true, batch: true },
    });
    if (!trf) {
      throw new AppError('Transfer request not found', 404, 'TRANSFER_NOT_FOUND');
    }
    if (trf.status !== TransferStatus.APPROVED_IN_TRANSIT) {
      throw new AppError(
        `Transfer must be APPROVED_IN_TRANSIT to confirm receipt (current: ${trf.status})`,
        400,
        'INVALID_TRANSFER_STATUS'
      );
    }

    const approved = trf.approvedQty ?? trf.requestedQty;
    if (receivedQty <= 0 || receivedQty > approved) {
      throw new AppError(
        `Received quantity (${receivedQty}) must be between 1 and approved quantity (${approved})`,
        400,
        'INVALID_RECEIVED_QTY'
      );
    }

    const discrepancyQty = approved - receivedQty;
    const nextStatus =
      discrepancyQty === 0 ? TransferStatus.RECEIVED : TransferStatus.DISCREPANCY_FLAGGED;

    await tx.batchStageState.update({
      where: {
        batchId_departmentId: {
          batchId: trf.batchId,
          departmentId: trf.toDepartmentId,
        },
      },
      data: {
        receivedQty: { increment: receivedQty },
        availableWip: { increment: receivedQty },
      },
    });

    await tx.batch.update({
      where: { id: trf.batchId },
      data: { currentStageCode: trf.toDepartment.code },
    });

    if (trf.toDepartment.code === 'TOTAL_IN_STORE') {
      await recordCentralStoreMovement(
        {
          productId: trf.batch.productId,
          type: CentralStoreLedgerType.RECEIPT,
          quantityDelta: receivedQty,
          referenceId: trf.transferNumber,
          notes: `Confirmed receipt from batch ${trf.batch.batchNumber}`,
        },
        receiverUserId,
        tx
      );
    }

    const updated = await tx.transferRequest.update({
      where: { id: trf.id },
      data: {
        status: nextStatus,
        receivedQty,
        discrepancyQty,
        receivedById: receiverUserId,
        receivedAt: new Date(),
      },
      include: {
        batch: { select: { id: true, batchNumber: true } },
        fromDepartment: { select: { id: true, code: true, name: true } },
        toDepartment: { select: { id: true, code: true, name: true } },
      },
    });

    await recordAuditLog(
      {
        userId: receiverUserId,
        action: discrepancyQty === 0 ? 'TRANSFER_RECEIVED' : 'TRANSFER_DISCREPANCY_FLAGGED',
        entityType: 'TransferRequest',
        entityId: updated.id,
        beforeData: { status: trf.status, approvedQty: approved },
        afterData: { status: nextStatus, receivedQty, discrepancyQty },
      },
      tx
    );

    return updated;
  });
}
