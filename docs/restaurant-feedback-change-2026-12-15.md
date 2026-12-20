# Restaurant feedback replaces waiter leaderboards

Implemented locally at the user's request. No deployment, production database writes, firewall changes, commit or push was performed for this change.

- Remove the Waiter Performance navigation link, staff-page leaderboard and dedicated performance rendering. Old `/staff?tab=performance` links display ordinary staff management.
- Retire public individual-waiter submissions with HTTP 410. Exclude the leaderboard controller from routing. Preserve historical waiter rating records and legacy implementation for data retention; it is no longer part of the active customer/staff UI.
- Offer optional restaurant feedback after a dining bill has a served order. The form appears in the QR ordering view, the Help & bill drawer before Request Bill, and the closed/settled bill view. Bill requests and payment do not depend on submitting feedback.
- Collect integer 1–5 overall, food, restaurant service and ambience ratings, plus an optional 500-character comment. No waiter attribution or employee ranking.
- Authenticate submissions through the existing table QR customer-session endpoint. The server derives restaurant, table, party and bill from that session rather than accepting those identifiers from the form.
- Store one `QrDineIn` feedback record per bill in existing `CustomerFeedbacks`. A transaction and physical-table row lock serialize submissions from joined devices. Reject invalid scores, missing served food, wrong table/party and duplicate ratings.
- Integrate with CRM Guest Feedback through restaurant-scoped Admin/Owner list and review endpoints. Reviews change only status/manager notes, not customer scores. Show the average of the returned recent feedback (up to 200 records) rather than the former hardcoded 4.8.

No schema migration is required. This is internal restaurant feedback, not Google/Swiggy/Zomato review publication. General CRM customer/loyalty backend gaps remain outside this change.

Validation: 17 targeted frontend tests passed; frontend production build passed; backend and test-project build passed. New backend tests cover served-order eligibility, tenant/table isolation, score validation, duplicate prevention, absence of waiter records and manager review isolation. They compile but have not executed because the existing Windows Application Control block remains unresolved. No end-to-end pass is claimed. Existing `any` types in the touched legacy route/hook files still prevent strict semantic lint of those complete files; the new feedback component passes lint.
