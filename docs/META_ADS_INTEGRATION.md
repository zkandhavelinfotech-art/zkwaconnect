# Meta Ads integration coverage

## Authentication and asset connection

Google OAuth authenticates a user to ZKWAConnect. It does not grant access to Meta assets. The user must separately authorize the Meta app, then choose assets assigned to the active workspace. Meta permissions, account tasks, business verification, and app review determine which assets and operations are available.

Instagram Login is a separate connection for Instagram professional-account features such as messaging. Ads use the Instagram identity available to the selected Facebook Page and ad account; connecting Instagram Login alone does not grant ad-account access or make an ad identity available.

The Integrations page has a separate **Connect Meta Ads** action. It requests the Ads capability and carries forward permissions already granted to the workspace's shared Meta connection. Before replacing a live token, the callback checks that Meta returned the same Facebook user and retained the existing permissions. If it cannot prove that, it keeps the existing token and reports the reason. Portfolio and default Page/ad-account selection remain workspace-scoped; only owners, admins, or managers can change them.

## Implemented Ads operations

- Read campaign, ad-set, ad-account status, funding summary, and campaign insights from the selected workspace-scoped ad account.
- Create supported WhatsApp, Instagram Direct, Website, and Lead Form campaigns, including a campaign, ad set, creative, and ad in Meta. New campaigns are always created paused, then approved and activated as a separate operation.
- View, edit, pause, activate, and duplicate ad sets on a campaign. Duplicated ad sets reuse the source targeting and creatives and are created paused for review.
- Apply manual placement selections for Facebook Feed/Reels/Stories and Instagram Feed/Reels/Stories to the actual ad-set targeting sent to Meta; placement selection is also included in the audience-size estimate.
- Update supported campaign status, name, one-ad-set budget, and schedule; changes are sent to Meta.
- Display account billing readiness and open Meta Billing Hub for payment-method management.
- Show campaign performance for selected Meta Insights date presets: today, yesterday, 7/14/30/90 days, this month, last month, or maximum.
- Enforce owner/admin/manager membership for campaign mutations and require an account-scoped approval plus account funding/status checks before a campaign or ad set can be activated.
- Sync campaign-level Insights hourly for each workspace's selected default ad account through `/api/cron/meta-ads-insights`; record each account independently. Manual Sync Insights remains available.

## Not full Meta Ads Manager parity

The integration is not a complete replacement for Ads Manager. Campaign creation currently offers WhatsApp, Instagram Direct, Website, and Lead Form objectives. Existing Meta campaign objectives cannot be changed after publication; create a new campaign to use a different objective. Ad set editing in ZKWAConnect covers name, status, daily budget, and start/end schedule. Targeting, bid strategy, optimization goal, attribution settings, pixel/event configuration, advanced Advantage+ options, experiments, rules, and reporting breakdowns remain available in Meta Ads Manager.

The app reads funding details and checks basic eligibility; it does not collect card or bank details or change the account's payment method. Those actions stay in Meta Billing Hub. Reporting currently provides a core campaign summary; it does not expose every Ads Insights metric, breakdown, attribution window, export format, or Meta report view.

## Go-live verification

Before treating an account as connected, verify in the customer's workspace:

1. The customer signs in to ZKWAConnect, then completes the separate Meta authorization.
2. The selected Business Portfolio, Facebook Page, Instagram identity, and ad account belong to that workspace and are assigned the necessary Meta tasks.
3. Required permissions are granted and approved for the app's intended audience. Meta app review and Advanced Access are external prerequisites.
4. The selected ad account is active and has a valid funding arrangement in Meta Billing Hub.
5. A test campaign is created paused, checked in Meta Ads Manager, and its fields, status, and selected-period insights are compared with Meta's values before any live spend is authorized.
6. Test a rejected/dropped-permission reauthorization and a different Facebook login. The existing token must remain usable, and WhatsApp access must still be present after successful Ads consent.
7. Confirm the hourly `/api/cron/meta-ads-insights` job is authorized with `CRON_SECRET`, returns a successful sync for the default ad account, and updates the Ads-specific last-sync time.

Meta app activation, customer OAuth eligibility, advanced permission review, and the staging-account campaign comparison cannot be established by a source-code check. Record observed results from Meta and the approved staging account before claiming live readiness.

Google sign-in can only be confirmed live by completing the OAuth round trip using the deployed client ID/secret and exact registered callback URL. See [Google OAuth setup](./GOOGLE_OAUTH_SETUP.md).
