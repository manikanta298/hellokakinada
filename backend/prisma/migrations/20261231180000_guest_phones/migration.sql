CREATE TABLE `GuestPhone` (
    `token` VARCHAR(180) NOT NULL,
    `platform` VARCHAR(10) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `GuestPhone_updatedAt_idx`(`updatedAt`),
    PRIMARY KEY (`token`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
