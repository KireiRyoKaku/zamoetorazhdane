# Google Sheets Column Structure - Registration Data

For calendar events marked `S!`, column K contains the total and the selected
option and price for each participant. These events do not use the standard
early-bird or last-minute pricing.

After the latest update, the Google Sheets will now include the following columns:

## Column Layout:

- **Column A**: Participant Names (all participant names combined)
- **Column B**: Event Name
- **Column C**: Event Date (e.g., "15.01.2025, сряда")
- **Column D**: Email Address
- **Column E**: Number of Participants
- **Column F**: Phone Number
- **Column G**: Source (how they heard about the event)
- **Column H**: Registration Timestamp (ISO format)
- **Column I**: Event Time (e.g., "18:00")
- **Column J**: Reserved
- **Column K**: Final Price to be Paid (with pricing details)

## Price Information Examples:

- 2026 event, 2 participants (early bird): "EARLY BIRD: 36 € (18 € x 2 участника)"
- 2027 event, 2 participants (early bird): "EARLY BIRD: 40 € (20 € x 2 участника)"
- 2027 event, 2 participants (last minute): "LAST MINUTE: 50 € (25 € x 2 участника)"

## Pricing Logic:

- **Events before 2027**: €18 early bird, €21 last minute per participant.
- **Events from 2027**: €20 early bird, €25 last minute per participant.
- **Timing threshold**: Early bird applies more than 72 hours before the event; otherwise, last minute applies.

This enhancement provides administrators with complete financial information for each registration directly in the spreadsheet.

## Promo codes

Create a second tab named `PromoCodes` in the same spreadsheet. Keep the
registration tab first: submissions are appended to the first tab. Put the
header `Code` in cell A1, then one code per row in column A, formatted as
plain text. Remove a row to revoke its code; codes are case-insensitive and
reusable. Use long, randomly generated codes and share each code privately.
Never place codes in calendar descriptions.

The whole spreadsheet must remain private: Google Sheets tabs cannot have
separate sharing permissions. Grant access only to trusted people and the
existing service account. The server alone reads the codes; neither the code
list nor an applied code is included in the booking emails or registration row.

A valid code applies only to events from 1 January 2027 onward and sets the first participant's price to €18 early bird or €21 last
minute. Other participants pay the regular event price. Codes cannot be used for
`S!` custom-option events and are rejected if the promotional price exceeds
the normal price. The final price and the first-participant promotional price
are recorded in column K and both emails. If an early-bird payment is late,
the confirmation email shows the corresponding discounted last-minute total.

Validation attempts are limited per client IP in each server process. Configure
`TRUST_PROXY_HOPS` only when the hosting provider guarantees the specified
number of trusted proxies; otherwise IPs may be spoofed or visitors may share a
limit. The in-memory limit resets on restart and is not shared across instances;
use an additional shared gateway rate limit for reliable production protection.
