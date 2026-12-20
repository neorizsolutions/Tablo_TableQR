# Private menu image expiry repair

Implemented locally; not committed, pushed or deployed. No production database, image object or bucket policy was modified.

The S3 image service previously returned any saved HTTP URL unchanged, including expired presigned URLs. Filter Coffee's public menu response contained such a stale link and returned HTTP 403; a newer Black Tea link returned HTTP 200.

The service now recognizes virtual-host and path-style URLs belonging to the configured S3 bucket/region, extracts the permanent `images/menu/` object reference, and signs a fresh access URL on each menu read. Existing saved expired links are repaired during reads without a bulk database rewrite. Menu creation and edits normalize these owned URLs before saving, preventing temporary credentials/expiry parameters from being stored again. New uploads already return permanent object references. External hosts, other buckets and unrelated object paths are not re-signed. The same normalization handles deletion references without attempting to delete external URL objects.

Active customer/admin menu queries refresh hourly, and stale queries refresh on window focus, renewing access links on screens left open for long periods. S3 stays private; access URLs remain temporary by design, while permanent references and automatic renewal prevent expiry from becoming a permanently broken image. This cannot repair an image object that was actually deleted, external image host failures, or a disconnected device.

Validation: API and test projects build successfully. Eight new backend test cases cover expired owned links, permanent relative paths, supported S3 URL formats, signing expiry, external host/bucket rejection and unrelated object rejection. They compile but have not executed because Windows Application Control still blocks unsigned .NET test execution. No claim of backend E2E or live repair is made. TypeScript is checked for the menu query renewal changes.

This change is separate from the still-local restaurant-feedback and notification-audio changes. It requires a future backend deployment; the hourly refresh change also requires a frontend deployment.
