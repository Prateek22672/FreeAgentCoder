# Microsoft Store: mechanics, policies and launch playbook (research 6 Dec 2026)

Raw findings from the research helper, kept as delivered. [n] = source list at the end. "Estimate" = inference, "not public" = no official figure found.

**Bottom line:** registration is free; the Store is free signing, trust and update distribution, NOT a discovery engine. Decide account type, the mail/AI privacy position and the Apple/Google trademark exposure before anything else.

## 1. Costs and accounts
- The $19 individual / $99 company fee is waived in the new flow (start at storedeveloper.microsoft.com; other entry points show the old fee) [1][2][3]. No per-submission fee. ~200 markets, ID verification in all markets [4]; nothing India-specific.
- Individual verification: government ID + phone selfie + personal Microsoft account [1][6]. Manual review usually 2–5 business days [6].
- Certification up to 3 business days, then ~15 min to go live [7]. One Electron AI dev: approved within 24 h of resubmitting [26].
- An individual account can NOT be converted to a company account later [6].
- Revenue share: free apps none; non-game apps with their own commerce keep 100%; Microsoft commerce takes 15% (apps) / 12% (games) [7][8]. Third-party payments allowed for non-games (10.8.1) [19].
- Payouts to India supported, $50 minimum [5]. Oct–Nov 2026 threads: some individual devs cannot create payout/tax profiles [30] (does not matter for a free app).

## 2. Ranking and visibility
- 2025: search rebuilt to be intent-aware; updates and ratings used "more diligently for ranking" [9]. 2015: click-through, ratings/reviews, keywords, total downloads; irrelevant keywords hurt [10]. 2016: misleading metadata lowers visibility; your record affects all your apps [11]. Weights, uninstalls, Top-free formula: not public.
- Third party: US Top-free apps' median last update 22 days ago [29] (correlation only).
- AI Hub only in AU, CA, CN, FR, DE, IT, JP, NZ, UK, US: not India [9]. 2025 Store Awards took no nominations [12]. No public featuring route. Microsoft for Startups = Azure credits, no Store featuring [13]. Microsoft's own advice: 2:3 poster (720×1080), 16:9 hero (1920×1080), one unified app, all relevant markets/languages [14].
- Store Ads (Microsoft Advertising, "Promote apps"): minimum and India availability not public; 2023 default bid $2.00, recommended ≥ $1.40 [15]; Superhuman case < $5 per user (vendor) [16]. Estimate $5–20 per install for an indie.
- Partner Center analytics: page views, acquisitions, installs, 90-day funnel, by channel and campaign ID, health/crashes, ratings [17]. Installs not net of uninstalls; acquisitions count signed-in users only. Product-page A/B tests (icon, screenshots) up to 90 days [18]. Ratings/reviews public [20]; no download count on the page (not verified live).

## 3. Policies (Store Policies v7.20, effective 22 Oct 2026) [19]
- **11.16 live generative AI:** disclose in metadata, tick it in Partner Center, in-app report path, act on reports. The only rejection reason for a solo Electron AI app [26]. Fyx has a Report button.
- **10.5.1** privacy-policy URL mandatory: what is collected, use, storage, sharing, user controls.
- **10.5.2** personal info to a third party only after opt-in in the UI, with a way to take it back (mail and screen content sent to cloud models).
- **10.5.3** non-customer personal data: read literally, other people's mail content sent to a model needs their consent. Biggest interpretive worry; mitigate with minimal text, disclosure, explanation in certification notes.
- **10.5.5** health/financial data needs express consent (mail can hold both).
- **Google (outside the Store):** gmail.readonly is a restricted scope; if mail passes "from or through a third-party server", an annual third-party security assessment is required; verification takes weeks [28]. Check the Cloudflare worker path.
- **10.14 / 10.8.3 account type:** a company account is required if a consumer would read the app/publisher name as a business, or if the app needs financial info for its main function (incl. passwords, secret keys, API keys). "Codeloft" + commercial intent are exposed [19][6].
- **10.1.1 / 10.1.3:** unique title, no marketing text; ≤ 7 keywords, none naming other products or prices.
- **11.2** rights to logos and names. Apple marks: "Dynamic Island", "macOS", the Apple logo, "Spotlight" [27]: keep out of listing and screenshots; avoid Apple/Google logos as icon choices.
- **10.2.8** startup changes need consent: startup task, Windows owns on/off [41]; Enabled=false and ask in onboarding; electron-winstore-auto-launch [40].
- Capture hiding: no policy found; disclose screen features under 10.5.2.
- **10.2.2** no remote code changing functionality: turn off the self-updater in the Store build. **10.1.2/10.1.4/10.4.2** complete, responsive, valuable. **10.3** testable: demo mode/account in certification notes (a reviewer can't use your Gmail). **11.1/11.11** PEGI 12 or lower, honest IARC. runFullTrust: 1–2 sentence justification [26].
- Common rejections: default Electron icon, missing privacy URL, "app appears incomplete" [42].

## 4. Launch playbook
- Ratings: number needed not public. ms-windows-store://review/?ProductId=<ID> works from Electron; every star level must go to the Store page, no rewards; Microsoft's sample asks at most every 3 months [21][20].
- Soft launch: Visibility "available but not discoverable" + "Direct link only" (price Free); or promo codes (1,600 per 6 months); or Private audience (only before the first public publish); later a new submission makes it discoverable [22].
- Links: https://apps.microsoft.com/detail/<StoreID>; ms-windows-store://pdp/?ProductId=<12-char ID> (mode=mini dropped Feb 2026) [24]; a campaign ID per channel [14]; web installer/badge "Direct" mode for free MSIX apps only [23].
- Indie reality (self-reported): Indian students' free dictionary app 422 views → 169 installs in 90 days (~40%), no marketing, installs mostly US/UK/FR/PH [31]; $5.99 app with empty keywords: 8 views in 30 days, 0 trials, 27th for its own name [32]; one app 95 impressions, 2 installs in 12 months [37]; AI transcription app "invisible in search", "distribution, not discovery" [33]; game tracker 17–24 installs a month after keyword work [39]; 2M Facebook group members → 3 visits [35]; first 14 days matter most (unverified) [38]. Estimate: tens to low hundreds of installs in 30 days without outside traffic.
- What helped: all 7 keywords filled, own traffic tagged with campaign IDs, captioned screenshots, A/B tests.
- Listing limits [25]: description ≤ 10,000 chars; short description < 270; ≤ 20 feature lines; ≥ 4 screenshots; 7 keywords × 40 chars, 21 words total, no "free"/"best"/brands; trailer ≤ 60 s.
- Hindi / en-IN: extra listing languages allowed [25]; 10.7 needs a localised description per declared language [19]. Estimate: en-US first, en-IN cheaply, Hindi only if the app UI is Hindi.

## 5. Money
- No Store-wide free-to-paid figure. Anecdotes: $10 first month at $2–5 [35]; 3 apps $50 in 6 months; WPF dev: Store ~15% of income after 10 years [36]; $29 Pro (₹899) note app: 5 users, all free, launch day [34]; $5.99 with trial: 0 trials in two weeks [32].
- US top-paid median $4.99; $4.99, $9.99, $0.99 most common [29].
- Subscriptions via Microsoft or a third-party processor (PCI, disclosed, in-app; 10.8.2, 10.8.6) [19], keeping 100% for non-games.
- Estimate: a one-off price = slow long tail, not launch money. Treat the Store as trust and distribution.

## 6. Checklist before any submission
1. Decide account type first (10.14); it cannot be converted.
2. Register at storedeveloper.microsoft.com, finish verification.
3. Reserve the name "Fyx" (held 3 months).
4. Neutral title and listing, no Apple/Google marks; 7 keywords, short description, ≥ 4 captioned screenshots, poster + hero art.
5. Privacy-policy URL matching the real mail, screen, AI and telemetry flows.
6. Generative AI ticked + in metadata; test the report path.
7. Certification notes: demo mode, what each permission does, short runFullTrust reason.
8. Startup task Enabled=false, ask in onboarding; clean uninstall.
9. Self-updater off in the Store build; test the package offline on a clean PC.
10. Honest IARC answers for an AI chat app.
11. Windows App Certification Kit; real icon, PNG tiles.
12. Soft launch direct-link only, campaign IDs on every channel, ask for ratings after repeated use, then go discoverable.

## Top 5 risks
1. Account type (10.14): "Codeloft" + commercial intent could force a company account; a new account loses the name reservation and reviews.
2. Mail + screen content to cloud AI (10.5.2/10.5.3/10.5.5 + Google's assessment); keyboard hook + window hiding + mail reading can look like spyware to a reviewer. Disclose clearly.
3. Trademarks: "Dynamic Island", the macOS look, Apple/Google logos.
4. 11.16 gaps: metadata disclosure, a report path that works, reports answered.
5. Silent flop: zero ratings ≈ zero search traffic; no AI Hub in India; needs own traffic (site, FreeAgentCoder users, videos).

Not verified: a live listing page, the Top-free formula, India-specific delays in the Partner Center UI.

## Sources
[1] learn.microsoft.com/en-us/windows/apps/publish/partner-center/open-a-developer-account · [2] …/publish/whats-new-individual-developer · [3] …/publish/whats-new-company-developer · [4] blogs.windows.com/windowsdeveloper/2025/09/10/free-developer-registration-for-individual-developers-on-microsoft-store/ · [5] learn.microsoft.com/en-us/partner-center/marketplace-offers/payment-thresholds-methods-timeframes · [6] …/windows/apps/publish/prepare-developer-account · [7] …/publish/get-started · [8] …/publish/publish-your-app/why-distribute-through-store · [9] blogs.windows.com/windowsdeveloper/2025/12/18/2025-in-review-how-we-elevated-the-microsoft-store-experience · [10] blogs.windows.com/windowsdeveloper/2015/07/24/changes-to-store-listings-and-search-algorithms · [11] blogs.windows.com/windowsdeveloper/2016/01/15/give-your-apps-more-visibility-six-recommendations-for-2016 · [12] windowscentral.com/software-apps/microsoft-store-awards-2025-lean-heavily-on-ai-and-community-voting-ditched · [13] learn.microsoft.com/en-us/startups/microsoft-for-startups/application · [14] …/publish/attract-customers-and-promote-your-apps · [15] learn.microsoft.com/en-us/answers/questions/2289790 · [16] about.ads.microsoft.com/en/resources/discover/case-studies/superhuman-customer-success-story · [17] learn.microsoft.com/en-us/partner-center/insights/acquisitions-report · [18] …/publish/product-page-experiments · [19] …/publish/store-policies · [20] learn.microsoft.com/en-za/windows/apps/publish/analyze-msi-exe/ratings-reviews-performance · [21] learn.microsoft.com/en-us/windows/uwp/monetize/request-ratings-and-reviews · [22] learn.microsoft.com/windows/apps/publish/beta-testing-and-targeted-distribution · [23] …/distribute-through-store/how-to-use-store-web-installer-for-distribution · [24] …/develop/launch/launch-store-app · [25] …/publish/publish-your-app/msix/add-and-edit-store-listing-info · [26] dev.to/aykankomurcu/publishing-an-electron-ai-app-to-the-microsoft-store-everything-i-got-wrong-3jbb · [27] apple.com/legal/intellectual-property/trademark/appletmlist.html · [28] developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification · [29] storefast.app/guides/microsoft-store-statistics · [30] learn.microsoft.com/en-us/answers/questions/6048311 · [31] elma.sh/blog/microsoft-store-app-launch-169-installs · [32] indiehackers.com/post/i-can-build-an-app-in-12-days-with-ai-i-still-cant-get-anyone-to-find-it-0f27759fe4 · [33] reddit.com/r/SaaS/comments/1qxtmhb · [34] reddit.com/r/indianstartups/comments/1ukfw80 · [35] reddit.com/r/buildinpublic/comments/1tgl404 and reddit.com/r/microsaas/comments/1vn44tc · [36] reddit.com/r/dotnet/comments/1lxf0sk · [37] ivyivoly.substack.com/p/i-built-18-windows-apps-with-ai-revenue · [38] productmanagement.space/blog/shipping-html5-games-microsoft-store · [39] reddit.com/r/sideprojects/comments/1vngk0l · [40] github.com/felixrieseberg/electron-winstore-auto-launch · [41] learn.microsoft.com/en-us/uwp/schemas/appxpackage/uapmanifestschema/element-desktop-startuptask · [42] …/publish/fix-submission-failures
