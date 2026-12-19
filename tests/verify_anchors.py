#!/usr/bin/env python3
"""
Automated Pharmacometric & Structural Verification Suite
Runs in CI before GitHub Pages deploy and locally via `python3 tests/verify_anchors.py`.
Mirrors the exact equations in engine/pk_solver.mjs and engine/d2_occupancy.mjs.
"""
import json
import math
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LN2 = math.log(2.0)

with open(ROOT / "data" / "pk_pd_library.json", encoding="utf-8") as f:
    LIB = json.load(f)


def compute_ke(form, male=False, smoker=False, egfr=120.0, cp_idx=0):
    if "CL_L_h" in form:
        cl = form["CL_L_h"]
        if male and "cl_add_male_L_h" in form:
            cl += form["cl_add_male_L_h"]
        if smoker and "cl_add_smoker_L_h" in form:
            cl += form["cl_add_smoker_L_h"]
        base_ke = cl / form["Vd_L"]
    else:
        base_ke = LN2 / form["t_half_elim_h"]
    f_e = form.get("f_e_renal", 0.01)
    renal = max(0.15, 1.0 - f_e * (1.0 - egfr / 120.0))
    hep = form.get("hepatic_mult", [1, 1, 1, 1])[cp_idx]
    return base_ke * renal * hep


def bateman(t_h, active_mg, F, Vd, Ka, Ke):
    if t_h <= 0:
        return 0.0
    dose_ng = active_mg * 1e6
    if abs(Ka - Ke) < 1e-9:
        return (F * Ka * dose_ng / (Vd * 1000.0)) * t_h * math.exp(-Ke * t_h)
    c = (F * Ka * dose_ng) / (Vd * 1000.0 * (Ka - Ke)) * (math.exp(-Ke * t_h) - math.exp(-Ka * t_h))
    return max(0.0, c)


def dose_conc(t_h, dose_mg, form_key, **cov):
    form = LIB["formulations"][form_key]
    active = dose_mg / form.get("ester_factor", 1.0)
    ke = compute_ke(form, **cov)
    if form["model_type"] == "dual_phase_flip_flop":
        ff = form["fast_fraction"]
        return (
            bateman(t_h, active * ff, form["F"], form["Vd_L"], form["ka_fast_h_inv"], ke)
            + bateman(t_h, active * (1 - ff), form["F"], form["Vd_L"], form["ka_slow_h_inv"], ke)
        )
    ka = form["ka_h_inv"] if "ka_h_inv" in form else (LN2 / form["t_half_abs_h"])
    return bateman(t_h, active, form["F"], form["Vd_L"], ka, ke)


def competitive_d2(conc_map):
    s_a, s_p, w_p = 0.0, 0.0, 0.0
    for m, c in conc_map.items():
        meta = LIB["moieties"][m]
        u = c / meta["ec50_ng_ml"]
        if meta["mechanism"] == "partial_agonist":
            s_p += u
            w_p += u * (1.0 - meta["intrinsic_activity"])
        else:
            s_a += u
    denom = 1.0 + s_a + s_p
    return 100.0 * (s_a + s_p) / denom, 100.0 * (s_a + w_p) / denom


def steady_state_cavg(dose_mg, form_key, **cov):
    if dose_mg <= 0:
        return 0.0
    form = LIB["formulations"][form_key]
    ke = compute_ke(form, **cov)
    F = form["F"]
    active = dose_mg / form.get("ester_factor", 1.0)
    return (F * active * 1e6) / (ke * (form["Vd_L"] * 1000.0) * 24.0)


def invert_func_d2(target_occ, moiety_key):
    if target_occ <= 0:
        return 0.0
    meta = LIB["moieties"][moiety_key]
    ec50 = meta["ec50_ng_ml"]
    if meta["mechanism"] == "partial_agonist":
        alpha = meta["intrinsic_activity"]
        max_block = 100.0 * (1.0 - alpha)
        clamped = min(target_occ, max_block - 0.5)
        if clamped <= 0:
            return 0.0
        frac = clamped / 100.0
        u = frac / ((1.0 - alpha) - frac)
        return ec50 * u
    clamped = min(target_occ, 99.5)
    return ec50 * (clamped / (100.0 - clamped))


def js_round(x):
    return math.floor(x + 0.5)


def build_hyperbolic_taper_py(form_key, start_dose_mg, delta_o=5.0, step_days=28, inc=0.5, max_steps=24, **cov):
    form = LIB["formulations"][form_key]
    assert form["route"] == "PO", f"Expected PO formulation, got {form['route']}"
    moiety = form["moiety"]
    c0 = steady_state_cavg(start_dose_mg, form_key, **cov)
    _, o0 = competitive_d2({moiety: c0})
    steps = [{
        "step": 0,
        "startDay": 0,
        "endDay": step_days,
        "dailyDoseMg": round(start_dose_mg, 6),
        "estCavg": c0,
        "estFuncD2": o0,
        "deltaD2": 0.0,
    }]
    prev_d, prev_o = start_dose_mg, o0
    for k in range(1, max_steps + 1):
        ok = max(0.0, o0 - k * delta_o)
        if ok <= 0.0:
            dk = 0.0
        else:
            ck = invert_func_d2(ok, moiety)
            raw = start_dose_mg * (ck / c0)
            dk = round(js_round(raw / inc) * inc, 6)
            if dk >= prev_d:
                dk = max(0.0, round(math.floor((prev_d - 1e-9) / inc) * inc, 6))
        c_est = steady_state_cavg(dk, form_key, **cov)
        _, o_est = competitive_d2({moiety: c_est})
        steps.append({
            "step": k,
            "startDay": k * step_days,
            "endDay": (k + 1) * step_days,
            "dailyDoseMg": dk,
            "estCavg": c_est,
            "estFuncD2": o_est,
            "deltaD2": o_est - prev_o,
        })
        prev_d, prev_o = dk, o_est
        if dk <= 0.0:
            break
    return steps


def run_tests():
    # 1. JSON schema & file integrity
    for rel in [
        "index.html", "styles/app.css", "sw.js", "manifest.webmanifest",
        "data/pk_pd_library.json", "data/mse_schema.json", "data/secondary_psychosis_ref.json",
        "engine/pk_solver.mjs", "engine/d2_occupancy.mjs", "engine/taper_builder.mjs", "engine/chart_canvas.mjs",
        "modules/plotter/plotter_ui.mjs", "modules/mse/mse_ui.mjs", "modules/reference/reference_ui.mjs",
    ]:
        p = ROOT / rel
        assert p.exists() and p.stat().st_size > 100, f"Missing or empty file: {rel}"

    # 2. L'Hopital singularity guard (Ka == Ke)
    c_sing = bateman(24.0, 100.0, 1.0, 1000.0, 0.03, 0.03)
    assert math.isfinite(c_sing) and c_sing > 0, f"L'Hopital failed: {c_sing}"

    # 3. Zuclopenthixol Oral 20 mg/day steady-state average (~13 ng/mL anchor)
    ss_pts = [sum(dose_conc(tau + d * 24, 20.0, "zuclo_oral") for d in range(25)) for tau in range(24)]
    cavg_zuclo_po = sum(ss_pts) / len(ss_pts)
    assert 11.0 <= cavg_zuclo_po <= 15.0, f"Zuclo PO 20mg/d Cavg={cavg_zuclo_po:.2f} outside [11, 15]"

    # 4. Zuclopenthixol Acetate 100 mg single dose (Tmax ~36-42h, Cmax ~38-46 ng/mL)
    grid = [h * 0.5 for h in range(1, 240)]
    ace_vals = [dose_conc(h, 100.0, "zuclo_acetate") for h in grid]
    cmax_ace = max(ace_vals)
    tmax_ace = grid[ace_vals.index(cmax_ace)]
    assert 35.0 <= cmax_ace <= 47.0, f"Acuphase 100mg Cmax={cmax_ace:.2f} outside [35, 47]"
    assert 30.0 <= tmax_ace <= 44.0, f"Acuphase 100mg Tmax={tmax_ace:.1f}h outside [30, 44]"

    # 5. Zuclopenthixol Decanoate 200 mg Q2W steady-state trough inside AGNP 4-50 ng/mL
    dec_trough = sum(dose_conc(14 * 24 + n * 14 * 24, 200.0, "zuclo_decanoate") for n in range(15))
    assert 15.0 <= dec_trough <= 35.0, f"Zuclo Dec 200mg Q2W trough={dec_trough:.2f} outside [15, 35]"

    # 6. Oral Risperidone 4 mg/day Cmin,ss (~19.4 ng/mL anchor)
    risp_trough = sum(dose_conc(24 + d * 24, 4.0, "risperidone_oral") for d in range(20))
    assert 16.0 <= risp_trough <= 24.0, f"Risperidone 4mg/d Cmin={risp_trough:.2f} outside [16, 24]"

    # 7. PP1M 117 mg palmitate (75 mg eq) Q28D steady-state average
    # Analytical steady state: D_active / (CL * tau) = 75e6 / (3900 * 672) = 28.62 ng/mL (inside AGNP 20-60)
    pp1m_avg = sum(
        sum(dose_conc(day * 24 + n * 28 * 24, 117.0, "pp1m") for n in range(18))
        for day in range(28)
    ) / 28.0
    assert 25.0 <= pp1m_avg <= 32.0, f"PP1M 117mg/mo Cavg={pp1m_avg:.2f} outside [25, 32]"

    # 8. Olanzapine 10 mg/day CYP1A2 sex/smoking shift
    olanz_f_ns = sum(dose_conc(12 + d * 24, 10.0, "olanzapine_oral", male=False, smoker=False) for d in range(20))
    olanz_m_sm = sum(dose_conc(12 + d * 24, 10.0, "olanzapine_oral", male=True, smoker=True) for d in range(20))
    assert olanz_f_ns > olanz_m_sm * 1.45, f"Olanzapine CYP1A2 shift too small: {olanz_f_ns:.1f} vs {olanz_m_sm:.1f}"

    # 9. Haloperidol 4 mg/day steady-state occupancy (Kapur PET ~70-80%)
    halo_c = sum(dose_conc(12 + d * 24, 4.0, "haloperidol_oral") for d in range(20))
    halo_tot, halo_func = competitive_d2({"haloperidol": halo_c})
    assert 70.0 <= halo_func <= 82.0, f"Haloperidol 4mg/d D2={halo_func:.1f}% outside [70, 82]"

    # 10. Aripiprazole partial-agonist separation (total >90%, functional ~65-72% at 150 ng/mL)
    ari_tot, ari_func = competitive_d2({"aripiprazole": 150.0})
    assert ari_tot > 90.0 and 64.0 <= ari_func <= 74.0, f"Aripiprazole separation failed: tot={ari_tot:.1f}%, func={ari_func:.1f}%"

    # 11. Competitive displacement: adding aripiprazole to high-dose antagonist lowers functional blockade
    _, pure_antag = competitive_d2({"haloperidol": 6.0})
    tot_mix, func_mix = competitive_d2({"haloperidol": 6.0, "aripiprazole": 200.0})
    assert tot_mix > pure_antag and func_mix < pure_antag, f"Partial agonist displacement failed: pure={pure_antag:.1f}%, mix_func={func_mix:.1f}%"

    # 12. Renal impairment (eGFR 35 vs 120) strongly elevates steady-state PP1M (~1.72x) while sparing hepatic Olanzapine (<1.03x)
    pp1m_ss_norm = sum(dose_conc(14 * 24 + n * 28 * 24, 156.0, "pp1m", egfr=120.0) for n in range(18))
    pp1m_ss_ckd = sum(dose_conc(14 * 24 + n * 28 * 24, 156.0, "pp1m", egfr=35.0) for n in range(18))
    olanz_ss_norm = sum(dose_conc(12 + d * 24, 10.0, "olanzapine_oral", egfr=120.0) for d in range(20))
    olanz_ss_ckd = sum(dose_conc(12 + d * 24, 10.0, "olanzapine_oral", egfr=35.0) for d in range(20))
    assert pp1m_ss_ckd > pp1m_ss_norm * 1.55, f"Renal PP1M SS scaling too weak: {pp1m_ss_norm:.2f} -> {pp1m_ss_ckd:.2f}"
    assert olanz_ss_ckd < olanz_ss_norm * 1.03, f"Hepatic Olanzapine over-scaled by eGFR: {olanz_ss_norm:.2f} -> {olanz_ss_ckd:.2f}"

    # 13. Hyperbolic taper schedules: Haloperidol 4 mg, Olanzapine 10 mg, Aripiprazole 15 mg
    # Verify strictly decreasing doses, monotonically decreasing functional D2 occupancy,
    # and smaller mg decrements at lower doses (hyperbolic shape) + JS engine parity.
    taper_cases = [
        ("haloperidol_oral", 4.0, 5.0, 28, 0.25),
        ("olanzapine_oral", 10.0, 5.0, 28, 0.5),
        ("aripiprazole_oral", 15.0, 5.0, 28, 0.5),
    ]
    taper_summaries = []
    node_bin = shutil.which("node")

    for form_key, start_mg, delta_o, step_days, inc in taper_cases:
        steps = build_hyperbolic_taper_py(form_key, start_mg, delta_o=delta_o, step_days=step_days, inc=inc, egfr=100.0)
        doses = [s["dailyDoseMg"] for s in steps]
        occs = [s["estFuncD2"] for s in steps]
        decrements = [round(doses[i] - doses[i + 1], 6) for i in range(len(doses) - 1)]

        assert len(steps) >= 4, f"{form_key}: expected at least 4 steps, got {len(steps)}"
        assert len(steps) <= 25, f"{form_key}: exceeded 24 reduction steps cap ({len(steps) - 1})"
        assert doses[0] == start_mg and doses[-1] == 0.0, f"{form_key}: expected {start_mg} -> 0 mg, got {doses[0]} -> {doses[-1]}"
        assert all(doses[i] > doses[i + 1] for i in range(len(doses) - 1)), f"{form_key}: doses not strictly decreasing: {doses}"
        assert all(occs[i] > occs[i + 1] for i in range(len(occs) - 1)), f"{form_key}: functional D2 not monotonically decreasing: {occs}"
        assert occs[-1] == 0.0, f"{form_key}: terminal occupancy should be 0.0%, got {occs[-1]}"

        # Hyperbolic shape: larger mg decrements at high doses, smaller mg decrements at low doses
        mid = len(decrements) // 2
        early_avg = sum(decrements[:mid]) / mid
        late_avg = sum(decrements[mid:]) / (len(decrements) - mid)
        assert decrements[0] > decrements[-1], f"{form_key}: first mg drop ({decrements[0]}) not > final mg drop ({decrements[-1]})"
        assert early_avg > late_avg, f"{form_key}: early avg drop ({early_avg:.2f}) not > late avg drop ({late_avg:.2f})"

        # Exact parity check against engine/taper_builder.mjs when Node.js is available
        if node_bin:
            js_script = (
                "import fs from 'fs';"
                "import { buildHyperbolicTaper } from './engine/taper_builder.mjs';"
                "const lib = JSON.parse(fs.readFileSync('./data/pk_pd_library.json', 'utf8'));"
                f"const res = buildHyperbolicTaper({{ formulationKey: '{form_key}', startDoseMg: {start_mg}, deltaOccPct: {delta_o}, stepDays: {step_days}, incrementMg: {inc}, library: lib, cov: {{ egfr: 100 }}, startMs: 0 }});"
                "console.log(JSON.stringify({ steps: res.steps, eventCount: res.events.length, recommendedWeeks: res.recommendedWeeks }));"
            )
            proc = subprocess.run(
                [node_bin, "--input-type=module", "-e", js_script],
                cwd=ROOT,
                capture_output=True,
                text=True,
                check=True,
            )
            js_res = json.loads(proc.stdout)
            js_steps = js_res["steps"]
            assert len(js_steps) == len(steps), f"{form_key}: JS step count {len(js_steps)} != Python {len(steps)}"
            for js_s, py_s in zip(js_steps, steps):
                assert abs(js_s["dailyDoseMg"] - py_s["dailyDoseMg"]) < 1e-6, f"{form_key} step {py_s['step']}: JS dose {js_s['dailyDoseMg']} != {py_s['dailyDoseMg']}"
                assert abs(js_s["estFuncD2"] - py_s["estFuncD2"]) < 1e-4, f"{form_key} step {py_s['step']}: JS D2 {js_s['estFuncD2']} != {py_s['estFuncD2']}"
                assert abs(js_s["deltaD2"] - py_s["deltaD2"]) < 1e-4, f"{form_key} step {py_s['step']}: JS deltaD2 {js_s['deltaD2']} != {py_s['deltaD2']}"
            expected_events = sum(step_days for s in steps if s["dailyDoseMg"] > 0)
            assert js_res["eventCount"] == expected_events, f"{form_key}: JS event count {js_res['eventCount']} != {expected_events}"

        taper_summaries.append(
            f"  Hyperbolic {form_key:17s} {start_mg:4.1f}mg -> {len(steps)-1:2d} steps, "
            f"O0={occs[0]:.1f}%, drop1={decrements[0]:.2f}mg > dropN={decrements[-1]:.2f}mg"
        )

    print("ALL 13 PHARMACOMETRIC & STRUCTURAL ANCHOR TESTS PASSED:")
    print(f"  Zuclo PO 20mg/d Cavg       = {cavg_zuclo_po:.2f} ng/mL (anchor ~13)")
    print(f"  Acuphase 100mg Cmax / Tmax = {cmax_ace:.2f} ng/mL @ {tmax_ace:.1f} h (anchor ~41 @ ~36h)")
    print(f"  Zuclo Dec 200mg Q2W trough = {dec_trough:.2f} ng/mL (AGNP 4-50)")
    print(f"  Risperidone 4mg/d Cmin,ss  = {risp_trough:.2f} ng/mL (anchor ~19.4)")
    print(f"  PP1M 117mg/mo Cavg,ss      = {pp1m_avg:.2f} ng/mL (analytical 28.62; AGNP 20-60)")
    print(f"  Olanzapine 10mg F/NS vs M/S= {olanz_f_ns:.1f} vs {olanz_m_sm:.1f} ng/mL")
    print(f"  Haloperidol 4mg/d D2 Occ   = {halo_func:.1f}% (Kapur PET ~75%)")
    print(f"  Aripiprazole 150ng/mL      = Total {ari_tot:.1f}% / Func Block {ari_func:.1f}%")
    for line in taper_summaries:
        print(line)


if __name__ == "__main__":
    run_tests()
