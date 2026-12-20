# User-provided notification tones

Release prepared from the two MP3s supplied by the user. Order ringtone is the trimmed 4.49-second clip; School bell is the 8.72-second clip. The original synthesized Bell remains an option. Audio assets are served from Tablo and copied byte-for-byte into the frontend production build.

The stored `chime` value now plays Order ringtone, preserving existing defaults/preferences. The new `school-bell` value is accepted by backend model validation. Deploy the backend before the frontend exposes this value. No database migration is required and existing preferences are not changed by deployment.

Shared browser activation, volume, Test sound, no-overlap playback, mute/zero-volume cancellation and retry after download failure are retained. Both files are cached/decoded separately per page. Switching tones stops a playing clip before previewing the other.

Validation: 31 targeted frontend tests passed. TypeScript, strict lint of changed production components and frontend production build passed. Both MP3 files decode successfully with FFmpeg; their packaged copies match the supplied source files. Backend and test-project builds passed. Backend test execution remains blocked by Windows Application Control; physical speaker output is not claimed verified.

The user authorized deployment of these sounds. A new temporary production SSH window is required for the backend validation update because the previous rule was removed. Prepared deployment evidence is under `tmp/notification-tones-release-20261215/`; do not publish frontend before backend or claim deployment until verification and cleanup finish.
