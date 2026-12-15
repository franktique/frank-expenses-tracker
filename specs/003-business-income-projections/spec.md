# Feature Specification: Business Income Projections (what-if)

**Feature Branch**: `franktique/feat/bussines-projections`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "quieor añadir una fucnioaldaid en al cual yo pueda colocar un target de un dinero quen quiera ganar emnsualmente y me subdivida a nidevl de semanas, dias, horas, y co una seccionde. dividir por utilple flujos para reclcular esas metricas..de modo que si divido por dos gflujos me aparezca semanal y diario yb por hora dividido prm flujo. esta orientado a planears escenarios what if para negocios y aganancias"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Break a monthly income target into weeks, days and hours (Priority: P1)

The user enters how much money they want to earn in a month. The system immediately shows how much that target means per week, per working day and per working hour, based on a work calendar (weeks per month, working days per week, working hours per day) that the user can adjust.

**Why this priority**: This is the core of the feature. With only this story the user already turns an abstract monthly goal into concrete weekly, daily and hourly targets.

**Independent Test**: Enter a monthly target of 10.000.000 with 4 weeks, 5 working days and 8 hours per day, and check that the view shows 2.500.000 per week, 500.000 per day and 62.500 per hour.

**Acceptance Scenarios**:

1. **Given** an empty projection, **When** the user enters a monthly target of 10.000.000 with the default calendar, **Then** the weekly, daily and hourly amounts are shown and recalculated without saving or reloading.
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
3. **Given** percentages that do not add up to 100%, **When** the user edits them, **Then** the system shows how much is missing or exceeding and does not present the per-stream split as valid until the total is 100%.
4. **Given** several streams, **When** the user removes one, **Then** the remaining streams are recalculated (equal split redistributes automatically; percentage split flags the missing share).
5. **Given** a stream, **When** the user renames it, **Then** the new name is shown everywhere in the projection.

---

### User Story 3 - Save and compare what-if scenarios (Priority: P2)

The user saves a projection as a named scenario (for example "Meta conservadora", "Meta agresiva"), can reopen it later, duplicate it to try variations, delete it, and compare two or more scenarios side by side to see the differences in target, streams and per-period amounts.

**Why this priority**: The feature is oriented to what-if planning for businesses. Saving and comparing scenarios is what makes the what-if exercise possible, but the calculation itself (P1) delivers value first.

**Independent Test**: Create a scenario, save it, duplicate it, change the target in the copy, and open the comparison view to see both scenarios' monthly, weekly, daily and hourly amounts side by side with the difference between them.

**Acceptance Scenarios**:

1. **Given** a projection being edited, **When** the user saves it with a name, **Then** it appears in the scenario list and reopening it shows the same target, calendar and streams.
2. **Given** a saved scenario, **When** the user duplicates it, **Then** a new independent scenario with the same values and a distinguishable name is created; editing the copy does not change the original.
3. **Given** a saved scenario, **When** the user deletes it and confirms, **Then** it disappears from the list.
4. **Given** two or more saved scenarios, **When** the user selects them for comparison, **Then** their totals and per-period amounts are shown side by side with the difference against the first selected scenario.
5. **Given** a scenario with unsaved changes, **When** the user tries to leave it, **Then** the system warns that changes will be lost.

---

### User Story 4 - Per-stream work calendar (Priority: P3)

Each stream can optionally override the shared work calendar (for example a stream that only runs 3 days a week, 4 hours a day), so that its daily and hourly amounts reflect the time actually dedicated to it.

**Why this priority**: Useful for realistic business planning, but the shared calendar already covers the main request.

**Independent Test**: With two streams at 50% of 10.000.000, give one stream 3 days × 4 hours and check its daily amount is 5.000.000 / (4 × 3) and its hourly amount is that divided by 4, while the other stream keeps the shared calendar.

**Acceptance Scenarios**:

1. **Given** a stream using the shared calendar, **When** the user enables a custom calendar for it, **Then** only that stream's daily and hourly amounts change.
2. **Given** a stream with a custom calendar, **When** the user switches it back to the shared calendar, **Then** its values return to those of the shared calendar.

---

### Edge Cases

- Target of zero, negative or extremely large amounts (above 1 trillion): rejected or capped with a clear message.
- Working days per week outside 1–7, hours per day outside 1–24, weeks per month outside 1–5: rejected with a clear message.
- Amounts that do not divide evenly: displayed rounded to whole pesos; the sum of per-stream amounts may differ from the total by rounding, and the totals row uses the unrounded value.
- A projection with only one stream behaves the same as no split (100% to that stream).
- Percentages with decimals (e.g. 33,33%) are accepted; the total must be 100% within a 0,01% tolerance.
- Maximum number of streams per scenario: 20; adding more is blocked with a message.
- Duplicate stream names inside one scenario are allowed but flagged.
- Duplicate scenario names: allowed, the list shows creation/update date to tell them apart.
- Session expired while saving: the user is sent to login and the unsaved change is reported as not saved.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Users MUST be able to enter a monthly income target amount in Colombian pesos.
- **FR-002**: The system MUST compute the weekly, daily and hourly amounts of the target from a work calendar made of weeks per month, working days per week and working hours per day.
- **FR-003**: The work calendar MUST default to 4 weeks per month, 5 working days per week and 8 hours per day, and each value MUST be editable by the user.
- **FR-004**: All amounts MUST recalculate immediately as the user edits any input, without a save step.
- **FR-005**: Users MUST be able to add, rename and remove income streams within a projection (1 to 20 streams).
- **FR-006**: Users MUST be able to choose how the target is split among streams: equal split (default) or a percentage per stream.
- **FR-007**: For each stream the system MUST show its monthly, weekly, daily and hourly amounts.
- **FR-008**: The system MUST show a totals row whose monthly amount equals the target, and MUST flag when the percentage split does not add up to 100%, showing the missing or excess percentage.
- **FR-009**: Users MUST be able to give a stream its own work calendar that overrides the shared calendar for that stream's daily and hourly amounts.
- **FR-010**: Users MUST be able to save a projection as a named scenario, and to list, reopen, rename, duplicate and delete saved scenarios.
- **FR-011**: Saved scenarios MUST persist across sessions and devices of the same user.
- **FR-012**: Users MUST be able to compare two or more saved scenarios side by side, showing for each the target, the per-period amounts and the per-stream amounts, plus the difference against a reference scenario.
- **FR-013**: The system MUST validate inputs and show Spanish error messages inline next to the field; invalid inputs MUST NOT produce calculated values.
- **FR-014**: Amounts MUST be displayed in Colombian peso format (thousands separators, no decimals); percentages with up to two decimals.
- **FR-015**: The system MUST warn the user before leaving a scenario with unsaved changes.
- **FR-016**: The feature MUST be reachable from the app's main navigation, alongside the other simulators, and only by authenticated users.
- **FR-017**: The feature MUST be usable on desktop and phone screen sizes.

### Key Entities

- **Projection Scenario**: a named what-if plan. Attributes: name, monthly target amount, shared work calendar, split mode (equal or percentage), creation and update dates. Has one or more income streams.
- **Work Calendar**: weeks per month, working days per week, working hours per day. Belongs to a scenario (shared) and optionally to a stream (override).
- **Income Stream**: a source of income inside a scenario. Attributes: name, share percentage (when split mode is percentage), optional own work calendar, display order.
- **Period Breakdown** (derived, not stored): monthly, weekly, daily and hourly amounts for the scenario total and for each stream.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can enter a target and see its weekly, daily and hourly breakdown in under 30 seconds from opening the feature.
- **SC-002**: Changing any input updates every displayed amount in under half a second, with no page reload.
- **SC-003**: A user can split a target across two streams and read each stream's weekly, daily and hourly amount in under 1 minute.
- **SC-004**: 100% of calculated amounts match the reference formulas (target ÷ weeks, ÷ days, ÷ hours, × stream share) within 1 peso of rounding.
- **SC-005**: A saved scenario reopened in a new session shows exactly the same inputs and amounts as when it was saved.
- **SC-006**: A user can compare two saved scenarios and identify which one requires the higher hourly amount in under 1 minute.

## Assumptions

- Single-user app: scenarios belong to the logged-in session owner; there is no sharing between users.
- Currency is Colombian pesos only; no currency conversion.
- The target is a gross income goal (revenue); costs, taxes and margins are out of scope for this version.
- "Weeks per month" defaults to 4 as a simple planning convention; users who prefer 4,33 can type it (decimals allowed for weeks per month).
- Projections are independent of budgets, periods, funds and actual incomes recorded in the app; they do not read or modify them.
- Scenarios are not tied to a calendar month; they are reusable plans.
- UI copy is in Spanish, consistent with the rest of the application.
