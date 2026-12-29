-- Every item gets a number of its own. Existing rows are numbered as they are; nothing is removed.
ALTER TABLE `Listing` ADD COLUMN `no` INTEGER NOT NULL AUTO_INCREMENT, ADD UNIQUE INDEX `Listing_no_key`(`no`), ADD COLUMN `deletedAt` DATETIME(3) NULL, ADD COLUMN `deletedById` VARCHAR(191) NULL, ADD COLUMN `binFrom` ENUM('DRAFT', 'PENDING', 'CHANGES_REQUESTED', 'PUBLISHED', 'REJECTED', 'SUSPENDED', 'EXPIRED', 'ARCHIVED') NULL, ADD INDEX `Listing_deletedAt_idx`(`deletedAt`);
ALTER TABLE `DiaryPost` ADD COLUMN `no` INTEGER NOT NULL AUTO_INCREMENT, ADD UNIQUE INDEX `DiaryPost_no_key`(`no`), ADD COLUMN `deletedAt` DATETIME(3) NULL, ADD COLUMN `deletedById` VARCHAR(191) NULL;
ALTER TABLE `ContentPage` ADD COLUMN `no` INTEGER NOT NULL AUTO_INCREMENT, ADD UNIQUE INDEX `ContentPage_no_key`(`no`), ADD COLUMN `deletedAt` DATETIME(3) NULL, ADD COLUMN `deletedById` VARCHAR(191) NULL;
ALTER TABLE `HomeBanner` ADD COLUMN `no` INTEGER NOT NULL AUTO_INCREMENT, ADD UNIQUE INDEX `HomeBanner_no_key`(`no`), ADD COLUMN `deletedAt` DATETIME(3) NULL, ADD COLUMN `deletedById` VARCHAR(191) NULL;
ALTER TABLE `Lead` ADD COLUMN `no` INTEGER NOT NULL AUTO_INCREMENT, ADD UNIQUE INDEX `Lead_no_key`(`no`);
ALTER TABLE `User` ADD COLUMN `no` INTEGER NOT NULL AUTO_INCREMENT, ADD UNIQUE INDEX `User_no_key`(`no`);
ALTER TABLE `Advertisement` ADD COLUMN `no` INTEGER NOT NULL AUTO_INCREMENT, ADD UNIQUE INDEX `Advertisement_no_key`(`no`);
ALTER TABLE `Review` ADD COLUMN `no` INTEGER NOT NULL AUTO_INCREMENT, ADD UNIQUE INDEX `Review_no_key`(`no`);
ALTER TABLE `Message` ADD COLUMN `leadId` VARCHAR(191) NULL, ADD INDEX `Message_leadId_idx`(`leadId`);
CREATE TABLE `MessageFile` (
    `messageId` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(5) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `mime` VARCHAR(100) NOT NULL,
    `bytes` INTEGER NOT NULL,
    `width` INTEGER NULL,
    `height` INTEGER NULL,
    `data` MEDIUMBLOB NOT NULL,
    `thumb` MEDIUMBLOB NULL,

    PRIMARY KEY (`messageId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `MessageFile` ADD CONSTRAINT `MessageFile_messageId_fkey` FOREIGN KEY (`messageId`) REFERENCES `Message`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `Message` ADD CONSTRAINT `Message_leadId_fkey` FOREIGN KEY (`leadId`) REFERENCES `Lead`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
-- Answers did not record which listing they were about. They belong to the listing last named by the same two people before them.
UPDATE `Message` m JOIN (
  SELECT r.`id`, (SELECT x.`listingId` FROM `Message` x WHERE x.`listingId` IS NOT NULL AND x.`createdAt` <= r.`createdAt` AND ((x.`senderId` = r.`senderId` AND x.`recipientId` = r.`recipientId`) OR (x.`senderId` = r.`recipientId` AND x.`recipientId` = r.`senderId`)) ORDER BY x.`createdAt` DESC LIMIT 1) AS `lid`
  FROM `Message` r WHERE r.`listingId` IS NULL
) t ON t.`id` = m.`id` SET m.`listingId` = t.`lid` WHERE t.`lid` IS NOT NULL;
-- The owner's staff role may empty the recycle bin
UPDATE `AdminRole` SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'bin.delete') WHERE `system` = 1 AND JSON_CONTAINS(`permissions`, '"bin.delete"') = 0;
