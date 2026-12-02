# VOC-Engine Premium launch direction

## Initial pricing
- Premium: NGN 1,800 per 30-day entitlement.
- Free: 5 successful generation jobs per UTC day.
- Premium: 50 successful generation jobs per UTC day.
- Failed jobs should not consume allowance.
- Renewal is manual unless a separately reviewed recurring-billing flow is introduced.

The price change must also be applied to the Paystack billing branch/migration and server-side amount validation before live checkout is enabled. Updating the UI price alone does not change the amount charged.

## Free vs Premium positioning
The public comparison page explains the two tiers and clearly labels Premium checkout as unavailable until billing is deployed and tested. Do not advertise unshipped benefits as currently available.

Suggested Premium roadmap, in priority order:
1. Higher generation allowance (existing entitlement concept).
2. Longer arrangements and expanded render/export options, with server-side plan checks.
3. More saved project capacity and reusable arrangement presets.
4. Advanced mixer tools: per-track effects, automation, stem export.
5. Faster job queue only when the worker infrastructure supports a real priority lane.
6. Creator analytics and marketplace seller tools as a separate product surface.

## BandLab integration decision
Do not integrate BandLab's private/undocumented API. Current public research found no official public developer API or SDK, and third-party reverse-engineering reports warn that private endpoints can break and may conflict with BandLab's terms. A safer option is to build VOC's own multitrack studio around the existing arrangement, Soundfont/DrumMachine playback, mixer, WAV/MIDI/JSON export, and audio-rendering stack. A BandLab hand-off link can be considered only if permitted by BandLab's official embedding/sharing terms.

## Creator marketplace concept
Treat this as a later, opt-in marketplace rather than a replacement for beat generation:
- Sellers upload finished beats and stems they own or are licensed to sell.
- Buyers receive a clear licence (personal use, commercial use, exclusive rights).
- Seller verification, copyright declarations, takedown process, refunds/disputes, and fraud controls.
- Platform commission disclosed before listing and purchase.
- Secure delivery with signed URLs; never expose private storage paths.
- Marketplace payouts require separate payment-provider approval and seller onboarding.

## Launch safeguards
- Aggregate public stats only; never expose account emails or profile identifiers.
- Promotion popups should be dismissible, frequency-capped, and respect reduced-motion settings.
- No checkout button should imply payment is available until the live billing integration passes end-to-end tests.
