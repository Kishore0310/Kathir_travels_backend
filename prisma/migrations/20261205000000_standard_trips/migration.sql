CREATE TABLE "StandardTrip" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "pickup" VARCHAR(160) NOT NULL,
    "drop" VARCHAR(160) NOT NULL,
    "bookingType" "BookingType" NOT NULL DEFAULT 'OUTSTATION_ONE_WAY',
    "category" "VehicleCategory" NOT NULL DEFAULT 'SEDAN',
    "sedanFare" DECIMAL(12,2) NOT NULL,
    "keywords" TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StandardTrip_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StandardTrip_slug_key" ON "StandardTrip"("slug");
CREATE INDEX "StandardTrip_isActive_sortOrder_idx" ON "StandardTrip"("isActive", "sortOrder");
