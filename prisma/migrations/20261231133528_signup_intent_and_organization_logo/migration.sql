ALTER TABLE "users"
ADD COLUMN "canCreateOrganization" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "organization"
ADD COLUMN "logoPublicId" TEXT;
