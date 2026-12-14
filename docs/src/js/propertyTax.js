// ─── Property tax for INVESTMENT property, and itemized non-loan holding costs ─────────────────────────────
// Owner direction (Aaron, 2026-12-10): DealFit is a business-purpose investment app, so property tax defaults to
// NON-owner-occupied treatment. The market region (benchmarks) and the taxing jurisdiction (where the property
// actually is) are separate: Rock Hill, SC may use Charlotte market assumptions but never North Carolina tax rules.
// Every figure here is an ESTIMATE with a named source; the investor's own (verified) figure always wins.
//
// Pure module: no DOM, no storage. Callers pass the property's city / state, the value the tax is assessed on and
// the market row (if any). Nothing here re-underwrites a saved deal: callers only prefill fields the investor has
// not entered and never touch a reviewed record's saved figures.

// South Carolina (S.C. Code §12-43-220; SC Association of Counties, "2025 South Carolina Property Tax Rates by
// County", revised February 2026, tax year 2025). Non-owner-occupied residential property — rentals, second homes,
// flips — is assessed at 6% of fair market value (owner-occupied legal residence: 4%) and is NOT exempt from school
// operating millage (Act 388 exempts only owner-occupied homes). A sale is an assessable transfer of interest, so the
// county re-appraises at market value: the seller's bill does not carry over.
// mills = county base + municipal + every school millage (+ special districts the report ties to the place).
// ownerMills = the same less school OPERATING millage (school bonds stay), for comparison only.
const SC_SRC = 'SC Association of Counties, 2025 Property Tax Rates by County (tax year 2025)';
const sc = (key, city, county, school, mills, ownerMills, parts, note) =>
  ({ key, state: 'SC', city, county, school, ratio: 0.06, ownerRatio: 0.04, mills, ownerMills, parts, note: note || '', source: SC_SRC, year: 2025 });
const YORK_SRC = 'York County Auditor, 2026 Millage Levies (tax year 2026)';
const yk = (key, city, school, mills, ownerMills, parts, note) =>
  ({ key, state: 'SC', city, county: 'York County', school, ratio: 0.06, ownerRatio: 0.04, mills, ownerMills, parts, note: note || '', source: YORK_SRC, year: 2026 });
export const TAX_JURISDICTIONS = Object.freeze([
  // York County, tax year 2026: the county's own "2026 Millage Levies" (York County Auditor, published October 2026). It replaces the
  // 2025 rate-book figures for these five places. Owner-occupied comparison = the county's published owner-occupied total.
  yk('sc-rock-hill', 'Rock Hill', 'Rock Hill School District 3', 0.4250, 0.2099,
     'county 67.2 + city 94.7 + school countywide 30.0 + school bonds 47.0 + special school 185.1 + school capital maintenance 1.0',
     'Inside the Rock Hill special-assessment district (RL) add 5.8 mills.'),
  yk('sc-fort-mill', 'Fort Mill', 'Fort Mill School District 4', 0.5836, 0.2365,
     'county 67.2 + town 87.0 + school countywide 30.0 + school bonds 82.3 + special school 317.1', 'Plus a $72 stormwater fee per unit.'),
  yk('sc-tega-cay', 'Tega Cay', 'Fort Mill School District 4', 0.5826, 0.2355,
     'county 67.2 + city 86.0 + school countywide 30.0 + school bonds 82.3 + special school 317.1', 'Plus a $204 stormwater fee.'),
  yk('sc-clover', 'Clover', 'Clover School District 2', 0.5481, 0.2577,
     'county 67.2 + town 144.5 + school countywide 30.0 + school bonds 46.0 + special school 260.4'),
  yk('sc-york', 'York', 'York School District 1', 0.5327, 0.2709,
     'county 67.2 + city 110.7 + school countywide 30.0 + school bonds 93.0 + special school 231.8'),
  sc('sc-indian-land', 'Indian Land', 'Lancaster County', 'Lancaster County School District', 0.3382, 0.1622,
     'county 92.6 + school debt 65.0 + school operating 176.0 + USC-Lancaster 4.6 (unincorporated)', 'Plus a $240 Indian Land fire fee.'),
  sc('sc-lancaster', 'Lancaster', 'Lancaster County', 'Lancaster County School District', 0.5480, 0.3720,
     'county 92.6 + city 209.8 + school debt 65.0 + school operating 176.0 + USC-Lancaster 4.6'),
  sc('sc-greenville', 'Greenville', 'Greenville County', 'Greenville County Schools', 0.3241, 0.1829,
     'county 53.0 + city 81.4 + school debt 48.5 + school operations 141.2'),
  sc('sc-simpsonville', 'Simpsonville', 'Greenville County', 'Greenville County Schools', 0.2961, 0.1549,
     'county 53.0 + city 53.4 + school debt 48.5 + school operations 141.2'),
  sc('sc-mauldin', 'Mauldin', 'Greenville County', 'Greenville County Schools', 0.2964, 0.1552,
     'county 53.0 + city 53.7 + school debt 48.5 + school operations 141.2'),
  sc('sc-spartanburg', 'Spartanburg', 'Spartanburg County', 'Spartanburg School District 7', 0.4915, 0.2718,
     'county 85.6 + city 103.2 + school 302.7 (current 176.9, bonds 83.0, other school levies 42.8)'),
  sc('sc-columbia', 'Columbia', 'Richland County', 'Richland School District One', 0.5309, 0.2766,
     'county 132.0 + city 89.6 + school bonds 55.0 + school operations 254.3', 'Richland County part of Columbia.'),
  sc('sc-charleston', 'Charleston', 'Charleston County', 'Charleston County School District', 0.2981, 0.1556,
     'county 50.6 + city 82.0 + school bonds 23.0 + school operating 142.5'),
  sc('sc-north-charleston', 'North Charleston', 'Charleston County', 'Charleston County School District', 0.3076, 0.1651,
     'county 50.6 + city 91.5 + school bonds 23.0 + school operating 142.5', 'Charleston County part.'),
  sc('sc-mount-pleasant', 'Mount Pleasant', 'Charleston County', 'Charleston County School District', 0.2604, 0.1179,
     'county 50.6 + town 44.3 + school bonds 23.0 + school operating 142.5'),
  sc('sc-myrtle-beach', 'Myrtle Beach', 'Horry County', 'Horry County Schools', 0.2546, 0.1455,
     'county 52.1 + city 83.4 + school debt 10.0 + school operation 109.1'),
  sc('sc-north-myrtle-beach', 'North Myrtle Beach', 'Horry County', 'Horry County Schools', 0.2162, 0.1071,
     'county 52.1 + city 45.0 + school debt 10.0 + school operation 109.1'),
  sc('sc-conway', 'Conway', 'Horry County', 'Horry County Schools', 0.2693, 0.1602,
     'county 52.1 + city 98.1 + school debt 10.0 + school operation 109.1'),
  sc('sc-hilton-head-island', 'Hilton Head Island', 'Beaufort County', 'Beaufort County School District', 0.2413, 0.1152,
     'county 59.5 + town 19.4 + school debt 36.3 + school operations 126.1', 'Hilton Head PSD water/sewer millage may add up to 7.8 mills.'),
  sc('sc-bluffton', 'Bluffton', 'Beaufort County', 'Beaufort County School District', 0.2838, 0.1577,
     'county 59.5 + town 36.0 + school debt 36.3 + school operations 126.1 + Bluffton fire 25.9'),
  sc('sc-beaufort', 'Beaufort', 'Beaufort County', 'Beaufort County School District', 0.2958, 0.1697,
     'county 59.5 + city 73.9 + school debt 36.3 + school operations 126.1'),
  // North Carolina taxes investment and owner-occupied homes alike (no general homestead exemption); the rate is
  // per $100 of assessed (full) value. Mecklenburg 49.27¢ (NC Dept. of Revenue, 2025-26 county rates; held for
  // 2026-27) + City of Charlotte 29.30¢ (27.41¢ plus the 1.89¢ increase adopted June 2026 for FY2027).
  { key: 'nc-charlotte', state: 'NC', city: 'Charlotte', county: 'Mecklenburg County', school: '', ratio: 1, ownerRatio: 1,
    mills: 0.007857, ownerMills: 0.007857, parts: 'county 49.27¢ + city 29.30¢ per $100 of value', note: '',
    source: 'NC Dept. of Revenue 2025-26 county rates; City of Charlotte FY2027 adopted budget', year: 2026 },
  // Texas, tax year 2026 adopted rates (per $100 of value), county appraisal district / tax office / Truth-in-Taxation pages; one
  // investment rate = the sum of every unit that taxes most of the city (county, hospital, college, city, main school district).
  { key: 'tx-dallas', state: 'TX', city: 'Dallas', county: 'Dallas County', school: 'Dallas ISD', ratio: 1, ownerRatio: 1, mills: 0.0222676, ownerMills: 0.0222676, parts: 'county 0.224650 + Parkland Hospital 0.212000 + Dallas College 0.106575 + city 0.697800 + Dallas ISD 0.985735 = $2.226760 per $100', note: "Texas: no homestead exemption or homestead cap for investment property; appraised at market value as of January 1, so a buyer's first year is at market (the 20% non-homestead cap does not apply in a buyer's first year and expires December 31, 2026).", source: 'Dallas County Tax Office, 2026 Tax Rates', year: 2026 },
  { key: 'tx-fort-worth', state: 'TX', city: 'Fort Worth', county: 'Tarrant County', school: 'Fort Worth ISD', ratio: 1, ownerRatio: 1, mills: 0.02227049, ownerMills: 0.02227049, parts: 'county 0.186000 + JPS Health 0.159000 + Tarrant County College 0.120000 + water district 0.027300 + city 0.705650 + Fort Worth ISD 1.029099 = $2.227049 per $100', note: "Texas: no homestead exemption or homestead cap for investment property; appraised at market value as of January 1, so a buyer's first year is at market (the 20% non-homestead cap does not apply in a buyer's first year and expires December 31, 2026).", source: 'Tarrant County Truth-in-Taxation summary (2026)', year: 2026 },
  { key: 'tx-houston', state: 'TX', city: 'Houston', county: 'Harris County', school: 'Houston ISD', ratio: 1, ownerRatio: 1, mills: 0.02136359, ownerMills: 0.02136359, parts: 'county 0.417500 + flood control 0.052660 + port 0.006030 + Harris Health 0.195280 + Dept. of Education 0.004797 + Houston City College 0.098802 + city 0.519190 + Houston ISD 0.842100 = $2.136359 per $100', note: "Texas: no homestead exemption or homestead cap for investment property; appraised at market value as of January 1, so a buyer's first year is at market (the 20% non-homestead cap does not apply in a buyer's first year and expires December 31, 2026).", source: 'Harris County Tax Office, 2026 tax rates', year: 2026 },
  { key: 'tx-san-antonio', state: 'TX', city: 'San Antonio', county: 'Bexar County', school: 'San Antonio ISD', ratio: 1, ownerRatio: 1, mills: 0.02480264, ownerMills: 0.02480264, parts: 'county 0.285963 + road & flood 0.014036 + hospital district 0.276235 + Alamo Colleges 0.166650 + river authority 0.019300 + city 0.562880 + San Antonio ISD 1.155200 = $2.480264 per $100', note: "Texas: no homestead exemption or homestead cap for investment property; appraised at market value as of January 1, so a buyer's first year is at market (the 20% non-homestead cap does not apply in a buyer's first year and expires December 31, 2026).", source: 'Bexar County, 2026 Official Tax Rates', year: 2026 },
  { key: 'tx-austin', state: 'TX', city: 'Austin', county: 'Travis County', school: 'Austin ISD', ratio: 1, ownerRatio: 1, mills: 0.02121064, ownerMills: 0.02121064, parts: 'county 0.386210 + Central Health 0.132863 + Austin Community College 0.103643 + city 0.579948 + Austin ISD 0.918400 = $2.121064 per $100', note: "Texas: no homestead exemption or homestead cap for investment property; appraised at market value as of January 1, so a buyer's first year is at market (the 20% non-homestead cap does not apply in a buyer's first year and expires December 31, 2026).", source: 'Travis County Tax Office, 2026 jurisdiction rates', year: 2026 },
  { key: 'tx-el-paso', state: 'TX', city: 'El Paso', county: 'El Paso County', school: 'El Paso ISD', ratio: 1, ownerRatio: 1, mills: 0.02670724, ownerMills: 0.02670724, parts: 'county 0.451133 + University Medical Center 0.236904 + El Paso Community College 0.110187 + city 0.798000 + El Paso ISD 1.074500 = $2.670724 per $100', note: "Texas: no homestead exemption or homestead cap for investment property; appraised at market value as of January 1, so a buyer's first year is at market (the 20% non-homestead cap does not apply in a buyer's first year and expires December 31, 2026).", source: 'El Paso 2026 Taxing Entities & Rates', year: 2026 },
  { key: 'tx-corpus-christi', state: 'TX', city: 'Corpus Christi', county: 'Nueces County', school: 'Corpus Christi ISD', ratio: 1, ownerRatio: 1, mills: 0.02225184, ownerMills: 0.02225184, parts: 'county 0.299366 + farm-to-market 0.003340 + hospital district 0.088501 + Del Mar College 0.275903 + city 0.599774 + Corpus Christi ISD 0.958300 = $2.225184 per $100', note: "Texas: no homestead exemption or homestead cap for investment property; appraised at market value as of January 1, so a buyer's first year is at market (the 20% non-homestead cap does not apply in a buyer's first year and expires December 31, 2026).", source: 'Nueces County Truth-in-Taxation database (adopted 2026)', year: 2026 },
  { key: 'tx-lubbock', state: 'TX', city: 'Lubbock', county: 'Lubbock County', school: 'Lubbock ISD', ratio: 1, ownerRatio: 1, mills: 0.01793439, ownerMills: 0.01793439, parts: 'county 0.322782 + hospital district 0.099932 + water district 0.002976 + city 0.507349 + Lubbock ISD 0.860400 = $1.793439 per $100', note: "Texas: no homestead exemption or homestead cap for investment property; appraised at market value as of January 1, so a buyer's first year is at market (the 20% non-homestead cap does not apply in a buyer's first year and expires December 31, 2026).", source: 'Lubbock CAD, 2026 Adopted Tax Rates', year: 2026 },
  { key: 'tx-amarillo', state: 'TX', city: 'Amarillo', county: 'Potter County', school: 'Amarillo ISD', ratio: 1, ownerRatio: 1, mills: 0.02172098, ownerMills: 0.02172098, parts: 'county 0.622680 + Amarillo College 0.246700 + groundwater district 0.007618 + city 0.430700 + Amarillo ISD 0.864400 = $2.172098 per $100', note: "Texas: no homestead exemption or homestead cap for investment property; appraised at market value as of January 1, so a buyer's first year is at market (the 20% non-homestead cap does not apply in a buyer's first year and expires December 31, 2026).", source: 'Potter-Randall CAD Truth-in-Taxation database (2026 adopted; Potter County part)', year: 2026 },
  { key: 'tx-mcallen', state: 'TX', city: 'McAllen', county: 'Hidalgo County', school: 'McAllen ISD', ratio: 1, ownerRatio: 1, mills: 0.02273789, ownerMills: 0.02273789, parts: 'county 0.569100 + drainage district 0.112300 + South Texas College 0.162000 + South Texas ISD 0.049200 + city 0.448989 + McAllen ISD 0.932200 = $2.273789 per $100', note: "Texas: no homestead exemption or homestead cap for investment property; appraised at market value as of January 1, so a buyer's first year is at market (the 20% non-homestead cap does not apply in a buyer's first year and expires December 31, 2026).", source: 'Hidalgo County Truth-in-Taxation database and Commissioners Court 2026 rate orders', year: 2026 },
  // Florida, non-homestead millage (mills per $1,000 of taxable value) from the county property appraiser / tax collector.
  { key: 'fl-tampa', state: 'FL', city: 'Tampa', county: 'Hillsborough County', school: '', ratio: 1, ownerRatio: 1, mills: 0.0197353, ownerMills: 0.0197353, parts: 'county 5.9795 + school 6.3340 + port 0.0722 + transit 0.5000 + Children\u2019s Board 0.4589 + SWFWMD 0.1831 + city 6.2076 = 19.7353 mills', note: "Florida: no homestead exemption for investment property; a purchase resets the assessed value to market value the next January 1 (then the non-school cap applies: 10%, or 5% from 2027 under Amendment 3).", source: 'Hillsborough County Property Appraiser, Final 2026 millage', year: 2026 },
  { key: 'fl-jacksonville', state: 'FL', city: 'Jacksonville', county: 'Duval County', school: '', ratio: 1, ownerRatio: 1, mills: 0.0177412, ownerMills: 0.0177412, parts: 'school 6.3430 + consolidated city/county 11.1919 + SJRWMD 0.1793 + FIND 0.0270 = 17.7412 mills', note: "Florida: no homestead exemption for investment property; a purchase resets the assessed value to market value the next January 1 (then the non-school cap applies: 10%, or 5% from 2027 under Amendment 3). The 2026 final chart was not posted when DealFit checked; these are the 2025 rates.", source: 'City of Jacksonville 2025 final millage chart', year: 2025 },
  { key: 'fl-orlando', state: 'FL', city: 'Orlando', county: 'Orange County', school: '', ratio: 1, ownerRatio: 1, mills: 0.0179818, ownerMills: 0.0179818, parts: 'county 4.4347 + school 6.3430 + library 0.3748 + SJRWMD 0.1793 + city 6.6500 = 17.9818 mills', note: "Florida: no homestead exemption for investment property; a purchase resets the assessed value to market value the next January 1 (then the non-school cap applies: 10%, or 5% from 2027 under Amendment 3). Inside the Downtown Development Board area add 1.0000 mill.", source: 'Orange County Property Appraiser, 2026 final millage', year: 2026 },
  { key: 'fl-miami', state: 'FL', city: 'Miami', county: 'Miami-Dade County', school: '', ratio: 1, ownerRatio: 1, mills: 0.0199544, ownerMills: 0.0199544, parts: 'city 7.3616 + school 6.6230 + water management 0.2301 + FIND 0.0270 + county 4.9677 + library 0.2812 + Children\u2019s Trust 0.4638 = 19.9544 mills', note: "Florida: no homestead exemption for investment property; a purchase resets the assessed value to market value the next January 1 (then the non-school cap applies: 10%, or 5% from 2027 under Amendment 3). Inside the DDA area add 0.3800 mill.", source: 'Miami-Dade Property Appraiser, 2026 adopted millage (code 0100)', year: 2026 },
  { key: 'fl-cape-coral', state: 'FL', city: 'Cape Coral', county: 'Lee County', school: '', ratio: 1, ownerRatio: 1, mills: 0.015325, ownerMills: 0.015325, parts: 'county 3.7623 + school 5.2710 + city 5.3025 + library 0.4218 + water management 0.2301 + other districts 0.3373 = 15.3250 mills', note: "Florida: no homestead exemption for investment property; a purchase resets the assessed value to market value the next January 1 (then the non-school cap applies: 10%, or 5% from 2027 under Amendment 3).", source: 'Lee County Property Appraiser, 2026 millage book (district 057)', year: 2026 },
  { key: 'fl-sarasota', state: 'FL', city: 'Sarasota', county: 'Sarasota County', school: '', ratio: 1, ownerRatio: 1, mills: 0.0147103, ownerMills: 0.0147103, parts: 'county 3.3833 + hospital district 1.0420 + EMS 0.7300 + school 5.9290 + SWFWMD 0.1831 + other 0.0394 + city 3.4035 = 14.7103 mills', note: "Florida: no homestead exemption for investment property; a purchase resets the assessed value to market value the next January 1 (then the non-school cap applies: 10%, or 5% from 2027 under Amendment 3).", source: 'Sarasota County Tax Collector, 2026 millage', year: 2026 },
  { key: 'fl-pensacola', state: 'FL', city: 'Pensacola', county: 'Escambia County', school: '', ratio: 1, ownerRatio: 1, mills: 0.0169597, ownerMills: 0.0169597, parts: 'county 6.5710 + school 5.3540 + city 4.2895 + NWFWMD 0.0201 + library 0.3590 + Children\u2019s Trust 0.3661 = 16.9597 mills', note: "Florida: no homestead exemption for investment property; a purchase resets the assessed value to market value the next January 1 (then the non-school cap applies: 10%, or 5% from 2027 under Amendment 3). Inside the Downtown Improvement area add 2.0000 mills.", source: 'Escambia County Tax Collector, 2026 millage', year: 2026 },
]);

// How each state taxes investment property compared with an owner's home. 'same' = no material difference on the
// bill; 'higher' = investment property loses an owner-only exemption, cap or lower ratio, so a market-average rate
// (which mostly reflects owner-occupied homes) likely UNDERSTATES it. A state not listed is not reviewed.
const H = 'higher', S = 'same';
export const STATE_TAX_RULES = Object.freeze({
  SC: [H, 'Investment property is assessed at 6% (an owner’s home 4%) and pays school operating millage that owner-occupied homes are exempt from.'],
  NC: [S, 'North Carolina taxes investment and owner-occupied homes at the same rate.'],
  TX: [H, 'Homestead exemptions and the 10% homestead appraisal cap apply only to an owner’s home.'],
  FL: [H, 'The homestead exemption and the 3% Save Our Homes cap apply only to an owner’s home; a sale resets the assessed value to market.'],
  GA: [H, 'Homestead exemptions (some counties freeze or float them) apply only to an owner’s home.'],
  AL: [H, 'Rental residential property is Class II, assessed at 20%; an owner-occupied home is Class III at 10%.'],
  MS: [H, 'Non-homestead residential property is assessed at 15%; a homestead at 10%, with a homestead exemption.'],
  MI: [H, 'Only a principal residence is exempt from up to 18 school operating mills, and a sale uncaps the taxable value.'],
  OH: [H, 'The owner-occupancy credit (5.70% of qualifying levies for tax year 2026, rising to 15.38% from 2029) applies only to an owner’s home, while the general residential credit for 1–3 family homes, owned or rented, is being phased out.'],
  IN: [H, 'Homestead deductions apply only to an owner’s home, and rentals sit under the 2% tax cap instead of 1%. Rentals get a smaller deduction that grows from 6% of assessed value (taxes paid 2026) to 33.4% (2031).'],
  IL: [H, 'The general homestead exemption applies only to an owner’s home.'],
  LA: [H, 'The homestead exemption ($75,000 of value) applies only to an owner’s home; it covers state, parish and school taxes but not most city taxes (Orleans Parish differs).'],
  ID: [H, 'The homeowner’s exemption (half the value, up to a cap) applies only to an owner’s home.'],
  MN: [H, 'Only a homestead gets the market value exclusion (up to $38,000 of value). A single-unit long-term rental has the same class rate as a homestead; a short-term rental or a 2–3 unit rental has a 1.25% class rate, where a homestead pays 1% on its first $500,000 of value (1.25% above).'],
  NY: [H, 'STAR school-tax relief applies only to an owner’s primary residence.'],
  AZ: [H, 'Rentals are Class 4 and do not get the homeowner rebate on school primary taxes that owner-occupied homes receive.'],
  UT: [H, 'The 45% primary-residential exemption covers homes used as a primary residence, including long-term rentals, but not short-term rentals or second homes.'],
  NV: [H, 'The 3% cap on the tax bill applies to an owner’s primary residence and to rentals that charge no more than the low-income rent limits (by yearly affidavit); other rentals can rise up to 8% a year.'],
  OK: [H, 'The homestead exemption applies only to an owner’s home, and a homestead’s taxable value can rise at most 3% a year (other property, rentals included, 5%); a sale resets the value.'],
  AR: [H, 'The homestead credit applies only to an owner’s home.'],
  PA: [H, 'Homestead exclusions (including Philadelphia’s and Pittsburgh-area school districts’) apply only to an owner’s home.'],
  MD: [H, 'The homestead credit that caps assessment increases applies only to an owner’s home.'],
  CA: [H, 'The $7,000 homeowners’ exemption applies only to an owner’s home; a purchase resets the assessed value for every buyer.'],
  WI: [H, 'The lottery and gaming credit applies only to an owner’s primary residence.'],
  IA: [H, 'From assessment year 2026 an owner’s home gets a homestead exemption of 10% of taxable value ($5,500 to $20,000); a rental does not.'],
  NM: [H, 'The head-of-family exemption ($2,000 of taxable value) is allowed once per New Mexico-resident household, usually on the owner’s home. The 3% yearly valuation cap covers rentals too, but a purchase resets the value.'],
  TN: [S, 'Tennessee assesses a single-unit home at 25% whether or not the owner lives there, but residential property with two or more rental units is commercial property assessed at 40% — about 60% more tax.',
       // DF-TAX-AUDIT N1 (fix 2026-12-14): no upper bound. Tennessee's rule covers ANY residential property with two or more rental
       // units (Tenn. Code Ann. § 67-5-501), so 9+ units are flagged too; the earlier 2–8 range left them unflagged.
       { units: [2, Infinity], text: 'in Tennessee, residential property with two or more rental units is commercial property assessed at 40%, not the 25% residential rate, so expect about 60% more tax than a market average that mostly reflects single-unit homes.' }],
  VA: [S, 'Virginia taxes investment and owner-occupied homes at the same rate.'],
  CO: [S, 'Colorado applies the residential assessment rate to rentals and owner-occupied homes alike.'],
  MO: [S, 'Missouri assesses residential property at 19% whether or not the owner lives there. In counties whose voters adopted the 2026 homestead credit, a resident owner’s tax bill is frozen or capped (at the greater of 5% or inflation); a rental’s is not.'],
  KS: [S, 'Kansas assesses residential property at 11.5% whether or not the owner lives there, and the $75,000 school-levy exemption applies to property used for residential purposes, not only an owner’s home.'],
  KY: [S, 'Kentucky’s homestead exemption is only for owners 65 and older or disabled.'],
  NE: [S, 'Nebraska’s homestead exemption is only for qualifying older or disabled owners.'],
  WA: [S, 'Washington taxes investment and owner-occupied homes at the same rate (relief is for qualifying seniors).'],
  OR: [S, 'Oregon taxes them alike, and a sale does not reset the assessed value (Measure 50).'],
  WY: [H, 'From tax year 2026 the 25% exemption on the first $1 million of a single-family home’s value applies only to a home the owner lives in at least 8 months of the year; investment property no longer gets it.'],
  CT: [S, 'Connecticut taxes investment and owner-occupied homes at the same mill rate.'],
  NJ: [S, 'New Jersey bills them alike; owner relief programs are paid separately.'],
  MA: [H, 'Some Massachusetts cities give owner-occupied homes a residential exemption.'],
});

// DF-TAX-PLANNING (Aaron 2026-12-11): official state-level planning rates for DC, WA and WI. Used ONLY when DealFit has
// neither the property's own jurisdiction (TAX_JURISDICTIONS) nor a same-state market rate; every other state keeps the
// flagged 1.25% fallback. Always flagged: none is the property's own bill. Official sources: D.C. Code § 47-812 and § 47-813;
// otr.cfo.dc.gov/page/real-property-tax-rates and /page/real-property-faqs; WA DOR "Property Tax Levies Due in 2025"; WI DOR tvc25.
// Refresh triggers (re-check, never auto-applied):
//   DC — the yearly Class 1B threshold indexing (each Oct. 1 tax year; $2,500,000 TY2025 → $2,558,000 TY2026 → $2,645,000 TY2027);
//        the Mayor's Class 1A/1B rate computation under § 47-812(b-12)(4) (submitted by Jan. 5); an enacted Council act changing the
//        Class 1A/1B rates or the Class 1B threshold (draft +$0.01 / +$0.10 proposals were
//        circulated 2026-09-15, not enacted when checked 2026-12-11); enactment of B26-0802 (Class 1C, $2.50 on non-homestead
//        1–2 unit property over the threshold, long-term market-rent rentals exempt as introduced); any change on OTR's rate or FAQ pages.
//   WA — DOR's next statewide levy statistics (DOR: "Reformatted 2026 Property Tax Statistics Coming Winter 2027").
//   WI — DOR's "2026 Town, Village and City Taxes" (taxes levied 2026, collected 2027).
export const STATE_PLANNING_RATES = Object.freeze({
  DC: Object.freeze({
    yearShort: 'tax year 2027', sourceShort: 'DC Office of Tax and Revenue',   // DF-UX I3 (fix 2026-12-14): plain words, not "TY2027"
    rate: 0.0085, tier: Object.freeze({ maxUnits: 2, above: 2645000, rate: 0.01 }), confidence: 'High',
    label: 'District of Columbia residential rate', taxYear: 'rate: tax year 2025 onward, as published for tax year 2027 (Oct. 1, 2026 – Sept. 30, 2027); Class 1B threshold: $2,645,000 for tax year 2027, indexed yearly',
    source: 'D.C. Code § 47-812(b-12); DC Office of Tax and Revenue, Real Property Tax Rates and Real Property FAQs', url: 'https://otr.cfo.dc.gov/page/real-property-tax-rates',
    thresholdUrl: 'https://otr.cfo.dc.gov/page/real-property-faqs',
    text: 'Estimated at the District of Columbia’s residential rate, $0.85 per $100 of assessed value (D.C. Code § 47-812, tax year 2025 onward; confidence: High). '
      + 'An investment property pays it on its full value: the homestead deduction and the 10% yearly assessment cap apply only to an owner’s own home. '
      + 'A 1–2 unit property (other than a housing cooperative) pays $1.00 per $100 on value above $2,645,000 (tax year 2027; the threshold rises each year). '
      + 'Exceptions: property DC lists as vacant is taxed at $5 and blighted property at $10 per $100, and transient use such as a hotel is commercial (from $1.65 per $100); a licensed short-term rental stays residential. '
      + 'DC assesses at market value, which may differ from the price. '
      + 'Source: DC Office of Tax and Revenue, Real Property Tax Rates and Real Property FAQs (otr.cfo.dc.gov). Not a tax bill — verify with DC’s Office of Tax and Revenue.' }),
  WA: Object.freeze({
    yearShort: 'taxes due 2025', sourceShort: 'WA Dept. of Revenue',
    rate: 0.00896, confidence: 'Medium',
    label: 'Washington statewide average rate', taxYear: 'taxes due in 2025 (latest DOR statewide figure)',
    source: 'Washington Department of Revenue, Property Tax Levies Due in 2025', url: 'https://dor.wa.gov/sites/default/files/2025-10/2025%20Levies%20Due.pdf',
    text: 'Estimated at Washington’s statewide average rate, $8.96 per $1,000 of assessed value, for taxes due in 2025 — the latest the Department of Revenue has published (confidence: Medium). '
      + 'This is a statewide average, not this property’s rate: rates differ by county, city and taxing district, so verify with the county assessor. '
      + 'Washington taxes rentals and owner-occupied homes alike; its exemption is only for income-qualified seniors, people with disabilities and disabled veterans living in the home. '
      + 'Source: WA Department of Revenue, Property Tax Levies Due in 2025 (dor.wa.gov/sites/default/files/2025-10/2025%20Levies%20Due.pdf). Not a tax bill.' }),
  WI: Object.freeze({
    yearShort: 'levied 2025', sourceShort: 'WI Dept. of Revenue',
    rate: 0.01338, confidence: 'Medium',
    label: 'Wisconsin statewide average effective rate', taxYear: 'taxes levied 2025, collected 2026',
    source: 'Wisconsin Department of Revenue, 2025 Town, Village and City Taxes', url: 'https://www.revenue.wi.gov/SLFReportscotvc/tvc25.PDF',
    text: 'Estimated at Wisconsin’s 2025 average effective full-value tax rate, 1.338% (Department of Revenue; taxes levied 2025, collected 2026; confidence: Medium). '
      + 'The effective rate is general property tax less the state property tax credit (not including the lottery and gaming credit or first dollar credit), divided by full value. '
      + 'The lottery and gaming credit applies only to an owner’s primary residence, so the rate is not understated for a rental. '
      + 'This is a statewide average, not this property’s rate: rates vary widely by municipality and school district, so verify with the municipality. '
      + 'Source: WI Department of Revenue, 2025 Town, Village and City Taxes (revenue.wi.gov/SLFReportscotvc/tvc25.PDF). Not a tax bill.' }),
});
// The annual tax at a state planning rate (DC's 1–2 unit Class 1B tier above its threshold; units unknown counts as 1–2).
export function planningAnnual(st, value, units) {
  const p = STATE_PLANNING_RATES[st], v = +value;
  if (!p || !(v > 0)) return null;
  const u = +units, tier = p.tier && !(u > p.tier.maxUnits) && v > p.tier.above ? p.tier : null;
  return Math.round(tier ? tier.above * p.rate + (v - tier.above) * tier.rate : v * p.rate);
}

const norm = (s) => String(s || '').toLowerCase().replace(/^city of\s+|^town of\s+/, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
export function normState(s) { const t = String(s || '').trim().toUpperCase(); return /^[A-Z]{2}$/.test(t) ? t : ''; }
// "Charlotte NC" / "Asheville NC ⚠️" → 'NC'.
export function marketState(name) { const m = String(name || '').replace(/[^A-Za-z ]/g, ' ').trim().match(/\b([A-Z]{2})$/); return m ? m[1] : ''; }
export function findJurisdiction(state, city) {
  const st = normState(state), c = norm(city);
  if (!st || !c) return null;
  return TAX_JURISDICTIONS.find(j => j.state === st && norm(j.city) === c) || null;
}
const pct = (r) => (Math.round(r * 10000) / 100).toFixed(2) + '%';

// The annual investment-property tax estimate for a value, with where it came from.
// value: what the county will assess — the purchase price while a flip is held (a sale triggers re-appraisal),
// the after-repair value once a rental's work is done. market: { name, taxRate } of the market in use, or null.
// Returns null when there is nothing to estimate from; otherwise
//   { annual, rate, method: 'jurisdiction'|'market'|'state-planning'|'fallback'|'none', flag: null|'likely-understated'|'planning'|'unreviewed', text, place }
// fallbackPct: DealFit's single flat placeholder rate (Rapid Fire's RF_TAX_FALLBACK_PCT, passed in by the caller), used
// only when neither the property's jurisdiction nor a same-state market has data — always flagged.
export function estimateInvestmentTax({ state, city, value, market, fallbackPct, units } = {}) {
  const v = +value;
  const fb = Number.isFinite(+fallbackPct) && +fallbackPct > 0 ? +fallbackPct / 100 : null;
  const flat = (why) => fb == null ? { annual: null, rate: null, method: 'none', flag: 'unreviewed', place, text: why + ' Enter the county’s figure for an investment property.' }
    : { annual: v > 0 ? Math.round(v * fb) : null, rate: fb, method: 'fallback', flag: 'unreviewed', place,
        brief: 'DealFit’s flat ' + pct(fb) + ' placeholder — no tax data for this place',   // DF-UX UX-06: the one-line summary
        text: why + ' Using DealFit’s flat ' + pct(fb) + ' placeholder — replace it with the county’s figure for an investment property.' };
  const st = normState(state);
  const mState = market ? marketState(market.name) : '';
  const rule = st ? STATE_TAX_RULES[st] : null;
  const place = [String(city || '').trim(), st].filter(Boolean).join(', ');
  const j = findJurisdiction(st, city);
  if (j) {
    const rate = j.ratio * j.mills;
    const owner = j.ownerRatio * j.ownerMills;
    const how = j.state === 'SC'
      ? '6% assessment × ' + (j.mills * 1000).toFixed(1) + ' mills (' + j.parts + ') = ' + pct(rate) + ' of value'
      : j.parts + ' = ' + pct(rate) + ' of value (tax year ' + j.year + ')';
    const cmp = owner < rate * 0.98 ? ' An owner-occupied home here would pay about ' + pct(owner) + '.' : '';
    return { annual: v > 0 ? Math.round(v * rate) : null, rate, method: 'jurisdiction', flag: null, place: j.city + ', ' + j.state,
      brief: j.city + ', ' + j.state + ' (' + j.county + ') · ' + pct(rate) + ' of value · tax year ' + j.year + ' · ' + j.source,
      text: 'Estimated investment-property tax for ' + j.city + ', ' + j.state + ' (' + j.county + (j.school ? ', ' + j.school : '') + '): '
        + how + '.' + cmp + (j.note ? ' ' + j.note : '') + ' Source: ' + j.source + '. Excludes fees and any local sales-tax credit. Not a tax bill — verify with the county.' };
  }
  const mRate = market && market.taxRate != null && Number.isFinite(+market.taxRate) && +market.taxRate > 0 ? +market.taxRate : null;
  // A property in another state than the market never borrows that market's tax rate.
  const plan = st ? STATE_PLANNING_RATES[st] : null;
  const planned = (lead) => {
    const annual = planningAnnual(st, v, units);
    return { annual, rate: annual != null ? annual / v : plan.rate, method: 'state-planning', flag: 'planning', place,
      brief: plan.label + ' · ' + pct(annual != null ? annual / v : plan.rate) + ' of value · ' + plan.yearShort + ' · ' + plan.sourceShort + ' (confidence: ' + plan.confidence + ')',
      planning: { state: st, label: plan.label, confidence: plan.confidence, taxYear: plan.taxYear, source: plan.source, url: plan.url },
      text: lead + plan.text };
  };
  if (st && mState && st !== mState) {
    if (plan) return planned(market.name.replace(/\s*⚠.*$/, '') + '’s rate is not used: tax follows the property’s own state and county. ');
    return flat('No DealFit tax data for ' + place + '. ' + market.name.replace(/\s*⚠.*$/, '') + '’s rate is not used: tax follows the property’s own state and county. '
      + (rule ? rule[1] : ''));
  }
  if (mRate == null) {
    if (plan) return planned('');
    return flat(st ? 'No DealFit tax data for ' + place + '. ' + (rule ? rule[1] : '') : 'No market or address selected.');
  }
  // A unit-count exception (TN: residential property with two or more rental units is commercial) makes a 'same' state 'higher' for that deal.
  const multi = rule && rule[2] && rule[2].units && +units >= rule[2].units[0] && +units <= rule[2].units[1] ? rule[2] : null;
  const cls = multi ? H : rule ? rule[0] : null;
  const flag = rule ? (cls === 'higher' ? 'likely-understated' : null) : 'unreviewed';
  const mName = market.name.replace(/\s*⚠.*$/, '');
  const ruleText = !st ? 'Add the property’s city and state for a property-specific estimate.'
    : multi ? 'Likely LOW for this property: ' + multi.text
    : rule ? (rule[0] === 'higher' ? 'Likely LOW for an investment property: ' + rule[1] : rule[1])
    : 'DealFit has not reviewed ' + st + '’s rules for investment property.';
  return { annual: v > 0 ? Math.round(v * mRate) : null, rate: mRate, method: 'market', flag, place,
    brief: mName + ' market average · ' + pct(mRate) + ' of value · mostly owner-occupied homes',
    text: 'Estimated from ' + mName + '’s market-average rate (' + pct(mRate) + ' of value), which mostly reflects owner-occupied homes. ' + ruleText + ' Verify with the county.' };
}

// Monthly property tax on a value at a whole-number percent a year (Rapid Fire's own default formula).
export function monthlyTaxAt(value, pctYear) { const v = +value, p = +pctYear; return v > 0 && p > 0 ? Math.round(v * p / 100 / 12) : 0; }

// Non-tax holding costs while a flip (or a BRRRR rehab) is held, per month. DealFit planning assumptions, not quotes:
// there is no reliable public rate for vacant / renovation insurance, so it is a placeholder to replace with a quote.
export const HOLD_PLANNING = Object.freeze({ ins: 125, util: 200, misc: 100 });
export const HOLD_ITEM_LABELS = Object.freeze({
  tax: 'Property taxes', ins: 'Insurance (vacant / renovation)', util: 'Utilities', misc: 'Lawn, security & misc.',
});

// The itemized monthly non-loan holding estimate: { items: {tax, ins, util, misc}, total, tax: <estimate or null> }.
// items.tax is null when no tax can be estimated; total then leaves it out and `taxMissing` is true.
export function holdingEstimate({ state, city, value, market, fallbackPct, units } = {}) {
  const t = estimateInvestmentTax({ state, city, value, market, fallbackPct, units });
  const taxMo = t && t.annual != null ? Math.round(t.annual / 12) : null;
  const items = { tax: taxMo, ins: HOLD_PLANNING.ins, util: HOLD_PLANNING.util, misc: HOLD_PLANNING.misc };
  const total = (taxMo || 0) + items.ins + items.util + items.misc;
  return { items, total, tax: t, taxMissing: taxMo == null };
}
