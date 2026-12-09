ALTER TABLE "User"
  ADD COLUMN "passwordHash" VARCHAR(255),
  ADD COLUMN "city" VARCHAR(100),
  ADD COLUMN "savedPickupAddress" VARCHAR(300),
  ADD COLUMN "emergencyContact" VARCHAR(20);

ALTER TABLE "Booking"
  ADD COLUMN "userId" UUID;

CREATE INDEX "Booking_userId_createdAt_idx" ON "Booking"("userId", "createdAt");

ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
