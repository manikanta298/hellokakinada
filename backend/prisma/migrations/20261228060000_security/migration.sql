-- What attackers try, who is shut out and until when
CREATE TABLE `SecurityEvent` (
    `id` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(40) NOT NULL,
    `serious` BOOLEAN NOT NULL DEFAULT false,
    `ip` VARCHAR(64) NULL,
    `userId` VARCHAR(191) NULL,
    `detail` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SecurityEvent_createdAt_idx`(`createdAt`),
    INDEX `SecurityEvent_kind_createdAt_idx`(`kind`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `BlockedIp` (
    `ip` VARCHAR(64) NOT NULL,
    `reason` VARCHAR(191) NOT NULL,
    `until` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`ip`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
