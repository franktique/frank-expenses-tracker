# Feature Specification: Business Income Projections (what-if)

**Feature Branch**: `franktique/feat/bussines-projections`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "quieor añadir una fucnioaldaid en al cual yo pueda colocar un target de un dinero quen quiera ganar emnsualmente y me subdivida a nidevl de semanas, dias, horas, y co una seccionde. dividir por utilple flujos para reclcular esas metricas..de modo que si divido por dos gflujos me aparezca semanal y diario yb por hora dividido prm flujo. esta orientado a planears escenarios what if para negocios y aganancias"

## Clarifications

### Session 2026-12-15

- Q: Can a scenario be saved while an input is invalid or the percentages do not add up to 100%? → A: No. Saving is blocked, with the reason shown, until every input is valid and the percentages add up to 100% (±0,01%). Warnings (duplicate stream names, a stream at 0%) do not block saving. The server applies the same validation. A valid target is a whole number of pesos greater than 0 and no greater than 1.000.000.000.000 (un billón); larger values are rejected, not capped.
- Q: Which calendar values can a stream's own work calendar override? → A: Only working days per week and hours per day, both together behind a single switch. Weeks per month always comes from the scenario, so a stream's weekly amount never depends on its calendar.
- Q: What percentages are assigned when switching from equal to percentage split, adding a stream in percentage mode, or switching back to equal? → A: Switching to percentage pre-fills equal shares with two decimals, and the last stream takes the remainder (33,33 / 33,33 / 33,34). A stream added in percentage mode starts at 0% and the total is flagged as incomplete. Switching back to equal discards the percentages; switching to percentage again pre-fills them anew.
- Q: When some streams have their own calendar, what do the totals row's daily and hourly amounts mean? → A: The target divided by the scenario's shared calendar, always. Per-stream calendars change only that stream's row. Comparisons of daily and hourly amounts between scenarios use these totals-row values.
- Q: How many scenarios can be compared at once, against which one, and how is the difference shown? → A: 2 to 4 saved scenarios. The reference is the first one selected by default and can be changed with an explicit selector. Each period shows the difference in pesos and in percentage. Streams are listed per scenario, without matching them across scenarios. Only the saved version is compared, never unsaved edits.
- Q: What happens when the same scenario is saved (or renamed) from two devices or tabs after both opened it? → A: The save is rejected when the scenario changed since it was opened; nothing is overwritten silently. A notice offers "Guardar como copia" (a new scenario with my changes, named with the same rule as duplicating) or "Recargar" (discard my changes, after a confirmation, and show the saved version). If the scenario was deleted elsewhere, the notice says so and offers to save it as a new scenario. There is no "Sobrescribir" option.
- Q: Which number formats does the user type? → A: Colombian format. Target: digits with optional dot thousands separators in valid groups of three (10.000.000 or 10000000); "$" and spaces are ignored; a comma, a badly grouped dot ("1.5", "10.000.00") or US format ("10,000,000") is an inline error, never reinterpreted. Calendar and percentage fields never carry thousands, so both comma and dot are accepted as decimal mark (4,33 = 4.33). A valid value is reformatted on leaving the field; an invalid one is left as typed.
- Q: Do working days per week and hours per day accept decimals? → A: Yes, like weeks per month: up to two decimals (5,5 days, 7,5 hours), also in a stream's own calendar. More than two decimals is an error, never rounded (4,333 weeks fails). Ranges are inclusive: weeks 1–5, days 1–7, hours 1–24. Saved values reopen with the same decimals.
- Q: How does the comparison of up to four scenarios look on a phone? → A: Below 768 px wide, one card per scenario stacked vertically, with no horizontal scrolling. The reference card comes first, labeled "Referencia" instead of showing differences. Every other card shows the target and the totals-row monthly, weekly, daily and hourly amounts with the difference in pesos and percentage. Each scenario's streams are collapsed and can be expanded inside its card. The reference selector is available on the phone too. From 768 px up, scenarios are shown side by side.
- Q: What name does a duplicated scenario (or a "Guardar como copia") get? → A: "<nombre> (copia)", with no numbering (duplicate scenario names are allowed and the list shows dates); duplicating a copy gives "<nombre> (copia) (copia)". The suffix counts toward the 100-character limit: when it does not fit, the base name is cut and the suffix kept whole. "Guardar como copia" uses the locally edited name, not the saved one. Saving a scenario deleted elsewhere as a new scenario keeps its name without a suffix.
- Q: What do the stream rows show while the percentages do not add up to 100%? → A: Each stream keeps showing its amounts from its own percentage, and a "Reparto incompleto" notice next to the streams shows the missing or excess percentage; the totals row still shows the target. Only saving is blocked. A total within 100% ± 0,01% (99,99 to 100,01) counts as complete and shows no notice. A stream whose percentage is invalid or empty shows no amounts in its row; a stream whose own calendar is invalid hides only its daily and hourly amounts.
- Q: Which values does a stream's percentage accept? → A: 0 to 100 inclusive, up to two decimals. Empty, negative, above 100 or more than two decimals is an inline error, never rounded. 0% is valid and only raises the existing warning.
- Q: Which rules apply to scenario and stream names? → A: Both are required: leading and trailing spaces are removed and the trimmed value is what is saved; an empty result is invalid. Maximum 100 characters for a scenario and 60 for a stream, counted as characters the user sees. An empty or too-long name is an invalid input that blocks saving, also on rename and also on the server. Duplicate stream names are detected after trimming and ignoring case ("Flujo 1" and "flujo 1 " are duplicates).
- Q: What does a new projection start with, and can the last stream be removed? → A: Empty target, default calendar (4 × 5 × 8), equal split and one stream named "Flujo 1". The empty target shows "—" in the amounts and no error until the field is touched; saving is blocked with "Ingresa la meta". A new stream is named "Flujo N" with the smallest N not used by another stream. Removing is disabled while only one stream remains.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Break a monthly income target into weeks, days and hours (Priority: P1)

The user enters how much money they want to earn in a month. The system immediately shows how much that target means per week, per working day and per working hour, based on a work calendar (weeks per month, working days per week, working hours per day) that the user can adjust.

**Why this priority**: This is the core of the feature. With only this story the user already turns an abstract monthly goal into concrete weekly, daily and hourly targets.

**Independent Test**: Enter a monthly target of 10.000.000 with 4 weeks, 5 working days and 8 hours per day, and check that the view shows 2.500.000 per week, 500.000 per day and 62.500 per hour.

**Acceptance Scenarios**:

1. **Given** a new projection (empty target showing "—", default calendar, one stream "Flujo 1"), **When** the user enters a monthly target of 10.000.000 with the default calendar, **Then** the weekly, daily and hourly amounts are shown and recalculated without saving or reloading.
2. **Given** a projection with a target, **When** the user changes working days per week from 5 to 6, **Then** the daily and hourly amounts decrease accordingly and the weekly amount stays the same.
3. **Given** a projection, **When** the user changes hours per day, **Then** only the hourly amount changes.
4. **Given** the user enters a zero, negative or non-numeric target or calendar value, **When** the value is validated, **Then** an inline Spanish error message is shown and no breakdown is calculated from the invalid value.

---

### User Story 2 - Split the target across multiple income streams (Priority: P1)

The user adds two or more income streams (for example "Consultoría" and "Tienda online") and decides how the monthly target is shared among them. For each stream the system shows its own monthly, weekly, daily and hourly amounts. By default the target is split equally; the user can instead assign each stream a percentage of the target.

**Why this priority**: The user explicitly asked that dividing by two streams shows weekly, daily and hourly amounts per stream. It is what turns the calculator into a business planning tool.

**Independent Test**: With a monthly target of 10.000.000 and the default calendar, add two streams with equal split and check each shows 5.000.000 monthly, 1.250.000 weekly, 250.000 daily and 31.250 hourly.

**Acceptance Scenarios**:

1. **Given** a projection with a target of 10.000.000, **When** the user adds a second stream with equal split, **Then** each stream shows half of every metric and the totals row still equals the overall target.
2. **Given** two streams, **When** the user sets percentages 70% and 30%, **Then** each stream's monthly, weekly, daily and hourly amounts reflect its share.
3. **Given** percentages that do not add up to 100%, **When** the user edits them, **Then** each stream keeps showing its amounts from its own percentage, a "Reparto incompleto" notice shows how much is missing or exceeding, and saving stays blocked until the total is 100% (± 0,01%).
4. **Given** several streams, **When** the user removes one, **Then** the remaining streams are recalculated (equal split redistributes automatically; percentage split flags the missing share).
5. **Given** a stream, **When** the user renames it, **Then** the new name is shown everywhere in the projection.
6. **Given** three streams in equal split, **When** the user switches to percentage split, **Then** the percentages are pre-filled as 33,33 / 33,33 / 33,34.
7. **Given** a percentage split, **When** the user adds a stream, **Then** it starts at 0% and the total is flagged as incomplete; **When** the user switches back to equal split, **Then** the percentages are discarded.
8. **Given** streams "Flujo 1" and "Flujo 3", **When** the user adds a stream, **Then** it is named "Flujo 2"; **Given** a single stream, **Then** its remove action is disabled.

---

### User Story 3 - Save and compare what-if scenarios (Priority: P2)

The user saves a projection as a named scenario (for example "Meta conservadora", "Meta agresiva"), can reopen it later, duplicate it to try variations, delete it, and compare two to four saved scenarios side by side to see the differences in target, streams and per-period amounts.

**Why this priority**: The feature is oriented to what-if planning for businesses. Saving and comparing scenarios is what makes the what-if exercise possible, but the calculation itself (P1) delivers value first.

**Independent Test**: Create a scenario, save it, duplicate it, change the target in the copy, and open the comparison view to see both scenarios' monthly, weekly, daily and hourly amounts side by side with the difference between them.

**Acceptance Scenarios**:

1. **Given** a projection being edited, **When** the user saves it with a name, **Then** it appears in the scenario list and reopening it shows the same target, calendar and streams.
2. **Given** a saved scenario, **When** the user duplicates it, **Then** a new independent scenario with the same values named "<nombre> (copia)" is created; editing the copy does not change the original.
3. **Given** a saved scenario, **When** the user deletes it and confirms, **Then** it disappears from the list.
4. **Given** two to four saved scenarios, **When** the user selects them for comparison, **Then** their saved totals and per-period amounts are shown side by side with the difference in the target and totals-row amounts, in pesos and in percentage, against the reference scenario (the first selected by default, changeable with a selector).
5. **Given** a scenario with unsaved changes, **When** the user tries to leave it, **Then** the system warns that changes will be lost.
6. **Given** a projection with an invalid input (including an empty target, or an empty or too-long scenario or stream name) or percentages that do not add up to 100%, **When** the user tries to save, **Then** saving is blocked and the reason is shown; duplicate stream names or a stream at 0% alone do not block it.
7. **Given** a scenario opened on two devices and saved from the first, **When** the user saves or renames it from the second, **Then** nothing is overwritten and the notice offers "Guardar como copia" or "Recargar" (with confirmation before discarding the changes).
8. **Given** a scenario deleted on another device, **When** the user saves it, **Then** the system says it no longer exists and offers to save it as a new scenario.
9. **Given** a phone screen (under 768 px) and three scenarios selected for comparison, **When** the comparison opens, **Then** each scenario is a stacked card, the reference card is first and labeled "Referencia", the others show differences in pesos and percentage, streams are collapsed, and there is no horizontal scrolling.

---

### User Story 4 - Per-stream work calendar (Priority: P3)

Each stream can optionally override the shared work calendar (for example a stream that only runs 3 days a week, 4 hours a day), so that its daily and hourly amounts reflect the time actually dedicated to it.

**Why this priority**: Useful for realistic business planning, but the shared calendar already covers the main request.

**Independent Test**: With two streams at 50% of 10.000.000, give one stream 3 days × 4 hours and check its daily amount is 5.000.000 / (4 × 3) and its hourly amount is that divided by 4, while the other stream keeps the shared calendar and the totals row keeps 500.000 per day and 62.500 per hour.

**Acceptance Scenarios**:

1. **Given** a stream using the shared calendar, **When** the user enables a custom calendar for it, **Then** only that stream's daily and hourly amounts change.
2. **Given** a stream with a custom calendar, **When** the user switches it back to the shared calendar, **Then** its values return to those of the shared calendar.
3. **Given** a stream with a custom calendar, **When** the amounts are recalculated, **Then** that stream's weekly amount and the totals row are unchanged.

---

### Edge Cases

- Target of zero, negative, with cents, or above 1.000.000.000.000 pesos (un billón): rejected with an inline message, never capped or rounded.
- Working days per week outside 1–7, hours per day outside 1–24, weeks per month outside 1–5 (inclusive): rejected with a clear message. Decimals up to two are accepted in all three (5,5 days, 7,5 hours); more than two decimals is rejected, not rounded.
- Target typed as "1.5", "10.000.00", "10,000,000" or with a comma: rejected inline, never reinterpreted. Calendar and percentage values accept either "4,33" or "4.33".
- Same scenario saved or renamed from two devices: the later save is rejected with "Guardar como copia" / "Recargar"; a scenario deleted elsewhere can be saved as new.
- Amounts that do not divide evenly: displayed rounded half-up to whole pesos (rounding only when displayed); the totals row is computed from the target, not by adding the rounded stream rows, so the displayed stream amounts may differ from it by rounding. Comparison differences are computed from unrounded values and rounded only for display (pesos whole, percentage two decimals).
- A projection with only one stream behaves the same as no split (100% to that stream).
- Percentages: 0 to 100 inclusive with up to two decimals (33,33% accepted); empty, negative, above 100 or with more decimals is an inline error, never rounded. The total counts as complete from 99,99% to 100,01%; outside that, stream amounts stay visible and a "Reparto incompleto" notice shows the gap.
- Maximum number of streams per scenario: 20; adding more is blocked with a message. Minimum 1: removing the last stream is disabled.
- Scenario or stream name empty after trimming spaces, or longer than 100 (scenario) / 60 (stream) characters: inline error that blocks saving and renaming.
- Duplicating a scenario whose name is near 100 characters: the base name is cut so " (copia)" fits whole.
- Duplicate stream names inside one scenario (compared after trimming and ignoring case) are allowed but flagged.
- Duplicate scenario names: allowed, the list shows creation/update date to tell them apart.
- Selecting a fifth scenario for comparison is blocked with a message.
- Session expired while saving: the user is sent to login and the unsaved change is reported as not saved.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Users MUST be able to enter a monthly income target amount in Colombian pesos.
- **FR-002**: The system MUST compute the weekly, daily and hourly amounts of the target from a work calendar made of weeks per month, working days per week and working hours per day.
- **FR-003**: The work calendar MUST default to 4 weeks per month, 5 working days per week and 8 hours per day, and each value MUST be editable by the user. Each value accepts up to two decimals within inclusive ranges (weeks 1–5, days 1–7, hours 1–24), also in a stream's own calendar; more decimals MUST be rejected, not rounded.
- **FR-004**: All amounts MUST recalculate immediately as the user edits any input, without a save step.
- **FR-005**: Users MUST be able to add, rename and remove income streams within a projection (1 to 20 streams; removing is disabled while only one remains). A new projection MUST start with an empty target, the default calendar, equal split and one stream "Flujo 1"; a new stream MUST be named "Flujo N" with the smallest N not used by another stream.
- **FR-006**: Users MUST be able to choose how the target is split among streams: equal split (default) or a percentage per stream.
- **FR-007**: For each stream the system MUST show its monthly, weekly, daily and hourly amounts.
- **FR-008**: The system MUST show a totals row whose monthly amount equals the target and whose weekly, daily and hourly amounts always use the shared calendar, and MUST flag with a "Reparto incompleto" notice when the percentage split falls outside 100% ± 0,01%, showing the missing or excess percentage, while each stream keeps showing the amounts from its own percentage.
- **FR-009**: Users MUST be able to give a stream its own working days per week and hours per day, switched on and off together, overriding the shared calendar for that stream's daily and hourly amounts only. Weeks per month always comes from the scenario.
- **FR-009a**: When the user switches from equal to percentage split, the system MUST pre-fill equal percentages with two decimals, giving the remainder to the last stream; a stream added in percentage mode MUST start at 0%; switching back to equal split MUST discard the percentages.
- **FR-009b**: A stream's percentage MUST be between 0 and 100 inclusive with up to two decimals; empty, negative, above 100 or more decimals MUST be an inline error, never rounded. A stream with an invalid percentage shows no amounts; a stream with an invalid own calendar hides only its daily and hourly amounts.
- **FR-010**: Users MUST be able to save a projection as a named scenario, and to list, reopen, rename, duplicate and delete saved scenarios. A duplicate MUST be named "<nombre> (copia)", cutting the base name when needed so the result fits in 100 characters.
- **FR-010b**: Scenario names (max 100 characters) and stream names (max 60 characters) MUST be required; spaces at both ends are removed and the trimmed value is saved; an empty or too-long name is an invalid input under FR-010a, on save and on rename.
- **FR-010a**: Saving MUST be blocked, with the reason shown, while any input is invalid or the percentages do not add up to 100% (±0,01%); warnings (duplicate stream names, a stream at 0%) MUST NOT block saving. The server MUST reject an invalid scenario with the same rules.
- **FR-011**: Saved scenarios MUST persist across sessions and devices of the same user.
- **FR-012**: Users MUST be able to compare two to four saved scenarios side by side (saved versions only, not unsaved edits), showing for each the target, the totals-row per-period amounts and its own streams' amounts (streams are not matched across scenarios), plus the difference in the target and totals-row amounts (not per stream), in pesos and in percentage, against a reference scenario: the first selected by default, changeable with a selector.
- **FR-013**: The target MUST be a whole number of pesos greater than 0 and no greater than 1.000.000.000.000. The system MUST validate inputs and show Spanish error messages inline next to the field; invalid inputs MUST NOT produce calculated values.
- **FR-014**: Amounts MUST be displayed in Colombian peso format (thousands separators, no decimals); percentages with up to two decimals.
- **FR-014a**: The target MUST be typed as digits with optional dot thousands separators in valid groups of three; "$" and spaces are ignored; a comma, a badly grouped dot or US format MUST be an inline error, never reinterpreted. Calendar and percentage fields MUST accept both comma and dot as decimal mark. A valid value is reformatted on leaving the field; an invalid one is left as typed. An empty target that was never touched shows "—" in the amounts without an error; saving is blocked with "Ingresa la meta".
- **FR-015**: The system MUST warn the user before leaving a scenario with unsaved changes.
- **FR-015a**: Saving or renaming a scenario that changed since it was opened, or since the list showing it was loaded when renaming from the list (for example from another device), MUST be rejected without overwriting it; the user MUST be offered "Guardar como copia" (new scenario with the local changes, named "<nombre local> (copia)") or "Recargar" (discard local changes after confirmation). Saving a scenario deleted elsewhere MUST say so and offer to save it as a new scenario, keeping its name without a suffix.
- **FR-016**: The feature MUST be reachable from the app's main navigation, alongside the other simulators, and only by authenticated users.
- **FR-017**: The feature MUST be usable on desktop and phone screen sizes.
- **FR-017a**: Below 768 px wide, the comparison MUST show one stacked card per scenario with no horizontal scrolling: the reference first, labeled "Referencia" without differences; the others with the target and totals-row per-period amounts plus differences in pesos and percentage; each scenario's streams collapsed and expandable. The reference selector MUST be available on the phone. From 768 px up, scenarios are shown side by side.

### Key Entities

- **Projection Scenario**: a named what-if plan. Attributes: name (required, trimmed, max 100 characters), monthly target amount, shared work calendar, split mode (equal or percentage), creation and update dates. Has one or more income streams.
- **Work Calendar**: weeks per month, working days per week, working hours per day. Belongs to a scenario (shared). A stream can override only working days per week and hours per day, both together.
- **Income Stream**: a source of income inside a scenario. Attributes: name (required, trimmed, max 60 characters), share percentage (only when split mode is percentage), optional own working days per week and hours per day (both or neither), display order.
- **Period Breakdown** (derived, not stored): monthly, weekly, daily and hourly amounts for the scenario total and for each stream.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can enter a target and see its weekly, daily and hourly breakdown in under 30 seconds from opening the feature.
- **SC-002**: Changing any input updates every displayed amount in under half a second, with no page reload.
- **SC-003**: A user can split a target across two streams and read each stream's weekly, daily and hourly amount in under 1 minute.
- **SC-004**: 100% of calculated amounts match the reference formulas (target ÷ weeks, ÷ days, ÷ hours, × stream share) within 1 peso of rounding.
- **SC-005**: A saved scenario reopened in a new session shows exactly the same inputs and amounts as when it was saved.
- **SC-006**: A user can compare two saved scenarios and identify which one requires the higher hourly amount (totals row, shared calendar) in under 1 minute.

## Assumptions

- Single-user app: scenarios belong to the logged-in session owner; there is no sharing between users.
- Currency is Colombian pesos only; no currency conversion.
- The target is a gross income goal (revenue); costs, taxes and margins are out of scope for this version.
- "Weeks per month" defaults to 4 as a simple planning convention; users who prefer 4,33 can type it (up to two decimals, as in every calendar value).
- Projections are independent of budgets, periods, funds and actual incomes recorded in the app; they do not read or modify them.
- Scenarios are not tied to a calendar month; they are reusable plans.
- UI copy is in Spanish, consistent with the rest of the application.
