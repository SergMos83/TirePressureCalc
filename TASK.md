## v2.0 Step 2: Torus-Volume & Contact-Patch Physics Core

### Goal
Replace the piecewise `WIDTH_CURVE_ANCHORS` lookup table and discipline pressure multipliers in `src/core/calculator.ts` with a unified physical model based on torus air-chamber geometry, effective tire width on rim, wheel BSD diameter, and bike-specific load distribution. Tighten `referenceBenchmark.test.ts` so all 12 industry benchmark cases pass within their strict `toleranceBar`.

### Architecture & Physics Model Requirements
1. **Effective Tire Width & Torus Volume Geometry (`src/core/calculator.ts`)**:
   - Remove `WIDTH_CURVE_ANCHORS` and linear interpolation over width anchors.
   - Compute ETRTO-aligned reference rim width $W_{\text{ref}}(W_{\text{nom}})$ as a smooth continuous function of nominal tire width (e.g., 19mm at 28mm tire, 23mm at 40mm tire, 29mm at 60mm tire, 80mm at 114mm tire).
   - Compute effective inflated tire width: $W_{\text{eff}} = W_{\text{nom}} + 0.42 \cdot (W_{\text{rim}} - W_{\text{ref}}(W_{\text{nom}}))$, clamped safely so extreme rim combinations never invert or explode.
   - Factor in wheel Bead Seat Diameter (`BSD` in mm, e.g., 622mm for 700C/29", 584mm for 650B/27.5", 559mm for 26", 406mm for 20") as a smooth volumetric scaling term $(622 / \text{BSD})^{0.35}$ so smaller-diameter wheels with lower air volume receive proportionally higher base pressure.
2. **Base Pressure from Wheel Load & Tire Drop Mechanics**:
   - Compute per-wheel vertical load $L_f, L_r$ (in kg) from rider weight, bike weight, bike discipline static weight split (front/rear ratio), and `luggageDistribution` offsets.
   - Replace `BIKE_TYPE_COEFFICIENTS` pressure multipliers with explicit discipline physics profiles containing:
     - `frontWeightRatio` (e.g., `0.45` road race/TT, `0.43` endurance/gravel, `0.41` XC/trail/enduro, `0.38` city/upright)
     - `chassisImpactFactor` (subtle dynamic load factor: e.g., `1.00` road/rigid baseline, `0.95` full-suspension damping absorption, `1.03` rigid urban curb impact).
   - Compute base wheel pressure (in bar) from wheel load $L_i$ and effective width $W_{\text{eff}}$ using a calibrated power-law contact-patch equation:
     $$P_{\text{base}, i} = K \cdot \frac{L_i^{\alpha}}{W_{\text{eff}}^{\beta}} \cdot \left(\frac{622}{\text{BSD}}\right)^{0.35} \cdot f_{\text{chassis}}$$
     calibrated so all 12 cases in `REFERENCE_CASES` match SILCA, SRAM AXS, and Wolf Tooth targets within `toleranceBar`.
3. **Volume-Scaled Tubeless & Casing Modifiers**:
   - Replace flat tubed/tubeless multiplier with a smooth width-dependent transition: on narrow road tires (25–30mm), tubed vs tubeless difference is ~9–11% (due to small air volume and rim-bottoming limits), smoothly scaling to ~15–17% on gravel/MTB tires (40mm+) where pinch-flat elimination dominates.
   - Preserve all existing v1.0 safety & Pro features: Hookless ETRTO 5.0 bar hard cap, minimum/maximum tire safety clamping, tire inserts (`tubeless_insert`) pressure reduction, TPI casing stiffness adjustment, rim material (`alloy`/`carbon`), surface roughness modifiers, ride goal (`comfort`/`balance`/`speed`), and Gay-Lussac temperature compensation.
4. **Strict Benchmark & Regression Tests**:
   - Update `src/core/__tests__/referenceBenchmark.test.ts` to assert that **all 12 cases** in `REFERENCE_CASES` satisfy `Math.abs(actualFront - expectedFront) <= toleranceBar` and `Math.abs(actualRear - expectedRear) <= toleranceBar`, and overall MAE is `< 0.08` bar.
   - Ensure all 41 existing core unit tests continue to pass (updating any legacy test only if it asserted an outdated v1.0 magic constant rather than physical behavior, documenting why).
   - Follow `.clinerules` strictly: pure TypeScript in `src/core/`, `@/*` path aliases, no `any`.
