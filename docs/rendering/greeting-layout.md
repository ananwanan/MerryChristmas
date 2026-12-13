# Greeting layout

All dimensions are computed relative to a 1080-unit short edge and rendered at output scale. Choose 1920×1080, 2560×1440, 3840×2160, 1080×1920, 2160×3840 or 1080×1080. Choosing a layout selects a suggested size which can be overridden.

| Style | Text area | Treatment |
|---|---|---|
| Cinematic Landscape | 40% | Centered title and framed midnight paper |
| Romantic Portrait | 44% | Rose-toned paper below the illustration, right side on wide sheets |
| Minimal Gold | 34% | Borderless, restrained copy and gold headline |
| Winter Story | 51% | Left aligned paragraphs and signature |

The illustration and writing never overlap. The renderer measures actual font widths, respects explicit paragraphs, keeps common English words intact and falls back to Intl.Segmenter grapheme boundaries. When possible it moves a preceding character with a closing Chinese punctuation mark. A bounded shrinking pass fits all blocks including the date and signature. Small type triggers a shortening hint in the editor. A language choice controls the dedication and joining words. User-authored text stays verbatim in all languages.

The project distributes no additional typeface files. Canvas requests installed Georgia, Songti SC, Microsoft YaHei, Noto Serif CJK SC and the browser serif fallback. The system provides the fonts under its own licenses. There are no CDN requests or embedded font licenses to redistribute. Install a licensed CJK font locally on bare systems. Glyph coverage and exact metrics depend on the OS. Compare at the final size on the recipient's device.
