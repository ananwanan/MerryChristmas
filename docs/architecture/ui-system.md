# Winter interface

The shell is semantic HTML with scene-scoped rules in `src/ui/experience.css`. Winter uses midnight glass (#081222), champagne (#d8b77a), ivory (#f5e9d5), winter blue hover and pine selection. The title uses local Georgia with a serif fallback. Controls use system fonts. The fullscreen corners are inline SVG drawn for this project. No remote fonts, icon kits or new media licenses are required.

Desktop actions occupy the edges. Narrow windows split controls into rows and anchor settings above the bottom safe area. A native modal dialog handles Help focus and Escape. Settings and Sound are nonmodal disclosures. Escape closes the current panel before leaving the underlying mode. Input fields retain keyboard editing. The timeline keeps chapter text and accessible time values.

Atmosphere and photo fields forward input to the canonical named settings controls. The version 1 settings validator defaults the optional reducedMotion boolean to false. System reduction takes priority. The only separate storage value is the dismissible welcome flag, recognized only as the string 1. Storage failure leaves in-memory controls working. Sound stays in AudioControls with the existing gesture gate and bus validation.

Initial feedback waits for an actual rendered canvas. Renderer failures use the existing retry action. Audio loading and unavailable files are reported in Sound. Temporary notifications expire. No progress percentage is estimated.
