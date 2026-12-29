# QomputeAI brand standard

QomputeAI is the exclusive player-facing brand for artificial intelligence and computing systems in Lunar Passage.

## Mandatory naming

- Introduce the optional seat as **QomputeAI Mission Companion** in every view or document. Use **Mission Companion** only after that full name appears in the same view or document.
- Name onboard and mission computing by purpose: **QomputeAI FlightCore**, **QomputeAI Guidance**, **QomputeAI Diagnostics**, and **QomputeAI SurfaceNav**.
- Use **QomputeAI Mission Network** when a player-facing team-room or realtime computing label is needed.
- Do not apply QomputeAI to ordinary physical hardware such as hatches, seals, pumps, valves, suits, batteries, vehicles, or tools.
- Keep internal stable IDs such as `actor_kind=ai`, `ai.observe`, capability kinds, and code identifiers when renaming would risk compatibility. Map them to QomputeAI labels before display.

## Official visual assets

The canonical brand files are the PNG assets currently supplied by the official QomputeAI website:

- Full lockup: [`art/brand/qompute-lockup-400.png`](../art/brand/qompute-lockup-400.png)
- Mark only: [`art/brand/qompute-mark-512.png`](../art/brand/qompute-mark-512.png)
- Source URLs, dimensions, retrieval date, and exact hashes: [`art/brand/SOURCE.md`](../art/brand/SOURCE.md)

The earlier hand-drawn orbital-Q/wordmark was temporary and is not a QomputeAI brand asset. Do not restore or reuse it.

- Use the full official lockup for the prominent first-brand appearance. The official mark may stand alone when adjacent text already identifies the QomputeAI system or after the full lockup appears in the same view.
- Preserve the supplied proportions and transparency. Do not redraw, trace, recolor, crop, rotate, stretch, outline, add effects, or combine either asset into a partner logo.
- Keep clear space at least equal to the mark's inner aperture on every side.
- Use only the supplied official PNG treatments. Do not synthesize light, dark, one-color, or partner-branded variants.
- Do not imply NASA, partner, QiChat, or WebMCP endorsement through placement or co-branding.

## Accessibility

- Spell the accessible name exactly **QomputeAI** and pronounce it “compute A-I,” with A and I spoken as letters.
- Full-lockup alt text when the image is the only accessible brand name: **“Official QomputeAI logo, pronounced compute A-I.”**
- Mark-only alt text when the mark conveys identity by itself: **“Official QomputeAI mark.”** Use empty alt text when adjacent visible text already supplies the name, so assistive technology does not read the embedded visual text redundantly.
- Include the branded system and its purpose in meaningful visual descriptions, for example: **“QomputeAI Diagnostics panel showing an airlock leak forecast.”**
- Never encode QomputeAI identity only by color, animation, or the mark's shape.

## Technical attribution

QiChat and WebMCP are internal adapter/transport attribution, not the game’s AI brand. Approved wording includes:

- “QomputeAI Mission Companion can be powered by or connected through the QiChat adapter.”
- “Connected through the QiChat/WebMCP adapter.”

Keep adapter attribution in settings, connection consent, privacy, or technical documentation. Do not title the seat, dialogue, proposal, error, screenshot, or marketing copy as QiChat.

## Forbidden player-facing labels

Do not use a bare “AI teammate,” “AI assistant,” “flight computer,” or “guidance computer.” Do not label generated dialogue simply “AI,” and do not present QiChat or WebMCP as the product-facing companion. Use the applicable QomputeAI name instead.

Run `python3 scripts/check-branding.py` before committing authored product-content changes.
