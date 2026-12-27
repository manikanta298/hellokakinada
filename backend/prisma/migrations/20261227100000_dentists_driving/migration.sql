-- Dentists and Driving Schools are sections of their own on the old site. An empty database gets them from the seed.
INSERT IGNORE INTO `Category` (`id`, `name`, `slug`, `module`, `showOnHome`, `active`, `sortOrder`) SELECT 'cat_dentists', 'Dentists', 'dentists', 'BUSINESS', 1, 1, `sortOrder` FROM `Category` WHERE `slug` = 'hospitals';
INSERT IGNORE INTO `Category` (`id`, `name`, `slug`, `module`, `showOnHome`, `active`, `sortOrder`) SELECT 'cat_driving_schools', 'Driving Schools', 'driving-schools', 'BUSINESS', 1, 1, `sortOrder` FROM `Category` WHERE `slug` = 'education';
-- The old redirects from these two addresses stay: the website uses a redirect only when the page does not exist
