-- Homepage banners, and who uploaded each file
ALTER TABLE `Media` ADD COLUMN `uploaderId` VARCHAR(191) NULL, ADD COLUMN `uploadedAs` VARCHAR(10) NULL, ADD COLUMN `originalName` VARCHAR(255) NULL;
CREATE INDEX `Media_createdAt_idx` ON `Media`(`createdAt`);
CREATE INDEX `Media_uploaderId_idx` ON `Media`(`uploaderId`);
CREATE TABLE `HomeBanner` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(100) NOT NULL,
    `heading` VARCHAR(100) NULL,
    `subtitle` VARCHAR(200) NULL,
    `buttonText` VARCHAR(40) NULL,
    `targetUrl` TEXT NULL,
    `desktopId` VARCHAR(191) NULL,
    `tabletId` VARCHAR(191) NULL,
    `mobileId` VARCHAR(191) NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `startsAt` DATETIME(3) NULL,
    `endsAt` DATETIME(3) NULL,
    `active` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    INDEX `HomeBanner_active_sortOrder_idx`(`active`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `HomeBanner` ADD CONSTRAINT `HomeBanner_desktopId_fkey` FOREIGN KEY (`desktopId`) REFERENCES `Media`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `HomeBanner` ADD CONSTRAINT `HomeBanner_tabletId_fkey` FOREIGN KEY (`tabletId`) REFERENCES `Media`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `HomeBanner` ADD CONSTRAINT `HomeBanner_mobileId_fkey` FOREIGN KEY (`mobileId`) REFERENCES `Media`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
-- Older files: `ownerId` moves to the listing's owner when staff add or edit a listing, so it proves the uploader in two cases only. Everything else stays unknown.
-- 1. HK Diaries: a post accepts only files its own author sent.
UPDATE `Media` m JOIN `DiaryMedia` d ON d.`mediaId` = m.`id` SET m.`uploaderId` = m.`ownerId`, m.`uploadedAs` = 'ADMIN' WHERE m.`ownerId` IS NOT NULL;
-- 2. Listings that nobody but the owner ever touched, and that did not come from an import.
UPDATE `Media` m JOIN `ListingImage` i ON i.`mediaId` = m.`id` SET m.`uploaderId` = m.`ownerId`
  WHERE m.`ownerId` IS NOT NULL AND m.`uploaderId` IS NULL
  AND NOT EXISTS (SELECT 1 FROM `LegacyMap` g WHERE g.`newId` = i.`listingId`)
  AND NOT EXISTS (SELECT 1 FROM `AuditLog` a WHERE a.`entity` = 'Listing' AND a.`entityId` = i.`listingId` AND a.`action` IN ('listing.create', 'listing.edit', 'claim.approve') AND (a.`actorId` IS NULL OR a.`actorId` <> m.`ownerId`));
-- The owner's staff role gets the new rights
UPDATE `AdminRole` SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'media.read') WHERE `system` = 1 AND JSON_CONTAINS(`permissions`, '"media.read"') = 0;
UPDATE `AdminRole` SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'media.delete') WHERE `system` = 1 AND JSON_CONTAINS(`permissions`, '"media.delete"') = 0;
UPDATE `AdminRole` SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'banners.write') WHERE `system` = 1 AND JSON_CONTAINS(`permissions`, '"banners.write"') = 0;
