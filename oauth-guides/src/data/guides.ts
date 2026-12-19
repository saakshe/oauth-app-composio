import type { Evidence, Guide } from "@/lib/types";
import { researched } from "./researched";

/*
 * Library guides, last checked against the official pages on 2026-12-19. Nothing here is
 * marked "tested": a setup attempt (GitHub) didn't get as far as a token. Claims link to the official page they come from ("sourced"), or say
 * plainly that they are unconfirmed ("uncertain"). A non-official page (a vendor guide) is
 * "other". Re-check before relying on them.
 */

const src = (sourceUrl: string, sourceLabel: string, note?: string): Evidence => ({
  kind: "sourced",
  sourceUrl,
  sourceLabel,
  note,
});
/** A non-official page (vendor guide, blog): linked, but marked "Not official". */
const other = (sourceUrl: string, sourceLabel: string, note?: string): Evidence => ({ kind: "other", sourceUrl, sourceLabel, note });
const unsure = (note: string, sourceUrl?: string, sourceLabel?: string): Evidence => ({
  kind: "uncertain",
  note,
  sourceUrl,
  sourceLabel,
});

const NANGO_GOOGLE =
  "https://nango.dev/docs/api-integrations/google-shared/google-security-review";

const GOOGLE_VERIFY =
  "https://developers.google.com/identity/protocols/oauth2/production-readiness/overview";
const GOOGLE_SENSITIVE =
  "https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification";
const GOOGLE_RESTRICTED =
  "https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification";
const GOOGLE_FAQ = "https://support.google.com/cloud/answer/13463817";
const GOOGLE_CONSENT = "https://developers.google.com/workspace/guides/configure-oauth-consent";
const GOOGLE_WEB_SERVER = "https://developers.google.com/identity/protocols/oauth2/web-server";
const GOOGLE_OAUTH = "https://developers.google.com/identity/protocols/oauth2";
const GOOGLE_NATIVE = "https://developers.google.com/identity/protocols/oauth2/native-app";

/** The setup every Google path shares: project, Google Auth Platform pages, client, connect code. */
const googleSharedSteps = (api: string, scopes: string) => [
  {
    id: "project",
    title: "Create a Google Cloud project and enable the API",
    detail: `In the Google Cloud console: Menu → IAM & Admin → Create a Project. Then enable the ${api} API for it. Some organisations also need billing set up.`,
    actor: "you" as const,
    handoffReason: "Needs your Google sign-in and, for some orgs, billing details.",
    link: "https://console.cloud.google.com/projectcreate",
    evidence: src("https://developers.google.com/workspace/guides/create-project", "Google Workspace: create a project"),
  },
  {
    id: "branding",
    title: "Set up the Google Auth Platform (consent screen)",
    detail:
      "Menu → Google Auth Platform → Branding → Get started. Fill in App information (app name, support email), Audience (choose External so users outside your organisation can connect), and Contact information, then agree to the Google API Services User Data Policy and click Create.",
    actor: "you" as const,
    handoffReason: "You accept Google's User Data Policy on behalf of your company.",
    link: "https://console.cloud.google.com/auth/overview",
    evidence: src(GOOGLE_CONSENT, "Google Workspace: configure OAuth consent"),
  },
  {
    id: "branding-details",
    title: "Add your logo, homepage, privacy policy and authorised domains",
    detail:
      "On the Branding page, add the app logo, homepage, privacy policy and terms links, and the authorised domains they live on. Google's brand review checks the logo, display name, URLs and domain ownership.",
    actor: "agent" as const,
    evidence: src(GOOGLE_FAQ, "Google: OAuth verification FAQ"),
  },
  {
    id: "data-access",
    title: "Declare your scopes on the Data Access page",
    detail: `Google Auth Platform → Data Access → Add or Remove Scopes, and add ${scopes}. Declare every scope your app will request: verification covers exactly these.`,
    actor: "agent" as const,
    evidence: src(GOOGLE_SENSITIVE, "Google: sensitive scope verification"),
  },
  {
    id: "test-users",
    title: "Add test users while you build",
    detail:
      "Audience → Test users → Add users. In Testing status only these accounts can connect (at most 100), and their refresh tokens expire after 7 days, so expect to reconnect weekly until you publish.",
    actor: "agent" as const,
    evidence: src(GOOGLE_VERIFY, "Google: production readiness"),
  },
  {
    id: "client",
    title: "Create a Web application client and save the secret",
    detail:
      "Clients → Create Client → Web application. Add each redirect URI: they must use https (localhost is the exception, for development), with no wildcards, fragments or raw IP addresses. For Composio's managed flow the URI is https://backend.composio.dev/api/v1/auth-apps/add. Copy the client secret straight into your secret manager: Google won't show or let you download it again.",
    actor: "you" as const,
    handoffReason: "The secret is shown once and shouldn't pass through an agent's logs.",
    evidence: src(GOOGLE_WEB_SERVER, "Google: OAuth 2.0 for web server apps"),
  },
  {
    id: "code",
    title: "Write the connect flow",
    detail:
      "Send users to https://accounts.google.com/o/oauth2/v2/auth with your scopes, a state value, access_type=offline (to get a refresh token) and prompt=consent when you need a new one. Exchange the code at https://oauth2.googleapis.com/token and store the refresh token encrypted. Google also supports PKCE (S256).",
    actor: "agent" as const,
    evidence: src(GOOGLE_WEB_SERVER, "Google: OAuth 2.0 for web server apps"),
  },
];

const googleVerifyDomainStep = {
  id: "domain",
  title: "Verify your domain in Search Console",
  detail:
    "Verify ownership of every authorised domain in Google Search Console, using an account that is an Owner or Editor of the Cloud project. Your homepage must be public, and the privacy policy must be on the same domain.",
  actor: "you" as const,
  handoffReason: "Needs access to your domain's DNS or website.",
  link: "https://search.google.com/search-console",
  evidence: src(GOOGLE_SENSITIVE, "Google: sensitive scope verification"),
};

const googleBrandStep = {
  id: "brand",
  title: "Publish the app and verify branding",
  detail:
    "Audience → Publish app, then Branding → Verify Branding. The automated review usually finishes in minutes (Google's estimate is up to 2–3 business days). You need published, verified branding before you can request a scope review.",
  actor: "you" as const,
  handoffReason: "Publishing makes the app available to real users.",
  evidence: src(GOOGLE_SENSITIVE, "Google: sensitive scope verification"),
};

const googleVideoNote =
  "Record a video that shows a user starting the connection, the consent screen, and each scope in use in your product. Upload it to YouTube as Unlisted.";

const googleNuances = [
  {
    text: "'Testing' status looks finished but caps you at 100 test users, and their refresh tokens expire after 7 days.",
    evidence: src(GOOGLE_VERIFY, "Google: production readiness"),
  },
  {
    text: "Internal apps (Workspace users in your own organisation only) need no verification.",
    evidence: src(GOOGLE_VERIFY, "Google: production readiness"),
  },
  {
    text: "Each Google account can hold at most 100 refresh tokens per client ID; past that, the oldest stops working without warning. Refresh tokens unused for 6 months also expire.",
    evidence: src(GOOGLE_OAUTH, "Google: using OAuth 2.0"),
  },
  {
    text: "PKCE is supported (S256 or plain).",
    evidence: src(GOOGLE_NATIVE, "Google: OAuth for native apps"),
  },
];

const GH_CREATE = "https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app";
const GH_AUTHORIZE = "https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps";
const GH_BEST = "https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/best-practices-for-creating-an-oauth-app";
const NOTION_PORTAL = "https://www.notion.so/developers";
const NOTION_AUTH = "https://developers.notion.com/guides/authorization/overview";
const NOTION_PUBLIC = "https://developers.notion.com/guides/connections-and-tokens/public-integrations/overview";
const LINEAR_OAUTH = "https://linear.app/developers/oauth-2-0-authentication";
const LINEAR_MANIFEST = "https://linear.app/developers/oauth-app-manifests";
const LI_ACCESS = "https://learn.microsoft.com/en-us/linkedin/shared/authentication/getting-access";
const LI_OIDC = "https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2";
const LI_CODE = "https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow";
const LI_CM = "https://learn.microsoft.com/en-us/linkedin/marketing/community-management/community-management-overview";
const LI_CM_REVIEW = "https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review";
const LI_HELP_CREATE = "https://www.linkedin.com/help/lms/answer/a548360";
const LI_HELP_VERIFY = "https://www.linkedin.com/help/learning/answer/a1665329";
const HS_CREATE = "https://developers.hubspot.com/docs/apps/developer-platform/build-apps/create-an-app";
const HS_MANAGE = "https://developers.hubspot.com/docs/apps/developer-platform/build-apps/manage-apps-in-hubspot";
const HS_OAUTH = "https://developers.hubspot.com/docs/apps/developer-platform/build-apps/authentication/oauth/working-with-oauth";
const HS_TOKEN = "https://developers.hubspot.com/docs/api-reference/auth-oauth-v3/guide";
const HS_LIMITS = "https://developers.hubspot.com/changelog/new-marketplace-distribution-app-install-limits";
const HS_LISTING = "https://developers.hubspot.com/docs/apps/developer-platform/list-apps/listing-your-app/app-marketplace-listing-requirements";
const CANVA_QUICKSTART = "https://www.canva.dev/docs/apps/quickstart/";
const CANVA_AUTH = "https://www.canva.dev/docs/apps/rest-apis/authentication/";
const CANVA_SCOPES = "https://www.canva.dev/docs/apps/rest-apis/scopes/";
const CANVA_CHECKLIST = "https://www.canva.dev/docs/apps/submission-checklist/";
const SLACK_OAUTH = "https://docs.slack.dev/authentication/installing-with-oauth";
const SLACK_ROTATION = "https://docs.slack.dev/authentication/using-token-rotation";
const SLACK_RATE = "https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps";

export const guides: Guide[] = [
  /* ------------------------------------------------------------------ GMAIL */
  {
    slug: "gmail",
    name: "Gmail",
    website: "https://mail.google.com",
    category: "Email",
    mark: "G",
    color: "#EA4335",
    authType: "oauth2",
    composioManaged: "yes",
    composioNote:
      "Composio's managed Gmail app lets you skip all of this while you build. Users will see Composio's name on the consent screen.",
    tldr:
      "Easy to start, hard to launch. Sending only is a sensitive scope (about 10 business days of review). Reading or changing mail uses restricted scopes: about 6 weeks, plus a yearly third-party security assessment if your servers touch the data.",
    consoleUrl: "https://console.cloud.google.com/auth/overview",
    docsUrl: "https://developers.google.com/gmail/api/auth/scopes",
    paths: [
      {
        id: "send-only",
        label: "Send email only",
        scopes: ["gmail.send"],
        difficulty: "moderate",
        needsReview: true,
        summary: "gmail.send is a sensitive scope: Google verifies your app and your use of the scope, but no security assessment is needed.",
        handsOnTime: { label: "2–4 hours", evidence: unsure("Our estimate for setup, policy pages and the demo video.") },
        approvalWait: {
          label: "About 10 business days",
          evidence: src(
            GOOGLE_FAQ,
            "Google: OAuth verification FAQ",
            "Google's estimate for sensitive scope verification, after brand verification (2–3 business days at most). Google says estimates aren't guaranteed and depend on how quickly you respond.",
          ),
        },
        requirements: [
          { text: "Domains verified in Google Search Console, with a public homepage that describes the app", evidence: src(GOOGLE_SENSITIVE, "Google: sensitive scope verification") },
          { text: "A privacy policy on the same domain as the homepage, covering Google user data", evidence: src(GOOGLE_SENSITIVE, "Google: sensitive scope verification") },
          { text: "A demo video (unlisted on YouTube) showing the consent flow and how each scope is used", evidence: src(GOOGLE_SENSITIVE, "Google: sensitive scope verification") },
          { text: "Published, verified branding before you request the scope review", evidence: src(GOOGLE_SENSITIVE, "Google: sensitive scope verification") },
        ],
        steps: [
          ...googleSharedSteps("Gmail", "https://www.googleapis.com/auth/gmail.send"),
          googleVerifyDomainStep,
          googleBrandStep,
          {
            id: "submit",
            title: "Request verification from the Verification Center",
            detail: `Write a justification for gmail.send. ${googleVideoNote} Then submit from Google Auth Platform → Verification Center, where you can also track the status.`,
            actor: "you",
            handoffReason: "The video and the justification must describe your real product.",
            evidence: src(GOOGLE_SENSITIVE, "Google: sensitive scope verification"),
          },
          {
            id: "review",
            title: "Answer Google's follow-up questions",
            detail: "Google may email you for more information. Reply quickly: Google says its time estimates depend on how fast you respond.",
            actor: "provider",
            evidence: src(GOOGLE_FAQ, "Google: OAuth verification FAQ"),
          },
        ],
        blockers: [
          {
            title: "Domain not verified in Search Console",
            whatHappens: "Verification can't go ahead until the domains of your homepage and privacy policy are verified.",
            workaround: "Verify the domain in Google Search Console with an account that is an Owner or Editor of the Cloud project.",
            evidence: src(GOOGLE_SENSITIVE, "Google: sensitive scope verification"),
          },
        ],
      },
      {
        id: "read-mail",
        label: "Read or manage mail",
        scopes: ["gmail.readonly", "gmail.modify"],
        difficulty: "hard",
        needsReview: true,
        summary:
          "Restricted scopes. If your servers store or transmit this data, you also need a CASA security assessment, renewed at least every 12 months.",
        handsOnTime: { label: "1–3 days", evidence: unsure("Our estimate, mostly for the security questionnaire and fixes.") },
        approvalWait: {
          label: "About 6 weeks",
          evidence: src(
            GOOGLE_FAQ,
            "Google: OAuth verification FAQ",
            "Google's estimate for restricted scope verification, including the security assessment. Not guaranteed.",
          ),
        },
        requirements: [
          { text: "Everything on the send-only path (verified domain, homepage, privacy policy, demo video, verified branding)", evidence: src(GOOGLE_SENSITIVE, "Google: sensitive scope verification") },
          { text: "A justification of why more limited scopes aren't enough", evidence: src(GOOGLE_RESTRICTED, "Google: restricted scope verification") },
          { text: "A CASA security assessment if restricted data is stored on or passes through your servers", evidence: src(GOOGLE_RESTRICTED, "Google: restricted scope verification") },
          { text: "Re-assessment at least every 12 months after the assessor's Letter of Assessment", evidence: src(GOOGLE_RESTRICTED, "Google: restricted scope verification") },
        ],
        steps: [
          ...googleSharedSteps("Gmail", "gmail.readonly or gmail.modify"),
          googleVerifyDomainStep,
          googleBrandStep,
          {
            id: "submit",
            title: "Request restricted-scope verification",
            detail: `Explain why narrower scopes (such as gmail.send or gmail.labels) won't work for your feature. ${googleVideoNote} Submit from the Verification Center.`,
            actor: "you",
            handoffReason: "Google wants your reasoning about your product's data use.",
            evidence: src(GOOGLE_RESTRICTED, "Google: restricted scope verification"),
          },
          {
            id: "casa",
            title: "Complete the CASA security assessment",
            detail: "Google uses the App Defense Alliance's CASA framework. Expect a questionnaire, a scan of your app and fixes; Google's Trust & Safety team may email you for more information.",
            actor: "you",
            handoffReason: "A contract with the assessor, and fixes in your own infrastructure.",
            evidence: src(GOOGLE_RESTRICTED, "Google: restricted scope verification"),
          },
        ],
        blockers: [
          {
            title: "Asked to use a narrower scope",
            whatHappens: "Google asks you to request only the scopes your features need, and to justify why limited scopes aren't enough.",
            workaround: "Show in the video exactly which feature needs read access, or drop to gmail.send or gmail.labels.",
            evidence: src(GOOGLE_RESTRICTED, "Google: restricted scope verification"),
          },
          {
            title: "Assessment cost",
            whatHappens: "The assessor may charge a fee, depending on the scope of the assessment.",
            workaround: "Ask assessors for quotes early; consider Composio's managed app until revenue justifies it.",
            evidence: src(GOOGLE_FAQ, "Google: OAuth verification FAQ", "Google says to contact an assessor for details on scope and cost."),
          },
        ],
      },
    ],
    nuances: [
      ...googleNuances,
      {
        text: "Refresh tokens with Gmail scopes are revoked when the user changes their Google password.",
        evidence: src(GOOGLE_OAUTH, "Google: using OAuth 2.0"),
      },
      {
        text: "CASA assessments are done through an approved assessor; vendor guides describe the process in more detail.",
        evidence: other(NANGO_GOOGLE, "Nango: Google security review"),
      },
    ],
    openQuestions: ["Exact CASA fees for each tier.", "How long reviews take right now: Google publishes estimates, not actual times."],
    lastChecked: "2026-12-19",
    generatedBy: "library",
  },

  /* ------------------------------------------------------------------ SLACK */
  {
    slug: "slack",
    name: "Slack",
    website: "https://slack.com",
    category: "Messaging",
    mark: "S",
    color: "#4A154B",
    authType: "oauth2",
    composioManaged: "yes",
    composioNote: "Composio's managed Slack app works for testing. Users will see Composio's app name in their workspace.",
    tldr:
      "No review is needed to install in other workspaces, but unlisted apps can read message history only once a minute, 15 messages at a time. Marketplace listing lifts that, and takes up to 10 weeks.",
    consoleUrl: "https://api.slack.com/apps",
    docsUrl: "https://docs.slack.dev/distribution",
    paths: [
      {
        id: "post",
        label: "Post messages",
        scopes: ["chat:write", "channels:read"],
        difficulty: "easy",
        needsReview: false,
        summary: "Turn on public distribution and any workspace can install your app.",
        handsOnTime: { label: "30–60 min", evidence: unsure("Our estimate.") },
        approvalWait: { label: "None", evidence: src("https://docs.slack.dev/distribution", "Slack: app distribution") },
        requirements: [
          { text: "HTTPS redirect URLs, with no # anchor", evidence: src(SLACK_OAUTH, "Slack: installing with OAuth") },
          { text: "No hard-coded tokens in your app before enabling distribution", evidence: unsure("Part of the Manage Distribution checklist in Slack's console; not stated on the docs page.") },
        ],
        steps: [
          {
            id: "create",
            title: "Create the app from a manifest",
            detail: "At api.slack.com/apps choose 'From an app manifest'. An agent can write the manifest with your scopes and redirect URL.",
            actor: "agent",
            link: "https://api.slack.com/apps",
            evidence: src("https://docs.slack.dev/app-manifests", "Slack: app manifests"),
          },
          {
            id: "signin",
            title: "Sign in and pick the development workspace",
            detail: "The app is owned by the workspace you choose here.",
            actor: "you",
            handoffReason: "Requires your Slack login.",
            evidence: src("https://docs.slack.dev/distribution", "Slack: app distribution"),
          },
          {
            id: "distribute",
            title: "Enable public distribution",
            detail: "Under Manage Distribution, complete the checklist and activate.",
            actor: "you",
            handoffReason: "Final confirmation in Slack's UI.",
            evidence: src("https://docs.slack.dev/distribution", "Slack: app distribution"),
          },
          {
            id: "redirect",
            title: "Add the redirect URL under OAuth & Permissions",
            detail: "The redirect_uri you send must use HTTPS and match a configured URL (or a subdirectory of one), with no # anchor.",
            actor: "agent",
            evidence: src(SLACK_OAUTH, "Slack: installing with OAuth"),
          },
          {
            id: "secret",
            title: "Copy the client ID and secret",
            detail: "From your app's settings at api.slack.com/apps, put them in your secret manager.",
            actor: "you",
            handoffReason: "Secrets should never pass through an agent's logs.",
            evidence: unsure("Where the secret appears in the console isn't stated on the docs pages we checked."),
          },
          {
            id: "code",
            title: "Write the install flow",
            detail: "Send users to https://slack.com/oauth/v2/authorize with your client ID, scopes, redirect URI and state. Exchange the code (it expires after 10 minutes) at https://slack.com/api/oauth.v2.access.",
            actor: "agent",
            evidence: src(SLACK_OAUTH, "Slack: installing with OAuth"),
          },
        ],
        blockers: [],
      },
      {
        id: "read",
        label: "Read message history",
        scopes: ["channels:history", "groups:history"],
        difficulty: "hard",
        needsReview: true,
        summary:
          "Works without review, but new non-Marketplace apps are rate-limited on conversations.history and conversations.replies. Marketplace approval lifts the limit.",
        handsOnTime: { label: "1–2 days", evidence: unsure("Our estimate for Marketplace prep.") },
        approvalWait: {
          label: "Up to 10 weeks",
          evidence: src("https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide", "Slack: Marketplace review guide", "Up to 10 business days for preliminary feedback, then up to 10 weeks for the functional review (6 weeks for resubmissions)."),
        },
        requirements: [
          { text: "Installed on at least 10 active workspaces before you submit, and kept there during review (active = used in the last 28 days)", evidence: src("https://docs.slack.dev/changelog/2026/09/01/slack-marketplace-install-requirement", "Slack changelog, Sep 2026") },
          { text: "A listing, documentation and links that Slack reviews along with the app", evidence: src("https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide", "Slack: Marketplace review guide") },
          { text: "A short demo video for new submissions", evidence: src("https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide", "Slack: Marketplace review guide") },
          { text: "AI apps: disclose the model, data retention and data residency, and never use Slack data to train LLMs", evidence: src("https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements", "Slack: Marketplace guidelines") },
        ],
        steps: [
          {
            id: "create",
            title: "Create and distribute the app (as above)",
            detail: "Same as the post-only path.",
            actor: "agent",
            evidence: src("https://docs.slack.dev/distribution", "Slack: app distribution"),
          },
          {
            id: "submit",
            title: "Submit to the Slack Marketplace",
            detail: "Once you have 10 active installs: prepare the listing, a demo video, and a way for reviewers to install the app themselves with test account credentials. Slack's reviewers can't access any workspace, even one made for testing.",
            actor: "you",
            handoffReason: "Listing copy and reviewer access are yours to give.",
            evidence: src("https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide", "Slack: Marketplace review guide"),
          },
        ],
        blockers: [
          {
            title: "You need 10 active installs before you can submit",
            whatHappens: "Slack won't review a Marketplace submission until the app is installed on at least 10 active workspaces.",
            workaround: "Launch unlisted first (public distribution needs no review), onboard beta customers, then submit.",
            evidence: src("https://docs.slack.dev/changelog/2026/09/01/slack-marketplace-install-requirement", "Slack changelog, Sep 2026"),
          },
          {
            title: "History scopes get an enhanced review",
            whatHappens: "Scopes with broad access to workspace data, like channels:history, are reviewed more strictly.",
            workaround: "Request only the channels you need, and justify each scope in the submission.",
            evidence: src("https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements", "Slack: Marketplace guidelines"),
          },
          {
            title: "Rate limits on history for non-Marketplace apps",
            whatHappens: "For unlisted commercial apps created or newly installed after May 29, 2025, conversations.history and conversations.replies allow 1 request per minute and return at most 15 messages. Internal apps aren't affected.",
            workaround: "Use Events API to receive messages as they arrive, or get listed.",
            evidence: src(SLACK_RATE, "Slack changelog, May 2025"),
          },
        ],
      },
    ],
    nuances: [
      {
        text: "An earlier version of this guide said Slack needs no review at all. That holds for installing, not for reading history at useful speed.",
        evidence: src("https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps", "Slack changelog, May 2025", "Correction we made."),
      },
      {
        text: "This guide earlier said Slack publishes no Marketplace review time, and that the 2026 install requirement was unconfirmed. Both were wrong: an agent following the guide checked Slack's pages and found them.",
        evidence: src("https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide", "Slack: Marketplace review guide", "Correction we made."),
      },
      {
        text: "Slack tokens don't expire unless you turn on token rotation. With rotation, access tokens expire every 12 hours, each refresh token works once, and rotation can't be turned off again.",
        evidence: src(SLACK_ROTATION, "Slack: token rotation"),
      },
      {
        text: "Apps approved for the Marketplace keep the higher history rate limit even after they're no longer listed.",
        evidence: src("https://docs.slack.dev/distribution", "Slack: app distribution"),
      },
    ],
    openQuestions: [],
    lastChecked: "2026-12-19",
    generatedBy: "library",
  },

  /* ----------------------------------------------------------------- GITHUB */
  {
    slug: "github",
    name: "GitHub",
    website: "https://github.com",
    category: "Developer tools",
    mark: "GH",
    color: "#24292F",
    authType: "oauth2",
    composioManaged: "yes",
    tldr: "Self-serve and instant, no review. From January 5, 2027 new apps only get expiring tokens (8 hours), so build refresh in from the start. GitHub prefers GitHub Apps when users should pick repositories.",
    consoleUrl: "https://github.com/settings/developers",
    docsUrl: GH_AUTHORIZE,
    paths: [
      {
        id: "repo",
        label: "Read or write repos and issues",
        scopes: ["repo", "read:user"],
        difficulty: "easy",
        needsReview: false,
        summary: "Register the app and it works for any GitHub user straight away. Use PKCE, and handle expiring tokens.",
        handsOnTime: { label: "30–60 min", evidence: unsure("Our estimate, including the connect flow with refresh.") },
        approvalWait: { label: "None", evidence: unsure("GitHub's docs describe no review for OAuth apps; registering one makes it usable at once.", GH_CREATE, "GitHub: creating an OAuth app") },
        requirements: [
          { text: "A GitHub account (personal, or an organisation you administer)", evidence: src(GH_CREATE, "GitHub: creating an OAuth app") },
          { text: "A homepage URL and at least one callback URL (up to 10)", evidence: src(GH_CREATE, "GitHub: creating an OAuth app") },
        ],
        steps: [
          {
            id: "register",
            title: "Register a new OAuth app",
            detail: "Profile picture → Settings → Developer settings → OAuth apps → New OAuth App (the button says 'Register a new application' if you've never made one). Create it under your organisation if you can, so it doesn't depend on one person's account.",
            actor: "you",
            handoffReason: "Requires your GitHub login and possibly 2FA.",
            link: "https://github.com/settings/applications/new",
            evidence: src(GH_CREATE, "GitHub: creating an OAuth app"),
          },
          {
            id: "fill",
            title: "Fill in name, homepage and callback URLs",
            detail: "Add a callback URL for each environment (up to 10). For local development use a loopback URL such as http://127.0.0.1/callback: the port doesn't have to match. Don't put a #fragment in callback URLs (rejected from February 1, 2027). Leave 'Expire user access tokens' on. Enable Device Flow only for CLI tools.",
            actor: "agent",
            evidence: src(GH_AUTHORIZE, "GitHub: authorizing OAuth apps"),
          },
          {
            id: "secret",
            title: "Generate a client secret",
            detail: "Click 'Generate a new client secret' and put it straight into .env.local or your secret manager, never the repo. To rotate: generate a new secret, switch your app to it, then delete the old one.",
            actor: "you",
            handoffReason: "Secrets should never pass through an agent's logs.",
            evidence: src(GH_BEST, "GitHub: best practices for OAuth apps"),
          },
          {
            id: "code",
            title: "Write the connect flow with state and PKCE",
            detail: "Send users to https://github.com/login/oauth/authorize with client_id, redirect_uri, scope, state and a code_challenge (S256 only; plain isn't supported). Exchange the code with a POST to https://github.com/login/oauth/access_token, sending Accept: application/json and the code_verifier.",
            actor: "agent",
            evidence: src(GH_AUTHORIZE, "GitHub: authorizing OAuth apps"),
          },
          {
            id: "refresh",
            title: "Handle expiring tokens and refresh",
            detail: "If the token response includes expires_in, the access token lasts 8 hours and comes with a refresh token valid for 6 months unused. Refresh at the same token endpoint with grant_type=refresh_token; each refresh returns a new pair and the old refresh token stops working, so store the new one.",
            actor: "agent",
            evidence: src(GH_AUTHORIZE, "GitHub: authorizing OAuth apps"),
          },
        ],
        blockers: [
          {
            title: "Organisation blocks third-party access",
            whatHappens: "Members of organisations with OAuth app access restrictions can't grant your app access to the organisation's repos.",
            workaround: "Users can request owner approval for your app; or use a GitHub App that the organisation installs.",
            evidence: src("https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions", "GitHub: OAuth app access restrictions"),
          },
        ],
      },
    ],
    nuances: [
      {
        text: "From January 5, 2027, newly registered OAuth apps only support expiring user tokens (8-hour access tokens, refresh tokens valid for 6 months unused). Code that assumes tokens never expire will break after 8 hours.",
        evidence: src(GH_AUTHORIZE, "GitHub: authorizing OAuth apps"),
      },
      {
        text: "OAuth app scopes are coarse: 'repo' grants full read and write to every public and private repo the user can access. GitHub Apps let users pick repositories, and GitHub generally prefers them.",
        evidence: src("https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps", "GitHub: scopes for OAuth apps"),
      },
      {
        text: "GitHub has no OpenID discovery document, so take endpoints from its docs.",
        evidence: unsure("Found in our setup attempt: https://github.com/.well-known/openid-configuration returns 404."),
      },
      {
        text: "A user or organisation can own up to 100 OAuth apps.",
        evidence: src(GH_CREATE, "GitHub: creating an OAuth app"),
      },
    ],
    openQuestions: ["Whether a client secret can be viewed again after you leave the page (GitHub's docs don't say; assume not)."],
    lastChecked: "2026-12-19",
    generatedBy: "library",
  },

  /* ----------------------------------------------------------------- NOTION */
  {
    slug: "notion",
    name: "Notion",
    website: "https://notion.so",
    category: "Docs & wiki",
    mark: "N",
    color: "#000000",
    authType: "oauth2",
    composioManaged: "yes",
    tldr: "Create a public connection in Notion's Developer portal; no review unless you list it on the Marketplace. Choose the installation scope carefully: it can't be changed later.",
    consoleUrl: NOTION_PORTAL,
    docsUrl: NOTION_AUTH,
    paths: [
      {
        id: "pages",
        label: "Read and write pages",
        scopes: ["Read content", "Update content", "Insert content"],
        difficulty: "easy",
        needsReview: false,
        summary: "Notion uses capabilities instead of scopes. Users choose which pages to share when they connect.",
        handsOnTime: { label: "30–60 min", evidence: unsure("Our estimate, including the connect flow.") },
        approvalWait: { label: "None", evidence: src(NOTION_PUBLIC, "Notion: public integrations") },
        requirements: [
          { text: "You must be a workspace owner to create a connection", evidence: src(NOTION_AUTH, "Notion: authorization") },
          { text: "One or more redirect URIs for your app", evidence: src(NOTION_AUTH, "Notion: authorization") },
        ],
        steps: [
          {
            id: "create",
            title: "Create an OAuth connection in the Developer portal",
            detail: "Open Notion's Developer portal → Developer connections → New connection, and choose OAuth as the auth method. (Notion now calls integrations 'connections'.)",
            actor: "you",
            handoffReason: "Requires your Notion login as a workspace owner.",
            link: NOTION_PORTAL,
            evidence: src(NOTION_PUBLIC, "Notion: public integrations"),
          },
          {
            id: "scope",
            title: "Set 'Installable in' to Any workspace",
            detail: "This makes it a public connection that any workspace can install, and it's required for a Marketplace listing. The other option limits it to workspaces you choose. Installation scope is set once and can't be changed afterwards.",
            actor: "you",
            handoffReason: "A permanent choice about who can use your app.",
            evidence: src(NOTION_PUBLIC, "Notion: public integrations"),
          },
          {
            id: "redirect",
            title: "Add redirect URIs and capabilities",
            detail: "Add your redirect URI(s) under the OAuth configuration, and pick the capabilities your app needs (read, update, insert content). Users see these as what the connection wants to do. With more than one redirect URI, you must send redirect_uri at token exchange.",
            actor: "agent",
            evidence: src(NOTION_AUTH, "Notion: authorization"),
          },
          {
            id: "secret",
            title: "Copy the client ID and secret",
            detail: "From the connection's Configuration tab, put the OAuth client ID and secret into your secret manager. Never commit the secret.",
            actor: "you",
            handoffReason: "Secrets should never pass through an agent's logs.",
            evidence: src(NOTION_AUTH, "Notion: authorization"),
          },
          {
            id: "code",
            title: "Write the connect flow",
            detail: "Send users to https://api.notion.com/v1/oauth/authorize with state. Exchange the code at https://api.notion.com/v1/oauth/token using HTTP Basic auth (client ID and secret). Store the access_token and refresh_token; refreshing returns a new pair.",
            actor: "agent",
            evidence: src(NOTION_AUTH, "Notion: authorization"),
          },
        ],
        blockers: [
          {
            title: "Users connect but your app sees no pages",
            whatHappens: "Notion only grants access to the pages and databases the user picks in the page picker.",
            workaround: "Tell users in your UI which pages to select, and handle an empty result.",
            evidence: src(NOTION_AUTH, "Notion: authorization"),
          },
        ],
      },
    ],
    nuances: [
      {
        text: "You can create and use a public connection without listing it. A Marketplace listing needs installation scope 'Any workspace' and a Notion security review; Notion says to expect a reply within 5–10 business days.",
        evidence: src("https://developers.notion.com/guides/connections-and-tokens/public-integrations/marketplace-listing", "Notion: Marketplace listing"),
      },
      {
        text: "Notion now issues refresh tokens, and refreshing returns a new access token and a new refresh token.",
        evidence: src("https://developers.notion.com/reference/refresh-a-token", "Notion API: refresh a token"),
      },
    ],
    openQuestions: ["How long Notion access tokens last: the docs don't say.", "PKCE support: not documented, so keep the secret on your server."],
    lastChecked: "2026-12-19",
    generatedBy: "library",
  },

  /* --------------------------------------------------------------- LINKEDIN */
  {
    slug: "linkedin",
    name: "LinkedIn",
    website: "https://linkedin.com",
    category: "Social",
    mark: "in",
    color: "#0A66C2",
    authType: "oauth2",
    composioManaged: "unknown",
    tldr:
      "Sign-in and posting as a member are self-serve, with no review. Tokens last 60 days and self-serve apps get no refresh tokens. Company pages, analytics and messaging need LinkedIn's vetted Community Management API.",
    consoleUrl: "https://www.linkedin.com/developers/apps",
    docsUrl: LI_ACCESS,
    paths: [
      {
        id: "share",
        label: "Sign in and post as the member",
        scopes: ["openid", "profile", "email", "w_member_social"],
        difficulty: "moderate",
        needsReview: false,
        summary: "Add the 'Sign In with LinkedIn using OpenID Connect' and 'Share on LinkedIn' products, both self-serve. Plan for users to reconnect every 60 days.",
        handsOnTime: { label: "1–2 hours", evidence: unsure("Our estimate.") },
        approvalWait: {
          label: "None",
          evidence: src(LI_ACCESS, "LinkedIn: getting access", "Both products are available to all developers through self-service on the Products tab."),
        },
        requirements: [
          { text: "A LinkedIn Page to associate with the app", evidence: src(LI_HELP_CREATE, "LinkedIn Help: create a developer app") },
          { text: "HTTPS redirect URLs (absolute, no #)", evidence: src(LI_CODE, "LinkedIn: authorization code flow") },
        ],
        steps: [
          {
            id: "create",
            title: "Create the app and select your LinkedIn Page",
            detail: "At linkedin.com/developers, create an app: name, LinkedIn Page, logo, and accept the terms.",
            actor: "you",
            handoffReason: "Requires your LinkedIn login and accepting LinkedIn's terms.",
            link: "https://www.linkedin.com/developers/apps/new",
            evidence: src(LI_HELP_CREATE, "LinkedIn Help: create a developer app"),
          },
          {
            id: "products",
            title: "Request the self-serve products",
            detail: "Products tab → request 'Sign In with LinkedIn using OpenID Connect' (openid, profile, email) and 'Share on LinkedIn' (w_member_social).",
            actor: "agent",
            evidence: src(LI_OIDC, "LinkedIn: Sign In with OpenID Connect"),
          },
          {
            id: "auth",
            title: "Add redirect URLs on the Auth tab",
            detail: "Auth tab → add each redirect URL: absolute, HTTPS, no # fragment (query parameters are ignored). The redirect_uri you send must match one exactly.",
            actor: "agent",
            evidence: src(LI_CODE, "LinkedIn: authorization code flow"),
          },
          {
            id: "secret",
            title: "Copy the client ID and secret",
            detail: "Also on the Auth tab. Put them in your secret manager.",
            actor: "you",
            handoffReason: "Secrets should never pass through an agent's logs.",
            evidence: src(LI_CODE, "LinkedIn: authorization code flow"),
          },
          {
            id: "code",
            title: "Write the connect flow",
            detail: "Send users to https://www.linkedin.com/oauth/v2/authorization with scope 'openid profile email w_member_social' and state. Exchange the code (valid 30 minutes) with a POST to https://www.linkedin.com/oauth/v2/accessToken. Read the profile from https://api.linkedin.com/v2/userinfo.",
            actor: "agent",
            evidence: src(LI_CODE, "LinkedIn: authorization code flow"),
          },
          {
            id: "reconnect",
            title: "Plan for 60-day reconnects",
            detail: "Access tokens last 60 days and self-serve apps get no refresh tokens. Track the expiry and send users through sign-in again before it; LinkedIn skips the consent screen if they're logged in and nothing changed.",
            actor: "agent",
            evidence: src(LI_CODE, "LinkedIn: authorization code flow"),
          },
        ],
        blockers: [
          {
            title: "Adding a scope logs everyone out",
            whatHappens: "If you request a different scope than users granted before, all their previous access tokens stop working.",
            workaround: "Request every scope you'll need from the start, or plan a reconnect campaign when you add one.",
            evidence: src(LI_CODE, "LinkedIn: authorization code flow"),
          },
        ],
      },
      {
        id: "partner",
        label: "Company pages, analytics or messaging",
        scopes: ["w_organization_social", "r_organization_social"],
        difficulty: "hard",
        needsReview: true,
        summary: "Needs the Community Management API, a vetted product with Development and Standard tiers. Only registered legal organisations with commercial use cases qualify.",
        handsOnTime: { label: "Half a day to a day", evidence: unsure("Our estimate for the forms, Page verification and the screencast.") },
        approvalWait: { label: "Not published; can be weeks", evidence: unsure("LinkedIn publishes no review timeline.") },
        requirements: [
          { text: "A registered legal organisation with a commercial use case", evidence: src(LI_CM_REVIEW, "LinkedIn: Community Management app review") },
          { text: "A verified business email and a privacy policy", evidence: src(LI_CM_REVIEW, "LinkedIn: Community Management app review") },
          { text: "The app verified by the LinkedIn Page of the same organisation", evidence: src(LI_CM_REVIEW, "LinkedIn: Community Management app review") },
          { text: "A new app with no other API products, used only for this", evidence: src(LI_CM_REVIEW, "LinkedIn: Community Management app review") },
        ],
        steps: [
          {
            id: "new-app",
            title: "Create a separate app for the Community Management API",
            detail: "LinkedIn only grants Development tier access to new apps that don't have other API products.",
            actor: "you",
            handoffReason: "Requires your LinkedIn login.",
            link: "https://www.linkedin.com/developers/apps/new",
            evidence: src(LI_CM_REVIEW, "LinkedIn: Community Management app review"),
          },
          {
            id: "verify",
            title: "Have a Page super admin verify the app",
            detail: "Settings tab → Verify → Generate URL, and send the link to a super admin of your company's LinkedIn Page. They have 30 days to approve.",
            actor: "you",
            handoffReason: "Only a Page super admin can approve.",
            evidence: src(LI_HELP_VERIFY, "LinkedIn Help: verify an app"),
          },
          {
            id: "apply",
            title: "Request Development tier access",
            detail: "Products tab → Community Management API → fill in the access form with your business details and use case.",
            actor: "you",
            handoffReason: "Legal business details and use-case statements.",
            evidence: src(LI_CM, "LinkedIn: Community Management API"),
          },
          {
            id: "standard",
            title: "Apply for Standard tier with a screencast",
            detail: "To go beyond development limits, apply for Standard tier with a screencast of your app using the API.",
            actor: "you",
            handoffReason: "The screencast must show your real product.",
            evidence: src(LI_CM_REVIEW, "LinkedIn: Community Management app review"),
          },
        ],
        blockers: [
          {
            title: "Application rejected",
            whatHappens: "LinkedIn approves a limited set of organisations and use cases.",
            workaround: "Review the qualifications, then create a new app to apply again; or narrow the feature to member posting.",
            evidence: src(LI_CM_REVIEW, "LinkedIn: Community Management app review"),
          },
        ],
      },
    ],
    nuances: [
      {
        text: "Share on LinkedIn is rate-limited to 150 requests per member and 100,000 per app each day.",
        evidence: src("https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin", "LinkedIn: Share on LinkedIn"),
      },
      {
        text: "Refresh tokens (valid a year) are only for approved Marketing Developer Platform partners.",
        evidence: src("https://learn.microsoft.com/en-us/linkedin/shared/authentication/programmatic-refresh-tokens", "LinkedIn: programmatic refresh tokens"),
      },
      {
        text: "Sign In with LinkedIn doesn't verify a person's identity, and LinkedIn says not to market it as identity verification.",
        evidence: src(LI_OIDC, "LinkedIn: Sign In with OpenID Connect"),
      },
    ],
    openQuestions: ["Whether Composio provides a managed LinkedIn app.", "How long Community Management API review takes."],
    lastChecked: "2026-12-19",
    generatedBy: "library",
  },

  /* ----------------------------------------------------------- GOOGLE DRIVE */
  {
    slug: "google-drive",
    name: "Google Drive",
    website: "https://drive.google.com",
    category: "Files",
    mark: "D",
    color: "#1FA463",
    authType: "oauth2",
    composioManaged: "yes",
    tldr: "Same Google process as Gmail. drive.file (only files your app creates or the user picks) is non-sensitive: brand verification only. Full-Drive access is restricted: about 6 weeks plus a security assessment.",
    consoleUrl: "https://console.cloud.google.com/auth/overview",
    docsUrl: "https://developers.google.com/workspace/drive/api/guides/api-specific-auth",
    paths: [
      {
        id: "file",
        label: "Only files your app creates or the user picks",
        scopes: ["drive.file"],
        difficulty: "easy",
        needsReview: true,
        summary: "drive.file is non-sensitive and the scope Google recommends. Pair it with the Google Picker so users choose files. Only your branding is reviewed.",
        handsOnTime: { label: "1–3 hours", evidence: unsure("Our estimate.") },
        approvalWait: {
          label: "Minutes to 2–3 business days (branding only)",
          evidence: src(
            GOOGLE_FAQ,
            "Google: OAuth verification FAQ",
            "No scope review for non-sensitive scopes. Google says the automated brand review usually finishes in minutes; its FAQ estimate is 2–3 business days.",
          ),
        },
        requirements: [
          { text: "Branding Google can verify: logo, display name, homepage and privacy policy URLs, and domain ownership", evidence: src(GOOGLE_FAQ, "Google: OAuth verification FAQ") },
        ],
        steps: [
          ...googleSharedSteps("Google Drive", "https://www.googleapis.com/auth/drive.file"),
          googleBrandStep,
          {
            id: "picker",
            title: "Add the Google Picker",
            detail: "Use the Google Picker so users choose which files your app can open. With drive.file your app only sees files it created or the user picked.",
            actor: "agent",
            evidence: src("https://developers.google.com/workspace/drive/api/guides/api-specific-auth", "Google Drive: choose scopes"),
          },
        ],
        blockers: [],
      },
      {
        id: "all",
        label: "Read all of a user's Drive",
        scopes: ["drive.readonly", "drive"],
        difficulty: "hard",
        needsReview: true,
        summary: "Restricted scopes (as is drive.metadata.readonly): the same verification and security assessment as Gmail's read path.",
        handsOnTime: { label: "1–3 days", evidence: unsure("Our estimate.") },
        approvalWait: {
          label: "About 6 weeks",
          evidence: src(GOOGLE_FAQ, "Google: OAuth verification FAQ", "Google's estimate for restricted scope verification, including the security assessment. Not guaranteed."),
        },
        requirements: [
          { text: "Verified domain, public homepage, privacy policy on the same domain, unlisted demo video", evidence: src(GOOGLE_SENSITIVE, "Google: sensitive scope verification") },
          { text: "A justification of why drive.file isn't enough", evidence: src(GOOGLE_RESTRICTED, "Google: restricted scope verification") },
          { text: "A CASA security assessment if Drive data is stored on or passes through your servers, renewed at least every 12 months", evidence: src(GOOGLE_RESTRICTED, "Google: restricted scope verification") },
        ],
        steps: [
          ...googleSharedSteps("Google Drive", "drive.readonly or drive"),
          googleVerifyDomainStep,
          googleBrandStep,
          {
            id: "submit",
            title: "Request restricted-scope verification",
            detail: `Explain why drive.file with the Picker won't work for your feature. ${googleVideoNote} Submit from the Verification Center.`,
            actor: "you",
            handoffReason: "Google wants your reasoning about your product's data use.",
            evidence: src(GOOGLE_RESTRICTED, "Google: restricted scope verification"),
          },
          {
            id: "casa",
            title: "Complete the CASA security assessment",
            detail: "Needed if you store or transmit Drive data on your servers. Expect a questionnaire, a scan and fixes.",
            actor: "you",
            handoffReason: "A contract with the assessor, and fixes in your own infrastructure.",
            evidence: src(GOOGLE_RESTRICTED, "Google: restricted scope verification"),
          },
        ],
        blockers: [
          {
            title: "Asked to use drive.file instead",
            whatHappens: "Google asks for the narrowest scopes your features need.",
            workaround: "Switch to drive.file with the Google Picker if users can choose files themselves.",
            evidence: src(GOOGLE_RESTRICTED, "Google: restricted scope verification"),
          },
        ],
      },
    ],
    nuances: [
      ...googleNuances,
      {
        text: "If you already verified Gmail in the same Cloud project, add the Drive scopes on the Data Access page and request verification again.",
        evidence: unsure("Common practice; confirm with Google for your case."),
      },
    ],
    openQuestions: ["Whether a non-sensitive app still needs Search Console domain verification beyond the brand review."],
    lastChecked: "2026-12-19",
    generatedBy: "library",
  },

  /* ---------------------------------------------------------------- HUBSPOT */
  {
    slug: "hubspot",
    name: "HubSpot",
    website: "https://hubspot.com",
    category: "CRM",
    mark: "H",
    color: "#FF7A59",
    authType: "oauth2",
    composioManaged: "yes",
    tldr: "Free developer account; build the app with the HubSpot CLI (the old 'public app' form was retired on June 23, 2026). Unlisted apps are capped at 25 installs: past that you need a Marketplace listing, with a first review within 10 business days.",
    consoleUrl: "https://developers.hubspot.com",
    docsUrl: HS_CREATE,
    paths: [
      {
        id: "crm",
        label: "Read and write CRM records (up to 25 customers)",
        scopes: ["crm.objects.contacts.read", "crm.objects.contacts.write"],
        difficulty: "easy",
        needsReview: false,
        summary: "Create an app on HubSpot's developer platform with marketplace distribution. It installs in up to 25 accounts before you need a listing.",
        handsOnTime: { label: "1–2 hours", evidence: unsure("Our estimate, including the CLI setup and connect flow.") },
        approvalWait: { label: "None (up to 25 installs)", evidence: src(HS_LIMITS, "HubSpot changelog: install limits") },
        requirements: [
          { text: "A HubSpot developer account and HubSpot CLI v7.6.0 or later", evidence: src(HS_CREATE, "HubSpot: create an app") },
          { text: "Redirect URLs on https (http only for localhost; IP addresses aren't supported)", evidence: src(HS_OAUTH, "HubSpot: working with OAuth") },
          { text: "Whoever installs it in a customer account must be a Super Admin or have HubSpot Marketplace Access permissions", evidence: src(HS_OAUTH, "HubSpot: working with OAuth") },
        ],
        steps: [
          {
            id: "auth",
            title: "Install the HubSpot CLI and connect your developer account",
            detail: "Install HubSpot CLI v7.6.0 or later and run `hs account auth`.",
            actor: "you",
            handoffReason: "Signs in with your HubSpot account.",
            evidence: src(HS_CREATE, "HubSpot: create an app"),
          },
          {
            id: "project",
            title: "Create a project with an app",
            detail: "Run `hs project create` and choose App. In src/app/app-hsmeta.json set auth type 'oauth', distribution 'marketplace' (installable by any account) or 'private' (allowlisted accounts only), your redirectUrls, and required and optional scopes.",
            actor: "agent",
            evidence: src(HS_CREATE, "HubSpot: create an app"),
          },
          {
            id: "upload",
            title: "Upload the project",
            detail: "Run `hs project upload` to build and deploy the app.",
            actor: "agent",
            evidence: src(HS_CREATE, "HubSpot: create an app"),
          },
          {
            id: "secret",
            title: "Copy the client ID and secret",
            detail: "Development → Projects → your project → click the app under Project Components → Auth tab → Client credentials. There's a Rotate button for the secret.",
            actor: "you",
            handoffReason: "Secrets should never pass through an agent's logs.",
            evidence: src(HS_MANAGE, "HubSpot: manage apps"),
          },
          {
            id: "code",
            title: "Write the connect flow",
            detail: "Send users to https://app.hubspot.com/oauth/authorize with your client ID, scopes, redirect URI and state. Exchange the code at https://api.hubspot.com/oauth/v3/token. Access tokens expire after 30 minutes, so store the refresh token and refresh as needed.",
            actor: "agent",
            evidence: src(HS_TOKEN, "HubSpot: OAuth v3 API"),
          },
        ],
        blockers: [
          {
            title: "Stuck at 25 installs",
            whatHappens: "Apps with marketplace distribution are capped at 25 installs until they're listed on the HubSpot Marketplace. Developer test accounts don't count.",
            workaround: "Start the Marketplace listing early (see the next path); you need 3 active installs to apply.",
            evidence: src(HS_LIMITS, "HubSpot changelog: install limits"),
          },
        ],
      },
      {
        id: "marketplace",
        label: "More than 25 customers (Marketplace listing)",
        scopes: ["crm.objects.contacts.read", "crm.objects.contacts.write"],
        difficulty: "moderate",
        needsReview: true,
        summary: "Past 25 installs the app must be listed on the HubSpot Marketplace, which HubSpot reviews.",
        handsOnTime: { label: "Half a day", evidence: unsure("Our estimate for the listing content.") },
        approvalWait: {
          label: "First review within 10 business days",
          evidence: src(HS_LISTING, "HubSpot: Marketplace listing requirements", "HubSpot's target for the initial review; the whole process should take no more than 60 days from when feedback is shared."),
        },
        requirements: [
          { text: "At least 3 active installs in unaffiliated production accounts, active in the last 30 days", evidence: src(HS_LISTING, "HubSpot: Marketplace listing requirements") },
          { text: "OAuth as the app's only authorisation method", evidence: src(HS_LISTING, "HubSpot: Marketplace listing requirements") },
          { text: "Only one app submitted for review at a time", evidence: src(HS_LISTING, "HubSpot: Marketplace listing requirements") },
        ],
        steps: [
          {
            id: "installs",
            title: "Get 3 active installs",
            detail: "Install the app in at least 3 unaffiliated production accounts that use it.",
            actor: "you",
            handoffReason: "Needs real customers.",
            evidence: src(HS_LISTING, "HubSpot: Marketplace listing requirements"),
          },
          {
            id: "listing",
            title: "Draft the listing",
            detail: "An agent can draft the description, scope justifications and support details against HubSpot's listing requirements.",
            actor: "agent",
            evidence: src(HS_LISTING, "HubSpot: Marketplace listing requirements"),
          },
          {
            id: "submit",
            title: "Submit and answer HubSpot's feedback",
            detail: "HubSpot aims to give the first review within 10 business days.",
            actor: "provider",
            evidence: src(HS_LISTING, "HubSpot: Marketplace listing requirements"),
          },
        ],
        blockers: [],
      },
    ],
    nuances: [
      {
        text: "As of June 23, 2026, legacy public apps can no longer be created; existing ones keep working. Older guides that say 'create a public app' describe the legacy flow.",
        evidence: src("https://developers.hubspot.com/docs/apps/legacy-apps/public-apps/overview", "HubSpot: legacy public apps"),
      },
      {
        text: "Private distribution allowlists specific accounts: up to 10 customers (100 for Solution Partners).",
        evidence: src(HS_LIMITS, "HubSpot changelog: install limits"),
      },
    ],
    openQuestions: ["Whether HubSpot rotates refresh tokens when you use them (the docs don't say)."],
    lastChecked: "2026-12-19",
    generatedBy: "library",
  },

  /* ------------------------------------------------------------------ CANVA */
  {
    slug: "canva",
    name: "Canva",
    website: "https://www.canva.com",
    category: "Design",
    mark: "C",
    color: "#00C4CC",
    authType: "oauth2",
    composioManaged: "yes",
    tldr:
      "Self-serve to build, but PKCE is required and token requests must come from your backend. Releasing to all Canva users needs Canva's review, which has no set time and currently has a backlog. Private (team-only) apps need an Enterprise plan.",
    consoleUrl: "https://www.canva.com/developers/apps",
    docsUrl: CANVA_AUTH,
    forumPosts: [
      { url: "https://community.canva.dev/t/an-update-on-app-review-times/9032", title: "An update on App Review times (Canva staff)", date: "2026-10-27" },
      { url: "https://community.canva.dev/t/app-review-end-of-year-schedule-and-what-to-expect/9283", title: "App review end-of-year schedule (Canva staff)", date: "2026-12-15" },
    ],
    paths: [
      {
        id: "public",
        label: "Public app (any Canva user)",
        scopes: ["design:content:read", "design:content:write", "asset:read", "asset:write"],
        difficulty: "moderate",
        needsReview: true,
        summary: "'Anyone on Canva' apps act for each user through OAuth with PKCE. Canva reviews the app before releasing it to all users.",
        handsOnTime: { label: "2–4 hours", evidence: unsure("Our estimate, including the connect flow and the reviewer's test account.") },
        approvalWait: {
          label: "No set time; backlog reported",
          evidence: src(
            CANVA_CHECKLIST,
            "Canva: submission checklist",
            "Canva says the review time depends on the app's complexity and the feedback needed. Canva staff posted on Oct 27, 2026 that submissions had doubled and there's a big backlog, and that reviews pause from Dec 21, 2026 to Jan 4, 2027.",
          ),
        },
        requirements: [
          { text: "A Canva account", evidence: src(CANVA_QUICKSTART, "Canva: quickstart") },
          { text: "A backend for token requests: calls with your client secret are blocked from the browser by Canva's CORS policy", evidence: src(CANVA_AUTH, "Canva: authentication") },
          { text: "At least one valid redirect URL, and no local URLs when you submit", evidence: src(CANVA_CHECKLIST, "Canva: submission checklist") },
          { text: "Login details for a test account and documentation for the reviewer", evidence: src(CANVA_CHECKLIST, "Canva: submission checklist") },
        ],
        steps: [
          {
            id: "create",
            title: "Create the app in the Developer Portal",
            detail: "Your apps → Create an app. Enter a name of 18 characters or fewer, choose 'Anyone on Canva' under 'Who can use your app?' (this can't be changed later), accept the Developer Terms and click Create app.",
            actor: "you",
            handoffReason: "Requires your Canva login and accepting Canva's Developer Terms.",
            link: "https://www.canva.com/developers/apps",
            evidence: src(CANVA_QUICKSTART, "Canva: quickstart"),
          },
          {
            id: "enable",
            title: "Turn on the REST APIs",
            detail: "Go to Outside Canva and click Start integrating: until you do, Configuration and Redirect URLs don't appear. On Outside Canva → Configuration, check that Canva REST APIs is turned on.",
            actor: "agent",
            evidence: src(CANVA_QUICKSTART, "Canva: quickstart"),
          },
          {
            id: "secret",
            title: "Generate the client secret",
            detail: "Under Credentials, note the Client ID and click Generate secret. It isn't shown again, so put it straight into your secret manager. Never commit it or put it in a client-side bundle.",
            actor: "you",
            handoffReason: "Secrets should never pass through an agent's logs.",
            evidence: src(CANVA_QUICKSTART, "Canva: quickstart"),
          },
          {
            id: "scopes",
            title: "Select each scope explicitly",
            detail: "On Configuration → Scopes, select every scope you'll request. Scopes are explicit: asset:write doesn't include asset:read, so request both. You can't request a scope that isn't selected here.",
            actor: "agent",
            evidence: src(CANVA_SCOPES, "Canva: scopes"),
          },
          {
            id: "redirect",
            title: "Add redirect URLs",
            detail: "Outside Canva → Redirect URLs. For local development Canva's own example uses http://127.0.0.1:3001/oauth/redirect, and says to use 127.0.0.1 rather than localhost to avoid CORS errors. Remove local URLs before you submit.",
            actor: "agent",
            evidence: src(CANVA_QUICKSTART, "Canva: quickstart"),
          },
          {
            id: "code",
            title: "Write the connect flow with PKCE",
            detail: "Send users to https://www.canva.com/api/oauth/authorize with code_challenge (method S256), scope, response_type=code, client_id and state, and check the state when they return. From your backend, exchange the code at https://api.canva.com/rest/v1/oauth/token using basic auth (client ID and secret), grant_type=authorization_code and the code_verifier.",
            actor: "agent",
            evidence: src(CANVA_AUTH, "Canva: authentication"),
          },
          {
            id: "refresh",
            title: "Handle refresh",
            detail: "Access tokens are short-lived. Refresh at the same endpoint with grant_type=refresh_token: each refresh token works only once, and the response includes a new one to store.",
            actor: "agent",
            evidence: src(CANVA_AUTH, "Canva: authentication"),
          },
          {
            id: "test",
            title: "Test the auth flow the way reviewers will",
            detail: "With and without an active Canva session, with an existing user, and with a newly signed-up user. Canva monitors app health and may disable apps with high error rates.",
            actor: "agent",
            evidence: src(CANVA_CHECKLIST, "Canva: submission checklist"),
          },
          {
            id: "submit",
            title: "Submit for review",
            detail: "Release → App status lists what's still required. Give the reviewer a test account login and documentation on how your platform works. An app can be submitted at most 5 times a day.",
            actor: "you",
            handoffReason: "You agree to Canva's terms and provide the reviewer's account.",
            evidence: src(CANVA_CHECKLIST, "Canva: submission checklist"),
          },
          {
            id: "review",
            title: "Follow the review in your support ticket",
            detail: "Submitting opens a support ticket, where Canva posts progress. Approval or rejection also shows in the Developer Portal.",
            actor: "provider",
            evidence: src(CANVA_CHECKLIST, "Canva: submission checklist"),
          },
        ],
        blockers: [
          {
            title: "Review backlog",
            whatHappens: "Canva staff posted on Oct 27, 2026 that submissions had doubled and reviews are taking longer, and that the review team is off from Dec 21, 2026 to Jan 4, 2027.",
            workaround: "Submit early and don't resubmit: Canva says duplicates add to the backlog.",
            evidence: other("https://community.canva.dev/t/an-update-on-app-review-times/9032", "Canva Developers Community, Oct 27, 2026"),
          },
          {
            title: "Local redirect URL left in",
            whatHappens: "Apps with a local URL set as a redirect URL aren't ready for review.",
            workaround: "Remove 127.0.0.1 and localhost redirect URLs before submitting; keep them in a separate development app if you need them.",
            evidence: src(CANVA_CHECKLIST, "Canva: submission checklist"),
          },
        ],
      },
      {
        id: "private",
        label: "Private app (your Canva team only)",
        scopes: ["design:content:read", "design:content:write", "asset:read", "asset:write"],
        difficulty: "easy",
        needsReview: true,
        summary: "'Restricted to your Canva team' apps are approved by your own team's admins, not Canva. Only available on a Canva Enterprise plan.",
        handsOnTime: { label: "1–2 hours", evidence: unsure("Our estimate.") },
        approvalWait: { label: "Your team admins' approval", evidence: src(CANVA_QUICKSTART, "Canva: quickstart", "Private apps are reviewed and approved by your team's administrators.") },
        requirements: [
          { text: "A Canva Enterprise plan", evidence: src(CANVA_QUICKSTART, "Canva: quickstart") },
        ],
        steps: [
          {
            id: "create",
            title: "Create the app as 'Restricted to your Canva team'",
            detail: "Your apps → Create an app → 'Restricted to your Canva team'. Then set up the REST APIs, secret, scopes, redirect URLs and PKCE flow as on the public path.",
            actor: "you",
            handoffReason: "Requires your Canva login on an Enterprise team.",
            link: "https://www.canva.com/developers/apps",
            evidence: src(CANVA_QUICKSTART, "Canva: quickstart"),
          },
          {
            id: "approve",
            title: "Ask a team owner or admin to approve it",
            detail: "Private apps are reviewed by an owner or administrator of your team.",
            actor: "you",
            handoffReason: "Your team's admins decide.",
            evidence: src(CANVA_CHECKLIST, "Canva: submission checklist"),
          },
        ],
        blockers: [],
      },
    ],
    nuances: [
      {
        text: "'Who can use your app?' is set once, when you create the app. To switch between public and private you have to create a new app.",
        evidence: src(CANVA_QUICKSTART, "Canva: quickstart"),
      },
      {
        text: "Service apps ('No Canva sign-in required') call the APIs as themselves with the client credentials flow. They need a Business, Teams or Nonprofit plan, one per team, and requests use paid API credits.",
        evidence: src(CANVA_QUICKSTART, "Canva: quickstart"),
      },
      {
        text: "The REST APIs were previously called the Connect APIs, and Canva is merging its starter kits, so older guides use different names.",
        evidence: src(CANVA_QUICKSTART, "Canva: quickstart"),
      },
    ],
    openQuestions: ["How long reviews take right now: Canva gives no number, and staff report a backlog.", "How long access tokens last: the docs only say 'a short period'."],
    lastChecked: "2026-12-19",
    generatedBy: "library",
  },

  /* ----------------------------------------------------------------- LINEAR */
  {
    slug: "linear",
    name: "Linear",
    website: "https://linear.app",
    category: "Project management",
    mark: "L",
    color: "#5E6AD2",
    authType: "oauth2",
    composioManaged: "yes",
    tldr: "One of the simplest: create an OAuth application in workspace settings, no review. Access tokens expire after 24 hours, so you must handle refresh.",
    consoleUrl: "https://linear.app/settings/api/applications/new",
    docsUrl: LINEAR_OAUTH,
    paths: [
      {
        id: "issues",
        label: "Read and write issues",
        scopes: ["read", "write"],
        difficulty: "easy",
        needsReview: false,
        summary: "Create the app, make it installable by other workspaces, and handle 24-hour tokens.",
        handsOnTime: { label: "30–60 min", evidence: unsure("Our estimate, including the connect flow with refresh.") },
        approvalWait: { label: "None", evidence: src(LINEAR_OAUTH, "Linear: OAuth 2.0") },
        requirements: [
          { text: "A Linear workspace to own the app (a dedicated one works: every admin there can manage it)", evidence: src(LINEAR_OAUTH, "Linear: OAuth 2.0") },
          { text: "Admin permissions for whoever installs it with actor=app", evidence: src("https://linear.app/developers/agents", "Linear: agents") },
        ],
        steps: [
          {
            id: "create",
            title: "Create an OAuth application",
            detail: "Settings → API → OAuth applications → New (linear.app/settings/api/applications/new).",
            actor: "you",
            handoffReason: "Requires your Linear login.",
            link: "https://linear.app/settings/api/applications/new",
            evidence: src(LINEAR_OAUTH, "Linear: OAuth 2.0"),
          },
          {
            id: "fill",
            title: "Set name, callback URLs and distribution",
            detail: "Add your callback URLs (absolute http or https URLs, up to 32). Distribution starts as private (this workspace only): make it installable by other workspaces before customers connect.",
            actor: "agent",
            evidence: src(LINEAR_MANIFEST, "Linear: OAuth app manifests"),
          },
          {
            id: "secret",
            title: "Copy the client ID and secret",
            detail: "Put them in your secret manager. You can generate a new client secret later without re-registering the app.",
            actor: "you",
            handoffReason: "Secrets should never pass through an agent's logs.",
            evidence: src(LINEAR_OAUTH, "Linear: OAuth 2.0"),
          },
          {
            id: "code",
            title: "Write the connect flow",
            detail: "Send users to https://linear.app/oauth/authorize with scope=read,write and state; PKCE is supported (S256 or plain). Exchange the code at https://api.linear.app/oauth/token. Revoke with https://api.linear.app/oauth/revoke.",
            actor: "agent",
            evidence: src(LINEAR_OAUTH, "Linear: OAuth 2.0"),
          },
          {
            id: "refresh",
            title: "Handle token refresh",
            detail: "Access tokens are valid for 24 hours. Exchange the refresh token for a new pair before then; each refresh token expires 30 days after it's issued. All OAuth apps moved to this system on April 1, 2026.",
            actor: "agent",
            evidence: src(LINEAR_OAUTH, "Linear: OAuth 2.0"),
          },
        ],
        blockers: [],
      },
    ],
    nuances: [
      {
        text: "actor=app makes your agent act as itself (issues and comments are created by the app, not the user who connected). actor=application is deprecated.",
        evidence: src("https://linear.app/developers/oauth-actor-authorization", "Linear: actor authorization"),
      },
      {
        text: "More scopes exist besides read and write: issues:create, comments:create, timeSchedule:write and admin (user actor only).",
        evidence: src(LINEAR_OAUTH, "Linear: OAuth 2.0"),
      },
      {
        text: "Listing in Linear's integration directory is reviewed: Linear accepts integrations it finds useful and built by formal companies, and generally not hobby scripts. No timeline is published.",
        evidence: src("https://linear.app/developers/integration-directory", "Linear: integration directory"),
      },
    ],
    openQuestions: ["How long a directory review takes."],
    lastChecked: "2026-12-19",
    generatedBy: "library",
  },
];

/** Logos in public/logos/, fetched by `npm run logos`. */
const LOGOS: Record<string, string> = {
  gmail: "/logos/gmail.png",
  slack: "/logos/slack.png",
  github: "/logos/github.svg",
  notion: "/logos/notion.png",
  linkedin: "/logos/linkedin.svg",
  "google-drive": "/logos/google-drive.png",
  hubspot: "/logos/hubspot.png",
  canva: "/logos/canva.ico",
  linear: "/logos/linear.png",
};
for (const g of guides) g.logo ??= LOGOS[g.slug];

// Agent-researched guides promoted into the library (scripts/promote.mts).
guides.push(...researched);

export function getGuide(slug: string): Guide | undefined {
  return guides.find((g) => g.slug === slug);
}

export function searchGuides(q: string): Guide[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  return guides.filter(
    (g) =>
      g.name.toLowerCase().includes(s) ||
      g.slug.includes(s) ||
      g.website.toLowerCase().includes(s) ||
      g.category.toLowerCase().includes(s),
  );
}
