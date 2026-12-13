# Personalization

The public example is a complete v1 document. Copy it before editing. The same schema checks JSON imports, persisted data and the optional private build input. The limit is 16 KiB of UTF-8. A v0 object may omit keys, which are filled from the example. Unknown versions, unsupported fields, invalid dates, non-finite numbers, invalid colors, unpaired surrogates and missing required fields fail closed. The only nested structure is a three-element array of flat gifts. Signature and order are optional on each gift.

| Field | Bound |
|---|---|
| recipient / sender / pet | 32 / 32 / 24 UTF-16 units |
| title / subtitle / signature | 64 / 96 / 48 |
| body / ending | 360 in at most 12 lines / 200 in at most 5 lines |
| name / date | 24 / empty or YYYY-MM-DD |
| snow | 0 through 1 |
| gift order | 0 for free access or 1 through 3. Equal orders can open together. |

## State and lifecycle

Application owns one Personalization instance. It starts with the example, then the private bundle when available, then a valid browser save. Capture sessions skip reading the browser save. Personalize takes a structured clone. Import and Defaults replace only the draft. A monotonically increasing edit token drops stale async imports. Cancel and Escape discard edits. Apply validates and updates the current experience. Save & apply also writes the versioned key. If storage fails the current session still works. Clear local data resets this browser's letter and the mapped preferences after confirmation.

## Scene and interaction

Selecting a scene in the editor sets the bulb and ornament palettes and snow defaults. Independent changes made afterwards take precedence. On load or apply the explicit document fields and the theme's lighting and light intensity map to Settings. Audio preferences set bus mutes and never grant autoplay. Later manual settings take precedence until the next application or reload of a saved card. Changing the regular decoration preset reunifies both palettes. Palette changes invalidate the decoration cache, leaving the tree model, camera, audio engine and character intact.

The existing pick and keyboard paths both call Application.toggleGift. IDs gift-2, gift-3 and gift-4 own the three letters. Other pickable boxes share the first message. Lower positive orders must have opened once since the last apply. Existing gift animation and audio events only run for accepted interactions.

CinematicControls derives the opening, gift and finale from absolute film time at 0–9, 68–76 and 82–90 seconds. The last four lines reveal at 1.4-second intervals. Seeking changes opacity and content without scheduling callbacks or audio. Reduced motion shows the current phase immediately. The director and seven-chapter clock retain ownership of the camera and transport.
