# Notification sound fix

Implemented locally; not committed, pushed or deployed. Production preferences, system volume, browser mute settings and alert records were not changed.

The notification centre previously owned an AudioContext and an activation flag, and closed the context when the component unmounted. Navigating between workspace routes could therefore silence alerts despite a saved enabled preference. The new browser-level audio module preserves one context across route remounts and publishes actual running/suspended state to the UI.

Enable alert sounds activates browser playback and saves the account preference. A device activation marker is scoped to restaurant/employee in sessionStorage; after a reload, a subsequent pointer or keyboard gesture can resume previously enabled playback. Browser autoplay restrictions are respected. Muting disables the saved preference and removes that marker. Test sound previews the selected tone and volume without saving preferences or creating an alert. Zero volume and blocked/suspended playback have explicit status messages. The tone lasts 400ms for better audibility.

Only newly observed alert IDs trigger automatic sounds after the initial feed load. Existing unread alerts do not replay. Neither system/browser mute nor physical speaker output can be inferred by this UI.

Validation: 19 targeted tests passed, including shared-context continuity, suspension/resume, zero volume and blocked browser activation. TypeScript, strict lint for both changed audio files and production frontend build passed. Tests use a simulated Web Audio implementation; physical audio playback has not been verified. Existing restaurant-feedback work remains separately uncommitted in the workspace.
