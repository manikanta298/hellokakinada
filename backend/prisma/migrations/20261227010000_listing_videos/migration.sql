-- YouTube videos on a listing, stored as video ids
ALTER TABLE `Listing` ADD COLUMN `videos` JSON NULL;
-- Paid plans that do not have the setting yet: one video with Premium, three with Business Plus
UPDATE `SubscriptionPlan` SET `benefits` = JSON_SET(`benefits`, '$.maxVideos', IF(`key` = 'business-plus', 3, 1)) WHERE `key` IN ('premium', 'business-plus') AND JSON_EXTRACT(`benefits`, '$.maxVideos') IS NULL;
UPDATE `Subscription` s JOIN `SubscriptionPlan` p ON p.`id` = s.`planId` SET s.`benefits` = JSON_SET(s.`benefits`, '$.maxVideos', IF(p.`key` = 'business-plus', 3, 1)) WHERE p.`key` IN ('premium', 'business-plus') AND s.`benefits` IS NOT NULL AND JSON_EXTRACT(s.`benefits`, '$.maxVideos') IS NULL;
