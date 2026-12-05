import { PrismaClient, RoleName } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const ROLES: Array<{ name: RoleName; description: string; permissions: string[] }> = [
  {
    name: RoleName.ADMIN,
    description: 'System administrator with full access, transfer approval, and user management',
    permissions: ['*'],
  },
  {
    name: RoleName.PLANNER,
    description: 'Production planner with access to orders, predictive engine, capacities, and schedules',
    permissions: [
      'departments:read',
      'departments:configure',
      'materials:read',
      'products:read',
      'products:write',
      'orders:read',
      'orders:write',
      'predictive:run',
      'predictive:read',
      'audit:read',
    ],
  },
  {
    name: RoleName.SUPERVISOR,
    description: 'Department supervisor for logging stage production and requesting transfers',
    permissions: [
      'departments:read',
      'materials:read',
      'products:read',
      'production:log',
      'transfers:request',
      'transfers:receive',
      'predictive:read',
    ],
  },
  {
    name: RoleName.STORE_MANAGER,
    description: 'Wood procurement and central finished-goods store manager',
    permissions: [
      'departments:read',
      'materials:read',
      'materials:manage',
      'procurement:manage',
      'products:read',
      'store:manage',
      'dispatch:manage',
      'transfers:receive',
    ],
  },
  {
    name: RoleName.QC_INSPECTOR,
    description: 'Quality control inspector for checking, rejections, and rework routing',
    permissions: [
      'departments:read',
      'products:read',
      'qc:inspect',
      'production:log',
      'transfers:request',
    ],
  },
  {
    name: RoleName.VIEWER,
    description: 'Read-only access to dashboards and production reports',
    permissions: ['departments:read', 'materials:read', 'products:read', 'predictive:read', 'orders:read'],
  },
];

const PIPELINE_STAGES = [
  {
    code: 'WOOD',
    name: 'Wood Procurement & Seasoning',
    sequenceOrder: 1,
    isStoreStage: false,
    description: 'Raw timber procurement, grading, seasoning, and cutting issue to production',
    config: {
      dailyCapacityPieces: 150,
      shiftHoursPerDay: 8,
      shiftsPerDay: 1,
      machineCount: 2,
      employeeCount: 6,
      requiresMachineAssignment: false,
      requiresQcPass: true,
      allowPartialTransfer: true,
      processRules: {
        inputUnit: 'CFT',
        outputUnit: 'PIECES',
        checks: ['Moisture Content <= 12%', 'Knot & Crack Inspection'],
      },
    },
  },
  {
    code: 'RAW',
    name: 'Raw Mill & Sizing',
    sequenceOrder: 2,
    isStoreStage: false,
    description: 'Rough sizing, planing, thicknessing, and blank preparation',
    config: {
      dailyCapacityPieces: 120,
      shiftHoursPerDay: 8,
      shiftsPerDay: 1,
      machineCount: 4,
      employeeCount: 8,
      requiresMachineAssignment: true,
      requiresQcPass: false,
      allowPartialTransfer: true,
      processRules: {
        checks: ['Dimension Tolerance +/- 1mm'],
      },
    },
  },
  {
    code: 'CNC',
    name: 'CNC Machining',
    sequenceOrder: 3,
    isStoreStage: false,
    description: 'Precision CNC routing, profiling, drilling, and joinery',
    config: {
      dailyCapacityPieces: 100,
      shiftHoursPerDay: 8,
      shiftsPerDay: 1,
      machineCount: 4,
      employeeCount: 4,
      requiresMachineAssignment: true,
      requiresQcPass: true,
      allowPartialTransfer: true,
      processRules: {
        checks: ['Profile Accuracy', 'Joinery Fit'],
      },
    },
  },
  {
    code: 'SANDING',
    name: 'Sanding & Surface Prep',
    sequenceOrder: 4,
    isStoreStage: false,
    description: 'Multi-grit orbital and belt sanding for smooth surface finish',
    config: {
      dailyCapacityPieces: 70,
      shiftHoursPerDay: 8,
      shiftsPerDay: 1,
      machineCount: 3,
      employeeCount: 7,
      requiresMachineAssignment: false,
      requiresQcPass: false,
      allowPartialTransfer: true,
      processRules: {
        gritSequence: ['120', '180', '240'],
        checks: ['No Cross-Grain Scratches'],
      },
    },
  },
  {
    code: 'CHECKING',
    name: 'Quality Checking',
    sequenceOrder: 5,
    isStoreStage: false,
    description: 'Pre-finishing structural, dimensional, and surface quality inspection',
    config: {
      dailyCapacityPieces: 90,
      shiftHoursPerDay: 8,
      shiftsPerDay: 1,
      machineCount: 0,
      employeeCount: 5,
      requiresMachineAssignment: false,
      requiresQcPass: true,
      allowPartialTransfer: true,
      processRules: {
        allowsReworkRouting: true,
        checks: ['Surface Smoothness', 'Dimensional Verification', 'Structural Integrity'],
      },
    },
  },
  {
    code: 'OILING',
    name: 'Oiling & Finishing',
    sequenceOrder: 6,
    isStoreStage: false,
    description: 'Protective oil/wax application, curing, and buffing',
    config: {
      dailyCapacityPieces: 60,
      shiftHoursPerDay: 8,
      shiftsPerDay: 1,
      machineCount: 2,
      employeeCount: 6,
      requiresMachineAssignment: false,
      requiresQcPass: true,
      allowPartialTransfer: true,
      processRules: {
        curingHours: 12,
        checks: ['Uniform Coat', 'No Dust Nibs'],
      },
    },
  },
  {
    code: 'SHRINK_WRAP',
    name: 'Shrink Wrap',
    sequenceOrder: 7,
    isStoreStage: false,
    description: 'Protective individual poly/shrink wrapping and barcode labeling',
    config: {
      dailyCapacityPieces: 120,
      shiftHoursPerDay: 8,
      shiftsPerDay: 1,
      machineCount: 2,
      employeeCount: 4,
      requiresMachineAssignment: true,
      requiresQcPass: false,
      allowPartialTransfer: true,
      processRules: {
        checks: ['Seal Integrity', 'SKU Label Attached'],
      },
    },
  },
  {
    code: 'BOXES_PACKING',
    name: 'Boxes Packing',
    sequenceOrder: 8,
    isStoreStage: false,
    description: 'Master carton packing with corner protectors and hardware kits',
    config: {
      dailyCapacityPieces: 110,
      shiftHoursPerDay: 8,
      shiftsPerDay: 1,
      machineCount: 1,
      employeeCount: 6,
      requiresMachineAssignment: false,
      requiresQcPass: true,
      allowPartialTransfer: true,
      processRules: {
        checks: ['Hardware Kit Included', 'Carton Drop-Test Standard'],
      },
    },
  },
  {
    code: 'READY_TO_DISPATCH',
    name: 'Ready to Dispatch to Store',
    sequenceOrder: 9,
    isStoreStage: true,
    description: 'Finished packed goods staged for transfer to central store',
    config: {
      dailyCapacityPieces: 200,
      shiftHoursPerDay: 8,
      shiftsPerDay: 1,
      machineCount: 0,
      employeeCount: 3,
      requiresMachineAssignment: false,
      requiresQcPass: false,
      allowPartialTransfer: true,
      processRules: {},
    },
  },
  {
    code: 'DISPATCHED_TO_STORE',
    name: 'Dispatched to Store',
    sequenceOrder: 10,
    isStoreStage: true,
    description: 'Goods in transit or handed over to central finished-goods store',
    config: {
      dailyCapacityPieces: 250,
      shiftHoursPerDay: 8,
      shiftsPerDay: 1,
      machineCount: 0,
      employeeCount: 2,
      requiresMachineAssignment: false,
      requiresQcPass: false,
      allowPartialTransfer: true,
      processRules: {},
    },
  },
  {
    code: 'TOTAL_IN_STORE',
    name: 'Total in Store',
    sequenceOrder: 11,
    isStoreStage: true,
    description: 'Confirmed central finished-goods store inventory available for customer dispatch',
    config: {
      dailyCapacityPieces: 500,
      shiftHoursPerDay: 8,
      shiftsPerDay: 1,
      machineCount: 0,
      employeeCount: 3,
      requiresMachineAssignment: false,
      requiresQcPass: false,
      allowPartialTransfer: false,
      processRules: {},
    },
  },
];

async function main() {
  console.log('Seeding LIDL CB database...');

  const roleMap = new Map<RoleName, string>();
  for (const r of ROLES) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description, permissions: r.permissions },
      create: {
        name: r.name,
        description: r.description,
        permissions: r.permissions,
      },
    });
    roleMap.set(r.name, role.id);
  }

  const deptMap = new Map<string, string>();
  for (const stage of PIPELINE_STAGES) {
    const dept = await prisma.department.upsert({
      where: { code: stage.code },
      update: {
        name: stage.name,
        sequenceOrder: stage.sequenceOrder,
        isStoreStage: stage.isStoreStage,
        description: stage.description,
      },
      create: {
        code: stage.code,
        name: stage.name,
        sequenceOrder: stage.sequenceOrder,
        isStoreStage: stage.isStoreStage,
        description: stage.description,
      },
    });
    deptMap.set(stage.code, dept.id);

    await prisma.departmentProcessConfig.upsert({
      where: { departmentId: dept.id },
      update: {},
      create: {
        departmentId: dept.id,
        ...stage.config,
      },
    });
  }

  const adminPasswordHash = await bcrypt.hash('Admin@12345', 12);
  await prisma.user.upsert({
    where: { email: 'admin@lidlcb.com' },
    update: {},
    create: {
      email: 'admin@lidlcb.com',
      passwordHash: adminPasswordHash,
      fullName: 'LIDL CB System Admin',
      roleId: roleMap.get(RoleName.ADMIN)!,
    },
  });

  const plannerPasswordHash = await bcrypt.hash('Planner@12345', 12);
  await prisma.user.upsert({
    where: { email: 'planner@lidlcb.com' },
    update: {},
    create: {
      email: 'planner@lidlcb.com',
      passwordHash: plannerPasswordHash,
      fullName: 'Production Planner',
      roleId: roleMap.get(RoleName.PLANNER)!,
    },
  });

  const supervisorPasswordHash = await bcrypt.hash('Supervisor@12345', 12);
  await prisma.user.upsert({
    where: { email: 'cnc@lidlcb.com' },
    update: {},
    create: {
      email: 'cnc@lidlcb.com',
      passwordHash: supervisorPasswordHash,
      fullName: 'CNC Department Supervisor',
      roleId: roleMap.get(RoleName.SUPERVISOR)!,
      departmentId: deptMap.get('CNC')!,
    },
  });

  console.log('Seed complete: 6 roles, 11 pipeline departments, 3 default users.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
