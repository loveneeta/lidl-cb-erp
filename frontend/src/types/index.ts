export type RoleName =
  | 'ADMIN'
  | 'PLANNER'
  | 'SUPERVISOR'
  | 'STORE_MANAGER'
  | 'QC_INSPECTOR'
  | 'VIEWER';

export interface DepartmentSummary {
  id: string;
  code: string;
  name: string;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: RoleName;
  permissions: string[];
  department: DepartmentSummary | null;
}

export interface DepartmentProcessConfig {
  id: string;
  departmentId: string;
  dailyCapacityPieces: number;
  shiftHoursPerDay: string | number;
  shiftsPerDay: number;
  machineCount: number;
  employeeCount: number;
  requiresMachineAssignment: boolean;
  requiresQcPass: boolean;
  allowPartialTransfer: boolean;
  processRules: Record<string, unknown>;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  sequenceOrder: number;
  isStoreStage: boolean;
  isActive: boolean;
  description: string | null;
  processConfig: DepartmentProcessConfig | null;
  _count: {
    machines: number;
    users: number;
  };
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeData: unknown;
  afterData: unknown;
  ipAddress: string | null;
  createdAt: string;
  user: {
    id: string;
    email: string;
    fullName: string;
  } | null;
}

export type MaterialUnit = 'CFT' | 'KG' | 'SHEET' | 'PIECE' | 'LITER';

export interface Material {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: MaterialUnit;
  currentStock: string | number;
  reorderLevel: string | number;
  unitCost: string | number;
  isActive: boolean;
}

export interface MaterialLedgerItem {
  id: string;
  type: string;
  quantity: string | number;
  balanceAfter: string | number;
  referenceId: string | null;
  notes: string | null;
  createdAt: string;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  isActive: boolean;
  _count?: { purchaseOrders: number };
}

export interface PurchaseOrderItem {
  id: string;
  materialId: string;
  orderedQty: string | number;
  receivedQty: string | number;
  unitPrice: string | number;
  material: { id: string; code: string; name: string; unit: MaterialUnit };
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: 'DRAFT' | 'ORDERED' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED';
  orderDate: string;
  expectedDate: string | null;
  notes: string | null;
  supplier: { id: string; code: string; name: string };
  items: PurchaseOrderItem[];
}

export interface ProductBomItem {
  id: string;
  materialId: string;
  quantityPerPiece: string | number;
  expectedWastagePct: string | number;
  material: { id: string; code: string; name: string; unit: MaterialUnit; unitCost: string | number };
}

export interface ProductRouteStep {
  id: string;
  departmentId: string;
  stepOrder: number;
  isOptional: boolean;
  cycleTimeMinutesPerPiece: string | number;
  expectedWastagePct: string | number;
  reworkTargetDepartmentId: string | null;
  department: { id: string; code: string; name: string; sequenceOrder: number };
  reworkTargetDepartment: { id: string; code: string; name: string } | null;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  imageUrl: string | null;
  materialSpecs: string | null;
  qualitySpecs: string | null;
  isActive: boolean;
  bomItems: ProductBomItem[];
  routeSteps: ProductRouteStep[];
}

export interface Machine {
  id: string;
  departmentId: string;
  code: string;
  name: string;
  dailyCapacityPieces: number;
  status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
}

export interface BatchStageState {
  id: string;
  batchId: string;
  departmentId: string;
  openingWip: number;
  receivedQty: number;
  completedQty: number;
  rejectedQty: number;
  reworkQty: number;
  transferredOutQty: number;
  availableWip: number;
  eligibleForTransferQty: number;
  department: { id: string; code: string; name: string; sequenceOrder: number };
}

export interface Batch {
  id: string;
  batchNumber: string;
  productionOrderId: string;
  productId: string;
  plannedQuantity: number;
  currentStageCode: string;
  status: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  stageStates: BatchStageState[];
  product?: { id: string; code: string; name: string };
  productionOrder?: { id: string; orderNumber: string; targetDeliveryDate: string };
}

export interface ProductionOrder {
  id: string;
  orderNumber: string;
  productId: string;
  totalQuantity: number;
  targetDeliveryDate: string;
  priority: number;
  status: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  notes: string | null;
  product: { id: string; code: string; name: string };
  batches: Batch[];
}
