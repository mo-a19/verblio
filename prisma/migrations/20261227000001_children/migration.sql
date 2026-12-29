-- Child accounts with parent consent, teacher checks and safety reports.
CREATE TYPE "GuardianStatus" AS ENUM ('ASKED', 'AGREED', 'ACTIVE', 'WITHDRAWN');
ALTER TABLE "User" ADD COLUMN "birthDate" TEXT, ADD COLUMN "guardianEmail" TEXT;
ALTER TABLE "TeacherProfile" ADD COLUMN "interviewedAt" TIMESTAMPTZ(3), ADD COLUMN "checkedAt" TIMESTAMPTZ(3), ADD COLUMN "checkNote" TEXT;
CREATE TABLE "Guardian" (
  "userId" TEXT NOT NULL,
  "status" "GuardianStatus" NOT NULL DEFAULT 'ASKED',
  "name" TEXT,
  "relationship" TEXT,
  "phone" TEXT,
  "tokenHash" TEXT,
  "tokenExpires" TIMESTAMPTZ(3),
  "lastSentAt" TIMESTAMPTZ(3),
  "noticeVersion" TEXT,
  "method" TEXT,
  "agreedAt" TIMESTAMPTZ(3),
  "callCheckedAt" TIMESTAMPTZ(3),
  "withdrawnAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Guardian_pkey" PRIMARY KEY ("userId")
);
CREATE UNIQUE INDEX "Guardian_tokenHash_key" ON "Guardian"("tokenHash");
CREATE INDEX "Guardian_status_createdAt_idx" ON "Guardian"("status", "createdAt");
CREATE INDEX "User_guardianEmail_idx" ON "User"("guardianEmail");
ALTER TABLE "Guardian" ADD CONSTRAINT "Guardian_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "SafetyReport" (
  "id" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "fromRole" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "closedAt" TIMESTAMPTZ(3),
  "outcome" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SafetyReport_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SafetyReport_closedAt_createdAt_idx" ON "SafetyReport"("closedAt", "createdAt");
ALTER TABLE "SafetyReport" ADD CONSTRAINT "SafetyReport_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- An account can't be marked as agreed without a recorded yes.
ALTER TABLE "Guardian" ADD CONSTRAINT guardian_yes_recorded CHECK (status NOT IN ('AGREED', 'ACTIVE') OR ("agreedAt" IS NOT NULL AND method IS NOT NULL AND "noticeVersion" IS NOT NULL));
