import { BookingType, DriverApproval, PrismaClient, UserRole, VehicleCategory } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();
const permissions = [
  'dashboard.read',
  'bookings.read',
  'bookings.create',
  'bookings.cancel',
  'dispatch.assign',
  'drivers.read',
  'drivers.approve',
  'drivers.write',
  'fleet.read',
  'fleet.write',
  'fleet.assign',
  'pricing.read',
  'pricing.write',
  'finance.read',
  'finance.reconcile',
  'payments.refund',
  'rbac.read',
  'rbac.write',
  'reports.read',
  'reports.create',
  'support.read',
  'support.write',
];

const standardTrips: Array<{
  slug: string;
  name: string;
  pickup: string;
  drop: string;
  bookingType: BookingType;
  sedanFare: number;
  keywords: string[];
}> = [
  { slug: 'aliyar', name: 'Aliyar', pickup: 'Pollachi / Coimbatore', drop: 'Aliyar Dam', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 1499, keywords: ['aliyar', 'aliyar dam'] },
  { slug: 'monkey-falls', name: 'Monkey Falls', pickup: 'Pollachi / Coimbatore', drop: 'Monkey Falls', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 1599, keywords: ['monkey falls', 'monkeyfalls'] },
  { slug: 'masaniamman-temple', name: 'Masaniamman Temple', pickup: 'Pollachi / Coimbatore', drop: 'Masaniamman Temple, Anaimalai', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 1499, keywords: ['masaniamman', 'masaniamman temple', 'anaimalai'] },
  { slug: 'topslip', name: 'Topslip', pickup: 'Pollachi / Coimbatore', drop: 'Topslip', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 1699, keywords: ['topslip', 'top slip'] },
  { slug: 'valparai', name: 'Valparai', pickup: 'Pollachi / Coimbatore', drop: 'Valparai', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 3499, keywords: ['valparai'] },
  { slug: 'udumalapetai', name: 'Udumalapetai', pickup: 'Pollachi / Coimbatore', drop: 'Udumalapetai', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 1599, keywords: ['udumalapetai', 'udumalpet', 'udumalaipettai'] },
  { slug: 'thirumoorthy-dam', name: 'Thirumoorthy Dam', pickup: 'Pollachi / Coimbatore', drop: 'Thirumoorthy Dam', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 2499, keywords: ['thirumoorthy', 'thirumoorthy dam', 'thirumoorthi'] },
  { slug: 'munnar', name: 'Munnar', pickup: 'Pollachi / Coimbatore', drop: 'Munnar', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 4299, keywords: ['munnar'] },
  { slug: 'palani', name: 'Palani', pickup: 'Pollachi / Coimbatore', drop: 'Palani', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 2899, keywords: ['palani'] },
  { slug: 'kodaikanal', name: 'Kodaikanal', pickup: 'Pollachi / Coimbatore', drop: 'Kodaikanal', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 4799, keywords: ['kodaikanal'] },
  { slug: 'tiruppur', name: 'Tiruppur', pickup: 'Pollachi / Coimbatore', drop: 'Tiruppur', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 2599, keywords: ['tiruppur', 'tirupur'] },
  { slug: 'erode', name: 'Erode', pickup: 'Pollachi / Coimbatore', drop: 'Erode', bookingType: BookingType.OUTSTATION_ONE_WAY, sedanFare: 4399, keywords: ['erode'] },
  { slug: 'airport-drop', name: 'Airport Drop', pickup: 'Pollachi / City Pickup', drop: 'Coimbatore Airport (Drop)', bookingType: BookingType.AIRPORT, sedanFare: 1699, keywords: ['airport drop'] },
  { slug: 'airport-pickup', name: 'Airport Pickup', pickup: 'Coimbatore Airport (Pickup)', drop: 'Pollachi / City Drop', bookingType: BookingType.AIRPORT, sedanFare: 1799, keywords: ['airport pickup'] },
];

// Non-standard Sedan trips are billed at Rs 12/km.
const sedanRules: Array<{ name: string; bookingType: BookingType }> = [
  { name: 'Local Sedan (Rs 12/km)', bookingType: BookingType.LOCAL },
  { name: 'Outstation One-Way Sedan (Rs 12/km)', bookingType: BookingType.OUTSTATION_ONE_WAY },
  { name: 'Outstation Round-Trip Sedan (Rs 12/km)', bookingType: BookingType.OUTSTATION_ROUND_TRIP },
  { name: 'Airport Sedan (Rs 12/km)', bookingType: BookingType.AIRPORT },
  { name: 'Hourly Sedan (Rs 12/km)', bookingType: BookingType.HOURLY },
];

async function main() {
  const adminPhone = process.env.SEED_ADMIN_PHONE;
  const adminName = process.env.SEED_ADMIN_NAME ?? 'Platform Administrator';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@123';
  if (!adminPhone) throw new Error('SEED_ADMIN_PHONE must be set to seed the initial admin user.');

  const adminHash = await argon2.hash(adminPassword);
  const role = await prisma.role.upsert({
    where: { name: 'ADMIN' },
    create: { name: 'ADMIN', description: 'Full platform administration' },
    update: { description: 'Full platform administration' },
  });
  const created = await Promise.all(
    permissions.map((key) => prisma.permission.upsert({ where: { key }, create: { key }, update: {} })),
  );
  await prisma.rolePermission.createMany({
    data: created.map((permission) => ({ roleId: role.id, permissionId: permission.id })),
    skipDuplicates: true,
  });

  const existingAdmin = await prisma.user.findUnique({ where: { phone: adminPhone } });
  const user = await prisma.user.upsert({
    where: { phone: adminPhone },
    create: {
      phone: adminPhone,
      email: 'admin@kathirtravels.in',
      displayName: adminName,
      passwordHash: adminHash,
      city: 'Coimbatore',
      role: UserRole.ADMIN,
    },
    update: {
      displayName: adminName,
      role: UserRole.ADMIN,
      isActive: true,
      email: existingAdmin?.email ?? 'admin@kathirtravels.in',
      passwordHash: existingAdmin?.passwordHash ?? adminHash,
    },
  });
  await prisma.userRoleBinding.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    create: { userId: user.id, roleId: role.id },
    update: {},
  });

  const customerHash = await argon2.hash('Customer@123');
  const existingCustomer = await prisma.user.findUnique({ where: { phone: '+919876543211' } });
  if (!existingCustomer) {
    await prisma.user.create({
      data: {
        phone: '+919876543211',
        email: 'customer@kathirtravels.in',
        displayName: 'Meera Krishnan',
        passwordHash: customerHash,
        city: 'Coimbatore',
        savedPickupAddress: 'RS Puram, Coimbatore',
        emergencyContact: '+919840012345',
        role: UserRole.CUSTOMER,
      },
    });
  }

  // Only Sedan and SUV are offered; deactivate any Premium vehicle.
  await prisma.vehicle.updateMany({
    where: { category: VehicleCategory.PREMIUM },
    data: { isActive: false, availability: 'UNAVAILABLE' },
  });

  const starterVehicles = [
    {
      registration: 'TN 38 AB 1234',
      category: VehicleCategory.SEDAN,
      makeModel: 'Maruti Swift Dzire',
      passengerCapacity: 4,
      luggageCapacity: 2,
      isActive: true,
      availability: 'AVAILABLE',
      maintenanceStatus: 'CLEAR',
    },
    {
      registration: 'TN 38 CD 2345',
      category: VehicleCategory.SEDAN,
      makeModel: 'Honda Amaze',
      passengerCapacity: 4,
      luggageCapacity: 2,
      isActive: true,
      availability: 'AVAILABLE',
      maintenanceStatus: 'CLEAR',
    },
    {
      registration: 'TN 38 EF 3456',
      category: VehicleCategory.SEDAN,
      makeModel: 'Toyota Etios',
      passengerCapacity: 4,
      luggageCapacity: 3,
      isActive: true,
      availability: 'AVAILABLE',
      maintenanceStatus: 'CLEAR',
    },
    {
      registration: 'TN 37 CD 5678',
      category: VehicleCategory.SUV,
      makeModel: 'Mahindra XUV700',
      passengerCapacity: 6,
      luggageCapacity: 4,
      isActive: true,
      availability: 'AVAILABLE',
      maintenanceStatus: 'CLEAR',
    },
  ];
  for (const v of starterVehicles) {
    await prisma.vehicle.upsert({
      where: { registration: v.registration },
      create: v,
      update: { isActive: true, availability: 'AVAILABLE' },
    });
  }
  const sedan = await prisma.vehicle.findUnique({ where: { registration: 'TN 38 AB 1234' } });
  const sedan2 = await prisma.vehicle.findUnique({ where: { registration: 'TN 38 CD 2345' } });
  const suv = await prisma.vehicle.findUnique({ where: { registration: 'TN 37 CD 5678' } });

  const starterDrivers = [
    {
      phone: '+919876543212',
      email: 'driver@kathirtravels.in',
      displayName: 'Arun Kumar',
      driverCode: 'DRV-1042',
      licenseNumber: 'TN38-20190012345',
      vehicleId: sedan?.id,
    },
    {
      phone: '+919876543213',
      email: 'driver2@kathirtravels.in',
      displayName: 'Karthik Raja',
      driverCode: 'DRV-1043',
      licenseNumber: 'TN38-20200054321',
      vehicleId: sedan2?.id,
    },
    {
      phone: '+919876543214',
      email: 'driver3@kathirtravels.in',
      displayName: 'Senthil Nathan',
      driverCode: 'DRV-1044',
      licenseNumber: 'TN37-20180067890',
      vehicleId: suv?.id,
    },
  ];
  const driverHash = await argon2.hash('Driver@123');
  for (const drv of starterDrivers) {
    const existing = await prisma.user.findUnique({ where: { phone: drv.phone } });
    if (!existing) {
      const driverUser = await prisma.user.create({
        data: {
          phone: drv.phone,
          email: drv.email,
          displayName: drv.displayName,
          passwordHash: driverHash,
          city: 'Coimbatore',
          role: UserRole.DRIVER,
        },
      });
      await prisma.driver.create({
        data: {
          userId: driverUser.id,
          driverCode: drv.driverCode,
          licenseNumber: drv.licenseNumber,
          licenseVerifiedAt: new Date(),
          approval: DriverApproval.APPROVED,
          isOnline: true,
          vehicleId: drv.vehicleId,
        },
      });
    }
  }

  // Deactivate SUV and PREMIUM rules (SUV has no fixed/published price; only Sedan has standard/per-km rates).
  await prisma.fareRule.updateMany({
    where: { category: { in: [VehicleCategory.SUV, VehicleCategory.PREMIUM] } },
    data: { isActive: false },
  });

  for (const rule of sedanRules) {
    const existing = await prisma.fareRule.findFirst({
      where: { bookingType: rule.bookingType, category: VehicleCategory.SEDAN },
    });
    const ruleData = {
      name: rule.name,
      bookingType: rule.bookingType,
      category: VehicleCategory.SEDAN,
      baseFare: 0,
      perKm: 12,
      perMinute: 0,
      hourlyRate: 0,
      waitingPerHour: 0,
      driverAllowance: 0,
      tollEstimate: 0,
      parkingEstimate: 0,
      discountPercent: 0,
      driverCommissionPercent: 20,
      taxPercent: 0,
      cancellationFee: 0,
      minimumFare: 0,
      isActive: true,
    };
    if (existing) {
      await prisma.fareRule.update({ where: { id: existing.id }, data: ruleData });
    } else {
      await prisma.fareRule.create({ data: ruleData });
    }
  }

  for (let i = 0; i < standardTrips.length; i++) {
    const trip = standardTrips[i];
    await prisma.standardTrip.upsert({
      where: { slug: trip.slug },
      create: {
        id: randomUUID(),
        slug: trip.slug,
        name: trip.name,
        pickup: trip.pickup,
        drop: trip.drop,
        bookingType: trip.bookingType,
        category: VehicleCategory.SEDAN,
        sedanFare: trip.sedanFare,
        keywords: trip.keywords,
        isActive: true,
        sortOrder: i + 1,
      },
      update: {
        name: trip.name,
        pickup: trip.pickup,
        drop: trip.drop,
        bookingType: trip.bookingType,
        category: VehicleCategory.SEDAN,
        sedanFare: trip.sedanFare,
        keywords: trip.keywords,
        isActive: true,
        sortOrder: i + 1,
      },
    });
  }

  console.log(
    `Seeded admin ${user.id}, ${permissions.length} permissions, ${starterVehicles.length} vehicles, ${sedanRules.length} Sedan Rs 12/km rules, and ${standardTrips.length} standard trips.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
