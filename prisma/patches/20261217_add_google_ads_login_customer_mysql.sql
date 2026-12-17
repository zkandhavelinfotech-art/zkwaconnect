-- Select an optional manager account per organization for Google Ads API access.
ALTER TABLE `google_ads_connections` ADD COLUMN `loginCustomerId` VARCHAR(10) NULL;
