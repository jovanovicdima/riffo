-- CreateTable
CREATE TABLE "tracks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "artist" TEXT
);

-- CreateTable
CREATE TABLE "fingerprints" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "track_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "anchor_frame" INTEGER NOT NULL,
    CONSTRAINT "fingerprints_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "tracks" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "fingerprints_key_idx" ON "fingerprints"("key");

-- CreateIndex
CREATE UNIQUE INDEX "fingerprints_track_id_key_anchor_frame_key" ON "fingerprints"("track_id", "key", "anchor_frame");
