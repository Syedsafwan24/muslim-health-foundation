-- Occupation of the applicant and the patient, and the household's monthly income on a case.
ALTER TABLE "Person" ADD COLUMN "occupation" TEXT;
ALTER TABLE "Application" ADD COLUMN "familyIncomePaise" BIGINT;
