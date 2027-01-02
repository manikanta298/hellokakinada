-- The owner asked for posts to open without signing in for now. The switch stays under Settings.
UPDATE `Setting` SET `value` = JSON_SET(`value`, '$.loginToOpen', false) WHERE `key` = 'site';
