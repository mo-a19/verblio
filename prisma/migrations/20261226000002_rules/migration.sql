-- Rules the application cannot bypass.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Booking" ADD CONSTRAINT booking_teacher_no_overlap
  EXCLUDE USING gist ("teacherId" WITH =, tstzrange("startsAt", "blockedUntil", '[)') WITH &&)
  WHERE (status IN ('HELD', 'PENDING_APPROVAL', 'CONFIRMED', 'IN_PROGRESS'));
ALTER TABLE "Booking" ADD CONSTRAINT booking_student_no_overlap
  EXCLUDE USING gist ("studentId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&)
  WHERE (status IN ('HELD', 'PENDING_APPROVAL', 'CONFIRMED', 'IN_PROGRESS'));
ALTER TABLE "Booking" ADD CONSTRAINT booking_times_valid CHECK ("endsAt" > "startsAt" AND "blockedUntil" >= "endsAt");
ALTER TABLE "Booking" ADD CONSTRAINT booking_money_valid CHECK ("priceMinor" >= 0 AND "commissionBps" BETWEEN 0 AND 10000);
ALTER TABLE "LessonOffer" ADD CONSTRAINT offer_valid CHECK ("priceMinor" >= 0 AND "durationMinutes" BETWEEN 15 AND 180);
ALTER TABLE "AvailabilityRule" ADD CONSTRAINT rule_valid CHECK (weekday BETWEEN 1 AND 7 AND "startMinute" >= 0 AND "endMinute" <= 1440 AND "endMinute" > "startMinute");
ALTER TABLE "AvailabilityException" ADD CONSTRAINT exception_valid CHECK ("endsAt" > "startsAt");
ALTER TABLE "StudentBlock" ADD CONSTRAINT block_valid CHECK ("endsAt" > "startsAt");
ALTER TABLE "Review" ADD CONSTRAINT review_valid CHECK (rating BETWEEN 1 AND 5);

-- Never more than one main currency, and it must be switched on.
CREATE UNIQUE INDEX currency_one_main ON "Currency" ("isMain") WHERE "isMain";
ALTER TABLE "Currency" ADD CONSTRAINT currency_main_enabled CHECK (NOT "isMain" OR enabled);
INSERT INTO "Currency" (code, enabled, "isMain") VALUES
  ('USD', true, true), ('EUR', false, false), ('GBP', false, false), ('AUD', false, false), ('CAD', false, false),
  ('AED', false, false), ('SAR', false, false), ('PKR', false, false), ('INR', false, false), ('JPY', false, false);

-- The audit log can only grow.
CREATE FUNCTION audit_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit log is append-only'; END $$;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION audit_is_append_only();
