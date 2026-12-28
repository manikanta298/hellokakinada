-- Resumes sent with job applications. Private: they are in the database, not in the public photo folder
CREATE TABLE `Resume` (
    `leadId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `mime` VARCHAR(100) NOT NULL,
    `bytes` INTEGER NOT NULL,
    `data` MEDIUMBLOB NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`leadId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- HK Diaries
CREATE TABLE `DiaryPost` (
    `id` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `caption` TEXT NULL,
    `category` VARCHAR(40) NOT NULL,
    `published` BOOLEAN NOT NULL DEFAULT false,
    `featured` BOOLEAN NOT NULL DEFAULT false,
    `publishedAt` DATETIME(3) NULL,
    `views` INTEGER NOT NULL DEFAULT 0,
    `likes` INTEGER NOT NULL DEFAULT 0,
    `authorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DiaryPost_slug_key`(`slug`),
    INDEX `DiaryPost_published_publishedAt_idx`(`published`, `publishedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `DiaryMedia` (
    `mediaId` VARCHAR(191) NOT NULL,
    `postId` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    INDEX `DiaryMedia_postId_idx`(`postId`),
    PRIMARY KEY (`mediaId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `DiaryVisitor` (
    `postId` VARCHAR(191) NOT NULL,
    `visitorKey` VARCHAR(64) NOT NULL,
    `viewed` BOOLEAN NOT NULL DEFAULT false,
    `liked` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`postId`, `visitorKey`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Resume` ADD CONSTRAINT `Resume_leadId_fkey` FOREIGN KEY (`leadId`) REFERENCES `Lead`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `DiaryMedia` ADD CONSTRAINT `DiaryMedia_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `DiaryPost`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `DiaryMedia` ADD CONSTRAINT `DiaryMedia_mediaId_fkey` FOREIGN KEY (`mediaId`) REFERENCES `Media`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `DiaryVisitor` ADD CONSTRAINT `DiaryVisitor_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `DiaryPost`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- The owner's own role gets the new permission. Other roles get it from the Staff roles page
UPDATE `AdminRole` SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'diaries.write') WHERE `system` = 1 AND JSON_CONTAINS(`permissions`, '"diaries.write"') = 0;
