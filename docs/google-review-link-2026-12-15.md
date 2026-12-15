# Per-restaurant Google review link

Implemented locally at the user's request. Not committed, pushed or deployed; no production settings, database records or Google reviews were changed.

Restaurant Settings → profile now includes **Google review link**. Administrators/owners use the existing tenant-scoped profile API to save the link. Blank removes it; omitted values preserve it. Existing unsaved-change protection and Save/Discard controls apply. Backend and frontend validate HTTPS links against known Google review/Maps hosts, rejecting lookalike hosts, credentials, non-default ports and control characters. Validation does not verify that a business actually owns the linked Google listing.

The authenticated QR visit review response returns only its restaurant's configured link. The customer bill component shows **Review us on Google** when a valid link is configured and a bill exists, for both pending and settled bills. It opens a new tab with `noopener noreferrer`. It is independent of internal feedback, star selection and payment, and is not restricted to customers giving positive internal ratings. No external review is posted automatically; customers complete Google's review flow themselves. No Google API key, OAuth connection or review synchronization is implemented.

## Required database migration

`20261215130000_AddGoogleReviewUrl` adds nullable `Restaurants.GoogleReviewUrl` (`varchar(2048)`). The entity, settings contracts and EF snapshot include the column. Existing restaurants have no configured link by default. Apply this additive migration **before starting the new API build**, with the established production backup and guarded schema checks. The known preceding production migration is `20261215120000_AddRestaurantFeedbackStore`. The application queries this column in settings, restaurant reads and customer review; deploying code without the migration would break these reads.

Validation: 26 targeted frontend tests passed, covering settings save/removal/invalid input and bill-button visibility/security. Backend and test-project builds passed. New backend tests cover accepted/rejected URLs, independent restaurant settings and link removal. Backend tests remain compiled but unexecuted because Windows Application Control blocks unsigned .NET test execution; no security control was bypassed. Frontend production build passed; final TypeScript and lint checks cover the changed components/helper.
