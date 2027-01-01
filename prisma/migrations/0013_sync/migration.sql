-- A single counter that goes up with every change to the data that devices keep a copy of.
CREATE TABLE "SyncState" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "version" INTEGER NOT NULL DEFAULT 1,

  CONSTRAINT "SyncState_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SyncState_single_row" CHECK ("id" = 1)
);

INSERT INTO "SyncState" ("id", "version") VALUES (1, 1);

-- Edits that have been applied, so one that's sent again after a lost response does nothing.
CREATE TABLE "AppliedEdit" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AppliedEdit_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "AppliedEdit" ADD CONSTRAINT "AppliedEdit_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Triggers rather than app code, so sign-ups and fixes made in psql count too.
CREATE FUNCTION bump_sync_version() RETURNS trigger AS $$
BEGIN
  UPDATE "SyncState" SET "version" = "version" + 1;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "User_sync" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "User"
  FOR EACH STATEMENT EXECUTE FUNCTION bump_sync_version();
CREATE TRIGGER "GameSession_sync" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "GameSession"
  FOR EACH STATEMENT EXECUTE FUNCTION bump_sync_version();
CREATE TRIGGER "SessionPlayer_sync" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "SessionPlayer"
  FOR EACH STATEMENT EXECUTE FUNCTION bump_sync_version();
CREATE TRIGGER "Match_sync" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "Match"
  FOR EACH STATEMENT EXECUTE FUNCTION bump_sync_version();
CREATE TRIGGER "Availability_sync" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "Availability"
  FOR EACH STATEMENT EXECUTE FUNCTION bump_sync_version();
