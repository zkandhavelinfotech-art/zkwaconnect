# Meta Ads integration coverage

## Authentication and asset connection

Google OAuth authenticates a user to ZKWAConnect. It does not grant access to Meta assets. The user must separately authorize the Meta app, then choose assets assigned to the active workspace. Meta permissions, account tasks, business verification, and app review determine which assets and operations are available.

Instagram Login is a separate connection for Instagram professional-account features such as messaging. Ads use the Instagram identity available to the selected Facebook Page and ad account; connecting Instagram Login alone does not grant ad-account access or make an ad identity available.

## Implemented Ads operations

- Read campaign, ad-set, ad-account status, funding summary, and campaign insights from the selected workspace-scoped ad account.
- Create supported WhatsApp, Instagram Direct, Website, and Lead Form campaigns, including a campaign, ad set, creative, and ad in Meta. New campaigns default to paused unless the user explicitly selects live launch.
- View, edit, pause, activate, and duplicate ad sets on a campaign. Duplicated ad sets reuse the source targeting and creatives and are created paused for review.
- Apply manual placement selections for Facebook Feed/Reels/Stories and Instagram Feed/Reels/Stories to the actual ad-set targeting sent to Meta; placement selection is also included in the audience-size estimate.
- Update supported campaign status, name, one-ad-set budget, and schedule; changes are sent to Meta.
- Display account billing readiness and open Meta Billing Hub for payment-method management.
- Show campaign performance for selected Meta Insights date presets: today, yesterday, 7/14/30/90 days, this month, last month, or maximum.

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

Google sign-in can only be confirmed live by completing the OAuth round trip using the deployed client ID/secret and exact registered callback URL. See [Google OAuth setup](./GOOGLE_OAUTH_SETUP.md).
