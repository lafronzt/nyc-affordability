import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBreakdown, solveRequiredSalary, applyBrackets, getHsaCap, getCommuterCap, getHealthcareFsaCap, getDependentCareFsaCap, saltCapAfterPhaseout } from '../src/lib/salaryCalc.ts';
import type { RequiredSalaryInputs } from '../src/lib/salaryCalc.ts';
import { TAX_CONSTANTS_2027 } from '../src/lib/salaryTaxConstants2027.ts';

// Known-good hand-calculated case: gross=$193,000, single, NYC, 10% Traditional
// 401(k), HSA self-only maxed -> expect roughly $110,000 annual net take-home.
// Tolerance is wide because the hand-calc this was checked against used a
// different tax year's brackets/limits than TAX_CONSTANTS_2027.
test('gross $193k, single, NYC, 10% Traditional 401k, HSA self-only maxed -> ~$110k net', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 10,
    k401IsTraditional: true,
    hsaCoverage: 'selfOnly',
    hsaContribution: getHsaCap('selfOnly', false, TAX_CONSTANTS_2027),
    age50Plus: false,
  };
  const breakdown = computeBreakdown(193000, inputs, TAX_CONSTANTS_2027);
  assert.ok(
    Math.abs(breakdown.netTakeHome - 110000) < 5000,
    `expected net take-home near $110,000, got $${breakdown.netTakeHome.toFixed(0)}`,
  );
});

// Extends the $193k case: adding a $500/mo health premium + $150/mo transit
// benefit (both pre-tax, Section 125) should raise the required gross by
// roughly the deduction amount ($650/mo, $7,800/yr) plus a bit more, since the
// 10%-of-gross 401(k) contribution also scales up with any higher gross —
// but by LESS than an equivalent $650/mo POST-TAX deduction would require,
// since pre-tax dollars never get taxed on the way in.
test('pre-tax health premium + commuter benefit raise required gross by less than an equivalent post-tax deduction', () => {
  const base: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 10,
    k401IsTraditional: true,
    hsaCoverage: 'selfOnly',
    hsaContribution: getHsaCap('selfOnly', false, TAX_CONSTANTS_2027),
    age50Plus: false,
  };
  const target = computeBreakdown(193000, base, TAX_CONSTANTS_2027).netTakeHome;

  const withPreTaxDeductions: RequiredSalaryInputs = { ...base, healthPremiumMonthly: 500, commuterTransitMonthly: 150 };
  const requiredGrossPreTax = solveRequiredSalary(target, withPreTaxDeductions, TAX_CONSTANTS_2027);
  const monthlyIncreasePreTax = (requiredGrossPreTax - 193000) / 12;
  assert.ok(
    monthlyIncreasePreTax > 600 && monthlyIncreasePreTax < 800,
    `expected required gross to rise by roughly $650-700/mo (plus 401k amplification), got $${monthlyIncreasePreTax.toFixed(0)}/mo`,
  );

  const withPostTaxEquivalent: RequiredSalaryInputs = { ...base, lifeInsuranceMonthly: 650 };
  const requiredGrossPostTax = solveRequiredSalary(target, withPostTaxEquivalent, TAX_CONSTANTS_2027);
  assert.ok(
    requiredGrossPreTax < requiredGrossPostTax,
    `expected the pre-tax deduction to need less additional gross than an equivalent post-tax one (pre-tax $${requiredGrossPreTax.toFixed(0)} vs post-tax $${requiredGrossPostTax.toFixed(0)})`,
  );
});

test('Healthcare FSA is forced to $0 whenever HSA is enrolled, regardless of requested amount', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 0,
    k401IsTraditional: true,
    hsaCoverage: 'selfOnly',
    hsaContribution: 1000,
    healthcareFsaAnnual: 2000,
    age50Plus: false,
  };
  const breakdown = computeBreakdown(150000, inputs, TAX_CONSTANTS_2027);
  assert.equal(breakdown.healthcareFsa, 0);
  assert.equal(breakdown.healthcareFsaClamped, false);
});

test('commuter transit and parking are clamped independently to separate caps', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 0,
    k401IsTraditional: true,
    hsaCoverage: 'none',
    hsaContribution: 0,
    age50Plus: false,
    commuterTransitMonthly: 9999,
    commuterParkingMonthly: 50,
  };
  const breakdown = computeBreakdown(150000, inputs, TAX_CONSTANTS_2027);
  assert.equal(breakdown.commuterTransit, getCommuterCap('transit', TAX_CONSTANTS_2027));
  assert.equal(breakdown.commuterTransitClamped, true);
  assert.equal(breakdown.commuterParking, 50 * 12);
  assert.equal(breakdown.commuterParkingClamped, false);
});

test('Dependent Care FSA is clamped to its own cap and is independent of HSA/Healthcare FSA', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'marriedFilingJointly',
    k401PercentOfGross: 0,
    k401IsTraditional: true,
    hsaCoverage: 'family',
    hsaContribution: 1000,
    dependentCareFsaAnnual: 99999,
    age50Plus: false,
  };
  const breakdown = computeBreakdown(200000, inputs, TAX_CONSTANTS_2027);
  assert.equal(breakdown.dependentCareFsa, getDependentCareFsaCap(TAX_CONSTANTS_2027));
  assert.equal(breakdown.dependentCareFsaClamped, true);
  assert.equal(breakdown.hsaContribution, 1000); // unaffected by dependent care FSA
});

test('NY SDI and PFL are mandatory, always present, and PFL is capped', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 0,
    k401IsTraditional: true,
    hsaCoverage: 'none',
    hsaContribution: 0,
    age50Plus: false,
  };
  const lowEarner = computeBreakdown(30000, inputs, TAX_CONSTANTS_2027);
  const highEarner = computeBreakdown(300000, inputs, TAX_CONSTANTS_2027);
  assert.equal(lowEarner.nySDI, TAX_CONSTANTS_2027.ny.sdiAnnualCap);
  assert.equal(highEarner.nySDI, TAX_CONSTANTS_2027.ny.sdiAnnualCap);
  assert.ok(highEarner.nyPFL === TAX_CONSTANTS_2027.ny.pflAnnualCap, 'expected a high earner to hit the PFL annual cap');
  assert.ok(lowEarner.nyPFL < highEarner.nyPFL, 'expected PFL to scale with gross below the cap');
});

test('applyBrackets taxes each bracket at its own marginal rate', () => {
  const brackets = [
    { upTo: 10000, rate: 0.10 },
    { upTo: 40000, rate: 0.20 },
    { upTo: Infinity, rate: 0.30 },
  ];
  assert.equal(applyBrackets(0, brackets), 0);
  assert.equal(applyBrackets(5000, brackets), 500);
  assert.equal(applyBrackets(10000, brackets), 1000);
  // 1000 (first bracket) + 20% of next 20000
  assert.equal(applyBrackets(30000, brackets), 1000 + 20000 * 0.20);
  // 1000 + 6000 (full 2nd bracket) + 30% of remaining 10000
  assert.equal(applyBrackets(50000, brackets), 1000 + 6000 + 10000 * 0.30);
});

// Tax year 2027 carries the second step of NY's middle-class rate cut (FY2026
// budget, Ch. 59 L. 2025 Part A): the bottom five rates drop another 0.1 point.
test('NY State 2027 single brackets reflect the second 0.1-point middle-class rate cut', () => {
  const brackets = TAX_CONSTANTS_2027.nyState.brackets.single;
  assert.deepEqual(brackets.slice(0, 5).map((b) => b.rate), [0.038, 0.043, 0.0505, 0.053, 0.058]);
  // 3.8% of 8,500 + 4.3% of 3,200 + 5.05% of 2,200 + 5.3% of 66,750
  const expected = 8500 * 0.038 + 3200 * 0.043 + 2200 * 0.0505 + 66750 * 0.053;
  assert.ok(Math.abs(applyBrackets(80650, brackets) - expected) < 0.01);
});

test('NY State 2027 6.85% bracket ends at each filing status\'s own threshold (IT-2105-I)', () => {
  // IT-2105-I worksheets (2026 figures; 2027 thresholds unchanged): the 6.85% bracket runs to $1,077,550 for
  // single, $1,616,450 for head of household and $2,155,350 for married
  // filing jointly, then 9.65% to $5,000,000. Single and HOH previously
  // reused the joint threshold.
  const top685 = (s: 'single' | 'headOfHousehold' | 'marriedFilingJointly') =>
    TAX_CONSTANTS_2027.nyState.brackets[s].find((b) => b.rate === 0.0685)!.upTo;
  assert.equal(top685('single'), 1_077_550);
  assert.equal(top685('headOfHousehold'), 1_616_450);
  assert.equal(top685('marriedFilingJointly'), 2_155_350);
  // Taxable income of $1.5M (single): $422,450 above $1,077,550 is taxed at 9.65%, not 6.85%.
  const single = TAX_CONSTANTS_2027.nyState.brackets.single;
  const diff = applyBrackets(1_500_000, single) - applyBrackets(1_077_550, single);
  assert.ok(Math.abs(diff - 422_450 * 0.0965) < 0.01);
});

test('solveRequiredSalary inverts computeBreakdown.netTakeHome', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'marriedFilingJointly',
    k401PercentOfGross: 5,
    k401IsTraditional: true,
    hsaCoverage: 'family',
    hsaContribution: 3000,
    age50Plus: false,
  };
  const targetNet = 150000;
  const requiredGross = solveRequiredSalary(targetNet, inputs, TAX_CONSTANTS_2027);
  const actualNet = computeBreakdown(requiredGross, inputs, TAX_CONSTANTS_2027).netTakeHome;
  assert.ok(Math.abs(actualNet - targetNet) < 1, `expected net ~$${targetNet}, got $${actualNet.toFixed(2)} at gross $${requiredGross.toFixed(2)}`);
});

test('Social Security stops accruing above the wage base', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 0,
    k401IsTraditional: true,
    hsaCoverage: 'none',
    hsaContribution: 0,
    age50Plus: false,
  };
  const wageBase = TAX_CONSTANTS_2027.fica.socialSecurityWageBase;
  const atBase = computeBreakdown(wageBase, inputs, TAX_CONSTANTS_2027);
  const wellAbove = computeBreakdown(wageBase * 2, inputs, TAX_CONSTANTS_2027);
  assert.ok(Math.abs(atBase.socialSecurity - wageBase * TAX_CONSTANTS_2027.fica.socialSecurityRate) < 0.01);
  assert.equal(atBase.socialSecurity, wellAbove.socialSecurity);
});

test('HSA contribution above the coverage-type cap is clamped and flagged', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 0,
    k401IsTraditional: true,
    hsaCoverage: 'selfOnly',
    hsaContribution: 999999,
    age50Plus: false,
  };
  const breakdown = computeBreakdown(150000, inputs, TAX_CONSTANTS_2027);
  assert.equal(breakdown.hsaContribution, TAX_CONSTANTS_2027.contributionLimits.hsa.selfOnly);
  assert.equal(breakdown.hsaClamped, true);
});

test('401(k) percent that would exceed the dollar cap is clamped by dollars, not percent', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 50,
    k401IsTraditional: true,
    hsaCoverage: 'none',
    hsaContribution: 0,
    age50Plus: false,
  };
  const breakdown = computeBreakdown(500000, inputs, TAX_CONSTANTS_2027);
  assert.equal(breakdown.k401Contribution, TAX_CONSTANTS_2027.contributionLimits.k401.standard);
  assert.equal(breakdown.k401Clamped, true);
});

test('zero savings goal (pure expense-covering case) still solves', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 0,
    k401IsTraditional: true,
    hsaCoverage: 'none',
    hsaContribution: 0,
    age50Plus: false,
  };
  const requiredGross = solveRequiredSalary(0, inputs, TAX_CONSTANTS_2027);
  // Not exactly $0: the mandatory flat $31.20/yr NY SDI deduction means a tiny
  // positive gross is needed to net $0, once FICA/PFL take their (small) cut too.
  assert.ok(requiredGross < 50, `expected required gross near the NY SDI floor, got $${requiredGross}`);
});

// Extends the $193k base case with a co-op owner's itemizable expenses:
// $28,000 mortgage interest, $9,500 property tax (both co-op shareholder
// shares), $4,000 charitable giving, $0 medical. At this income, federal
// SALT-eligible = NY state tax (~$9,545 from the base case) + $9,500
// property tax =~ $19,045, well under the $40,400 cap (no phaseout below
// $505k MAGI). Federal itemized total =~ $19,045 + $28,000 mortgage interest
// + charitable-above-the-0.5%-floor =~ $56,000+, comfortably above the
// $16,100 single standard deduction -> 'auto' should itemize federally and
// produce a non-zero W-4 Step 4(b) figure.
test('itemizing (co-op owner): auto-selects federal itemize and lowers required salary vs. standard', () => {
  const base: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 0,
    k401IsTraditional: true,
    hsaCoverage: 'none',
    hsaContribution: 0,
    age50Plus: false,
  };
  const annualNetNeeded = computeBreakdown(193000, base, TAX_CONSTANTS_2027).netTakeHome;

  const withItemizing: RequiredSalaryInputs = {
    ...base,
    itemizeChoice: 'auto',
    mortgageInterestAnnual: 28000,
    propertyTaxAnnual: 9500,
    charitableContributionsAnnual: 4000,
    medicalExpensesAnnual: 0,
  };
  const requiredGrossItemized = solveRequiredSalary(annualNetNeeded, withItemizing, TAX_CONSTANTS_2027);
  const breakdown = computeBreakdown(requiredGrossItemized, withItemizing, TAX_CONSTANTS_2027);

  assert.equal(breakdown.fedItemized, true, 'expected auto to itemize federally given the large itemized total');
  assert.ok(
    breakdown.federalItemizedTotal > 45000,
    `expected federal itemized total comfortably above the $16,100 standard deduction, got $${breakdown.federalItemizedTotal.toFixed(0)}`,
  );
  assert.ok(breakdown.saltEligibleBeforeCap < TAX_CONSTANTS_2027.federal.salt.cap, 'expected SALT well under the cap at this income');
  assert.equal(breakdown.saltCapApplied, false);
  assert.ok(breakdown.w4Step4bAmount > 0, 'expected a non-zero W-4 Step 4(b) recommendation');

  const forcedStandard: RequiredSalaryInputs = { ...withItemizing, itemizeChoice: 'standard' };
  const requiredGrossStandard = solveRequiredSalary(annualNetNeeded, forcedStandard, TAX_CONSTANTS_2027);
  assert.ok(
    requiredGrossItemized < requiredGrossStandard,
    `expected itemizing to need a lower gross salary (itemized $${requiredGrossItemized.toFixed(0)} vs standard $${requiredGrossStandard.toFixed(0)})`,
  );
});

test('renters (no mortgage/property tax) transparently fall back to the standard deduction under auto', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 0,
    k401IsTraditional: true,
    hsaCoverage: 'none',
    hsaContribution: 0,
    age50Plus: false,
    itemizeChoice: 'auto',
    charitableContributionsAnnual: 500,
  };
  const breakdown = computeBreakdown(150000, inputs, TAX_CONSTANTS_2027);
  assert.equal(breakdown.fedItemized, false);
  assert.equal(breakdown.nyItemized, false);
  assert.equal(breakdown.fedDeductionUsed, TAX_CONSTANTS_2027.federal.standardDeduction.single);
  assert.equal(breakdown.w4Step4bAmount, 0);
  // Small giving (under the OBBBA non-itemizer cap) while taking the
  // standard deduction is deductible in full above-the-line.
  assert.equal(breakdown.nonItemizerCharitableDeduction, 500);
});

test('federal and NY itemize choices are independent under auto (NY excludes state income tax from its own itemized total)', () => {
  // Property tax alone (no mortgage interest, modest charitable) can clear
  // NY's uncapped, income-tax-free itemized total while staying under the
  // federal standard deduction once federal SALT capping/floors are applied.
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 0,
    k401IsTraditional: true,
    hsaCoverage: 'none',
    hsaContribution: 0,
    age50Plus: false,
    itemizeChoice: 'auto',
    propertyTaxAnnual: 9000,
  };
  const breakdown = computeBreakdown(60000, inputs, TAX_CONSTANTS_2027);
  assert.equal(breakdown.nyItemized, true, 'expected NY to itemize on property tax alone');
  assert.equal(breakdown.fedItemized, false, 'expected federal to still prefer the (larger) standard deduction');
});

test('SALT cap phases out above $505,000 MAGI and floors at $10,000', () => {
  const belowThreshold = saltCapAfterPhaseout(400000, TAX_CONSTANTS_2027);
  assert.equal(belowThreshold, TAX_CONSTANTS_2027.federal.salt.cap);

  const wayAbove = saltCapAfterPhaseout(2000000, TAX_CONSTANTS_2027);
  assert.equal(wayAbove, TAX_CONSTANTS_2027.federal.salt.floor);

  const partial = saltCapAfterPhaseout(600000, TAX_CONSTANTS_2027);
  const expected = TAX_CONSTANTS_2027.federal.salt.cap - (600000 - TAX_CONSTANTS_2027.federal.salt.phaseoutStartMagi) * TAX_CONSTANTS_2027.federal.salt.phaseoutRate;
  assert.ok(Math.abs(partial - expected) < 0.01);
});

test('itemizeChoice "itemize" forces itemizing even when it is worse than the standard deduction', () => {
  const inputs: RequiredSalaryInputs = {
    filingStatus: 'single',
    k401PercentOfGross: 0,
    k401IsTraditional: true,
    hsaCoverage: 'none',
    hsaContribution: 0,
    age50Plus: false,
    itemizeChoice: 'itemize',
  };
  const breakdown = computeBreakdown(80000, inputs, TAX_CONSTANTS_2027);
  assert.equal(breakdown.fedItemized, true);
  assert.equal(breakdown.nyItemized, true);
  assert.equal(breakdown.fedDeductionUsed, breakdown.federalItemizedTotal);
  assert.equal(breakdown.nyDeductionUsed, breakdown.nyItemizedTotal);
});
