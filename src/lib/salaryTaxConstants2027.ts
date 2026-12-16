/* ============================================================
   Tax-year 2027 constants for the Required Salary Calculator
   (src/lib/salaryCalc.ts). Externalized here, separate from the
   calculation logic, so next year's update is a data swap: copy this
   file to salaryTaxConstants2028.ts, edit the numbers, and repoint the
   import in salaryCalc.ts (or the page that constructs inputs).

   A plain TS module (not tax-constants-2027.json) so it can be
   type-checked and so both the Vite build and the plain-Node unit test
   (see salaryCalc.test.ts) can import it without extra loader config.

   Sources (verified 2026-12-16):
   - Federal brackets + standard deduction, health FSA ($3,500), and
     commuter benefit ($350/month transit and parking): IRS Rev. Proc.
     2026-35 (https://www.irs.gov/pub/irs-drop/rp-26-35.pdf) and the IRS
     release https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2027-taxpayers-continue-to-benefit-from-the-working-families-tax-cuts
     Head-of-household brackets and the single/MFJ tables were read from
     the Rev. Proc. rate tables. The Rev. Proc. PDF we retrieved still
     carried a "[Release Date, 2026]" placeholder; re-check against the
     final published text when convenient.
   - Additional Medicare Tax thresholds ($200k single/HOH, $250k MFJ):
     fixed by statute, not inflation-indexed.
   - Social Security wage base ($192,300): SSA announcement of
     2026-10-14 (reported by secondary sources; SSA's own page returned
     403 to our fetch, so confirm at https://www.ssa.gov/oact/cola/cbb.html).
   - 401(k) ($25,500, catch-up $8,500) and HSA ($4,500 self-only, $9,000
     family, $1,000 catch-up) limits: IRS 2027 COLA notices (HSA from
     Rev. Proc. 2026-24; 401(k) announced 2026-11-12). The 401(k) and HSA
     figures come from secondary summaries of those notices.
   - NY State brackets: thresholds unchanged from 2026. The bottom five
     rates take the second 0.1-point cut scheduled by the FY2026 state
     budget (Chapter 59 of the Laws of 2025, Part A): 3.9% -> 3.8%,
     4.4% -> 4.3%, 5.15% -> 5.05%, 5.4% -> 5.3%, 5.9% -> 5.8%. NYS
     publication NYS-50-T-NYS (1/27) confirms revised 2027 tables reflect
     these reductions, https://www.tax.ny.gov/forms/publications/wt/nys50-t-nys.htm
     (checked 2026-12-16); the single-filer 2027 bracket rates were
     cross-checked against secondary summaries. The state standard
     deduction is statutory and not inflation-indexed, so it and the
     6.85% bracket tops ($1,077,550 single, $1,616,450 HOH, $2,155,350
     joint) carry over from 2026. As of 2026-12-16 the 2027 IT-201 and
     IT-2105-I are not yet published, so the carried-over thresholds rest on
     secondary summaries (e.g. taxmath.org's provisional 2027 table);
     confirm once the instructions appear (usually January).
   - NYC resident surcharge brackets: NYC's 4-bracket resident schedule
     (3.078% / 3.762% / 3.819% / 3.876%) — fixed dollar thresholds, not
     inflation-indexed; unchanged for many tax years per NY IT-201
     instructions. Carried over for 2027: NYS-50-T-NYC (1/27) is published
     with no rate change, and secondary summaries list the same four
     rates and thresholds (checked 2026-12-16). The official annual
     schedule appears in the 2027 IT-201 instructions (January).
   - Dependent Care FSA limit ($7,500): OBBBA §70404, permanent and not
     indexed. We don't model Married Filing Separately.
   - NY Paid Family Leave rate/cap (0.452%, $451.81/yr): NYS Workers'
     Compensation Board 2027 announcement,
     https://www.wcb.ny.gov/content/main/PressRe/paid-family-leave-2027.jsp
   - NY State Disability Insurance (SDI/DBL) employee contribution cap
     ($0.60/week = $31.20/year): fixed statutory cap, not indexed.
     Modeled as a flat annual constant; every wage earner above a trivial
     income hits it almost immediately.
   - Federal SALT cap and phaseout: OBBBA §70424 sets $40,000 for 2025
     and raises the cap and the $500,000 MAGI threshold 1% a year, which
     gives $40,804 and $510,050 for 2027 (calculated, not quoted from an
     IRS table; 30 cents per dollar over, $10,000 floor). The OBBBA
     above-the-line charitable deduction for non-itemizers ($1,000
     single/HOH, $2,000 MFJ) is statutory and not indexed (§70425).
   - Itemized-deduction floors/ceilings (60%-of-AGI charitable ceiling,
     0.5%-of-AGI charitable floor added by OBBBA, 7.5%-of-AGI medical floor)
     and the $750,000 mortgage acquisition-debt cap ($1M if grandfathered
     pre-12/16/2017): IRC §170(b), §213(a), §163(h)(3) as amended by OBBBA
     and the TCJA. The mortgage acquisition-debt cap is not separately
     enforced here — this tool takes mortgage interest PAID as a direct
     input rather than a loan balance; it's surfaced as an assumption.

   This tool is scoped to NYC residents only — NY State tax plus the NYC
   resident local surcharge always apply; there is no other-jurisdiction
   option. NY SDI/PFL are therefore always-on too. (NJ has its own
   SDI/family-leave-insurance program at different rates — out of scope
   unless a NJ jurisdiction option gets reintroduced.)
   ============================================================ */

export type FilingStatus = 'single' | 'marriedFilingJointly' | 'headOfHousehold';

export interface TaxBracket {
  /** Upper bound of this bracket's taxable income, inclusive. Use Infinity for the top bracket. */
  upTo: number;
  rate: number;
}

export interface TaxYearConstants {
  year: number;
  federal: {
    standardDeduction: Record<FilingStatus, number>;
    brackets: Record<FilingStatus, TaxBracket[]>;
    /** OBBBA SALT cap, phased down 30 cents per dollar of MAGI over
        phaseoutStartMagi, never below floor. Not filing-status-specific. */
    salt: { cap: number; phaseoutStartMagi: number; phaseoutRate: number; floor: number };
    /** OBBBA above-the-line charitable deduction available ONLY when taking
        the standard deduction (i.e. NOT itemizing) — separate from and not
        part of the itemized total. */
    nonItemizerCharitableCap: Record<FilingStatus, number>;
  };
  fica: {
    socialSecurityRate: number;
    socialSecurityWageBase: number;
    medicareRate: number;
    additionalMedicareRate: number;
    additionalMedicareThreshold: Record<FilingStatus, number>;
  };
  nyState: {
    standardDeduction: Record<FilingStatus, number>;
    brackets: Record<FilingStatus, TaxBracket[]>;
  };
  nycLocal: {
    brackets: Record<FilingStatus, TaxBracket[]>;
  };
  contributionLimits: {
    year: number;
    /** catchUp50/catchUp55 are ADD-ONS to the standard/coverage cap, not totals. */
    k401: { standard: number; catchUp50: number };
    hsa: { selfOnly: number; family: number; catchUp55: number };
  };
  commuterBenefit: { transitMonthly: number; parkingMonthly: number };
  fsa: { healthcareAnnual: number; dependentCareAnnual: number };
  /** NY-specific mandatory payroll deductions — always apply, since this tool is NYC-only. */
  ny: { pflRate: number; pflAnnualCap: number; sdiAnnualCap: number };
  itemized: {
    /** Cash gifts to public charities: eligible up to this % of AGI. */
    charitableAgiCeilingPct: number;
    /** OBBBA floor: only giving above this % of AGI counts toward itemized total. */
    charitableFloorPct: number;
    /** Only unreimbursed medical/dental expenses above this % of AGI are deductible. */
    medicalFloorPct: number;
    /** Informational only (see file header) — not enforced against the mortgage
        interest input, since this tool doesn't collect a loan balance. */
    mortgageAcquisitionDebtCap: number;
  };
}

export const TAX_CONSTANTS_2027: TaxYearConstants = {
  year: 2027,
  federal: {
    standardDeduction: {
      single: 16600,
      marriedFilingJointly: 33200,
      headOfHousehold: 24925,
    },
    brackets: {
      single: [
        { upTo: 12800, rate: 0.10 },
        { upTo: 52025, rate: 0.12 },
        { upTo: 109125, rate: 0.22 },
        { upTo: 208325, rate: 0.24 },
        { upTo: 264550, rate: 0.32 },
        { upTo: 661375, rate: 0.35 },
        { upTo: Infinity, rate: 0.37 },
      ],
      marriedFilingJointly: [
        { upTo: 25600, rate: 0.10 },
        { upTo: 104050, rate: 0.12 },
        { upTo: 218250, rate: 0.22 },
        { upTo: 416650, rate: 0.24 },
        { upTo: 529100, rate: 0.32 },
        { upTo: 793650, rate: 0.35 },
        { upTo: Infinity, rate: 0.37 },
      ],
      headOfHousehold: [
        { upTo: 18250, rate: 0.10 },
        { upTo: 69650, rate: 0.12 },
        { upTo: 109100, rate: 0.22 },
        { upTo: 208300, rate: 0.24 },
        { upTo: 264550, rate: 0.32 },
        { upTo: 661350, rate: 0.35 },
        { upTo: Infinity, rate: 0.37 },
      ],
    },
    salt: { cap: 40804, phaseoutStartMagi: 510050, phaseoutRate: 0.30, floor: 10000 },
    nonItemizerCharitableCap: { single: 1000, marriedFilingJointly: 2000, headOfHousehold: 1000 },
  },
  fica: {
    socialSecurityRate: 0.062,
    socialSecurityWageBase: 192300,
    medicareRate: 0.0145,
    additionalMedicareRate: 0.009,
    additionalMedicareThreshold: {
      single: 200000,
      marriedFilingJointly: 250000,
      headOfHousehold: 200000,
    },
  },
  nyState: {
    standardDeduction: {
      single: 8000,
      marriedFilingJointly: 16050,
      headOfHousehold: 11200,
    },
    brackets: {
      single: [
        { upTo: 8500, rate: 0.038 },
        { upTo: 11700, rate: 0.043 },
        { upTo: 13900, rate: 0.0505 },
        { upTo: 80650, rate: 0.053 },
        { upTo: 215400, rate: 0.058 },
        { upTo: 1077550, rate: 0.0685 },
        { upTo: 5000000, rate: 0.0965 },
        { upTo: 25000000, rate: 0.103 },
        { upTo: Infinity, rate: 0.109 },
      ],
      marriedFilingJointly: [
        { upTo: 17150, rate: 0.038 },
        { upTo: 23600, rate: 0.043 },
        { upTo: 27900, rate: 0.0505 },
        { upTo: 161550, rate: 0.053 },
        { upTo: 323200, rate: 0.058 },
        { upTo: 2155350, rate: 0.0685 },
        { upTo: 5000000, rate: 0.0965 },
        { upTo: 25000000, rate: 0.103 },
        { upTo: Infinity, rate: 0.109 },
      ],
      headOfHousehold: [
        { upTo: 12800, rate: 0.038 },
        { upTo: 17650, rate: 0.043 },
        { upTo: 20900, rate: 0.0505 },
        { upTo: 107650, rate: 0.053 },
        { upTo: 269300, rate: 0.058 },
        { upTo: 1616450, rate: 0.0685 },
        { upTo: 5000000, rate: 0.0965 },
        { upTo: 25000000, rate: 0.103 },
        { upTo: Infinity, rate: 0.109 },
      ],
    },
  },
  nycLocal: {
    brackets: {
      single: [
        { upTo: 12000, rate: 0.03078 },
        { upTo: 25000, rate: 0.03762 },
        { upTo: 50000, rate: 0.03819 },
        { upTo: Infinity, rate: 0.03876 },
      ],
      marriedFilingJointly: [
        { upTo: 21600, rate: 0.03078 },
        { upTo: 45000, rate: 0.03762 },
        { upTo: 90000, rate: 0.03819 },
        { upTo: Infinity, rate: 0.03876 },
      ],
      headOfHousehold: [
        { upTo: 14400, rate: 0.03078 },
        { upTo: 30000, rate: 0.03762 },
        { upTo: 60000, rate: 0.03819 },
        { upTo: Infinity, rate: 0.03876 },
      ],
    },
  },
  contributionLimits: {
    year: 2027,
    k401: { standard: 25500, catchUp50: 8500 },
    hsa: { selfOnly: 4500, family: 9000, catchUp55: 1000 },
  },
  commuterBenefit: { transitMonthly: 350, parkingMonthly: 350 },
  fsa: { healthcareAnnual: 3500, dependentCareAnnual: 7500 },
  ny: { pflRate: 0.00452, pflAnnualCap: 451.81, sdiAnnualCap: 31.20 },
  itemized: {
    charitableAgiCeilingPct: 0.60,
    charitableFloorPct: 0.005,
    medicalFloorPct: 0.075,
    mortgageAcquisitionDebtCap: 750000,
  },
};
