-- CreateEnum
CREATE TYPE "CentralStoreLedgerType" AS ENUM ('RECEIPT', 'DISPATCH', 'RETURN', 'ADJUSTMENT');

-- CreateTable
CREATE TABLE "CentralStoreStock" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantityOnHand" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CentralStoreStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CentralStoreLedger" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "type" "CentralStoreLedgerType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "referenceId" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CentralStoreLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DispatchOrder" (
    "id" TEXT NOT NULL,
    "dispatchNumber" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "notes" TEXT,
    "dispatchedById" TEXT,
    "dispatchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DispatchOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QcInspection" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "inspectedQty" INTEGER NOT NULL,
    "passedQty" INTEGER NOT NULL,
    "rejectedQty" INTEGER NOT NULL,
    "reworkQty" INTEGER NOT NULL,
    "reworkTargetDepartmentId" TEXT,
    "defectNotes" TEXT,
    "inspectorId" TEXT NOT NULL,
    "inspectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QcInspection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CentralStoreStock_productId_key" ON "CentralStoreStock"("productId");

-- CreateIndex
CREATE INDEX "CentralStoreLedger_productId_createdAt_idx" ON "CentralStoreLedger"("productId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DispatchOrder_dispatchNumber_key" ON "DispatchOrder"("dispatchNumber");

-- CreateIndex
CREATE INDEX "DispatchOrder_productId_dispatchedAt_idx" ON "DispatchOrder"("productId", "dispatchedAt");

-- CreateIndex
CREATE INDEX "QcInspection_batchId_departmentId_idx" ON "QcInspection"("batchId", "departmentId");

-- AddForeignKey
ALTER TABLE "CentralStoreStock" ADD CONSTRAINT "CentralStoreStock_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CentralStoreLedger" ADD CONSTRAINT "CentralStoreLedger_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchOrder" ADD CONSTRAINT "DispatchOrder_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
