import { AppShell } from '@x10/shared/runtime';
import { Callout, PageHeader, Section, Table, TableWrap, Td, Th, Tr } from '@x10/shared/ui';

import {
  BEHIND_PACE_THRESHOLD,
  DAILY_PLAUSIBILITY_LIMITS,
  OFFSET_CAP,
  QUIET_DAYS,
  ROLLING_WINDOW_DAYS,
} from '../domain/config';

export function AboutPage() {
  return (
    <AppShell>
      <div className="max-w-3xl space-y-6 py-6">
        <PageHeader
          title="About Pledge Turbines"
          subtitle="Personal and team sustainability pledges measured in kg CO2e with versioned emission factors."
        />

        <Section title="How it works">
          <p className="text-sm text-muted leading-relaxed">
            Each sustainability pledge stands as a turbine on the blue-hour wind farm. Tower height scales with annual
            baseline emissions, while rotor speed encodes the glide-path pace ratio: ahead-of-pace turbines spin
            briskly, behind-pace turbines turn slowly with a pulsing nacelle beacon, and lapsed pledges feather to a
            stop. Sign pledges in the Hub, log activity or shared carpools in the Anemometer, maintain versioned
            factors in the Factor book, and print team totals from the Yield report.
          </p>
        </Section>

        <Section title="Rules and thresholds">
          <TableWrap label="Pledge Turbines calculation rules">
            <Table density="compact">
              <thead>
                <tr>
                  <Th>Rule</Th>
                  <Th>Formula / threshold</Th>
                </tr>
              </thead>
              <tbody>
                <Tr>
                  <Td className="font-medium text-fg">Versioned emission factors</Td>
                  <Td className="font-mono text-xs">
                    quantity × factorAt(mode, date) / occupants — logs are never retroactively re-priced
                  </Td>
                </Tr>
                <Tr>
                  <Td className="font-medium text-fg">Glide path &amp; pace ratio</Td>
                  <Td className="font-mono text-xs">
                    allowed = baseline × (1 − reduction%) × elapsedDays / 365; pace = allowed / actual; behind &lt; {BEHIND_PACE_THRESHOLD}×
                  </Td>
                </Tr>
                <Tr>
                  <Td className="font-medium text-fg">Year-end projection</Td>
                  <Td className="font-mono text-xs">
                    actual + rolling {ROLLING_WINDOW_DAYS}-day daily rate × daysLeft
                  </Td>
                </Tr>
                <Tr>
                  <Td className="font-medium text-fg">Offset cap</Td>
                  <Td className="font-mono text-xs">
                    Offsets count at most {Math.round(OFFSET_CAP * 100)}% of annual baseline; excess is displayed but uncounted
                  </Td>
                </Tr>
                <Tr>
                  <Td className="font-medium text-fg">Plausibility &amp; quiet pledges</Td>
                  <Td className="font-mono text-xs">
                    Commute ≤ {DAILY_PLAUSIBILITY_LIMITS.commute.max} km/d · Home energy ≤ {DAILY_PLAUSIBILITY_LIMITS.home_energy.max} kWh/d · Cloud ≤ {DAILY_PLAUSIBILITY_LIMITS.cloud.max} kWh/d · Quiet ≥ {QUIET_DAYS}d without log
                  </Td>
                </Tr>
                <Tr>
                  <Td className="font-medium text-fg">Carpool deduplication</Td>
                  <Td className="font-mono text-xs">
                    Shared tripKey divides emissions by occupants (1–6) and refuses claims beyond occupants
                  </Td>
                </Tr>
              </tbody>
            </Table>
          </TableWrap>
        </Section>

        <Section title="Reference standards">
          <p className="text-sm text-muted leading-relaxed">
            Factor structure follows the GHG Protocol Corporate Value Chain (Scope 3) Accounting Standard (Category 6
            Business Travel, Category 7 Employee Commuting) and UK DESNZ/DEFRA Greenhouse Gas Reporting conversion
            factors (e.g., 0.171–0.192 kg CO2e/km average petrol car, 0.255 kg CO2e/km short-haul flight with radiative
            forcing, 0.233 kg CO2e/kWh grid electricity).
          </p>
        </Section>

        <Callout tone="neutral" title="Process support notice">
          Pledge Turbines supports workplace sustainability engagement and internal tracking; it is not formal
          greenhouse-gas assurance, statutory emissions reporting, or compliance advice.
        </Callout>
      </div>
    </AppShell>
  );
}
