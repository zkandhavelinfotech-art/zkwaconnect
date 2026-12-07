ALTER TABLE `plans`
  ADD COLUMN `maxClients` INTEGER NULL,
  ADD COLUMN `maxAdAccounts` INTEGER NULL;

UPDATE `plans` SET `maxClients` = 0, `maxAdAccounts` = 0 WHERE `slug` = 'free' AND `maxClients` IS NULL;
UPDATE `plans` SET `maxClients` = 0, `maxAdAccounts` = 1 WHERE `slug` = 'starter' AND `maxClients` IS NULL;
UPDATE `plans` SET `maxClients` = 0, `maxAdAccounts` = 3 WHERE `slug` = 'business' AND `maxClients` IS NULL;
UPDATE `plans` SET `maxClients` = 0, `maxAdAccounts` = 10 WHERE `slug` = 'professional' AND `maxClients` IS NULL;
UPDATE `plans` SET `maxClients` = 25, `maxAdAccounts` = 50 WHERE `slug` = 'enterprise' AND `maxClients` IS NULL;
