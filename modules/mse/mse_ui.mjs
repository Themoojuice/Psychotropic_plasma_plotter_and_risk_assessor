import { recordIncident, SEVERITY, CODE } from '../../engine/incident_log.mjs';
// Module 2: Neurobiologically Informed MSE Documentation Scribe
// Merges MSE_Tool_Feb26 (EPSE/Catatonia/SI/HI drawers + definitions) with named
// localStorage session management restored from Drive 'Mse tool final'.
// 100% browser-local administrative documentation helper.

const AUTOSAVE_KEY = 'ward_toolkit_mse_autosave_v1';
const SESSIONS_KEY = 'ward_toolkit_mse_sessions_v1';

const RADIO_SUBSECTIONS = new Set([
    'Self Care', 'Apparent Age', 'Suicidal Ideation', 'Homicidal Ideation',
    'Congruence', 'General Psychomotor Level'
]);

const toSentenceCase = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
const formatList = arr => {
    if (!arr || !arr.length) return '';
    if (arr.length === 1) return arr[0];
    if (arr.length === 2) return arr.join(' and ');
    return arr.slice(0, -1).join(', ') + ', and ' + arr[arr.length - 1];
};

export function mountMSE(container, schema) {
    container.innerHTML = `
    <div class="mse-wrap">
        <div class="card">
            <div class="hdr-between">
                <div>
                    <h2 class="sec-hdr" style="margin:0;border:0;padding:0">Interactive Mental State Examination (MSE) Scribe</h2>
                    <p class="hint">100% browser-local documentation helper — no data leaves your device. Use non-identifying session labels (e.g., "Bed 4 AM").</p>
                </div>
                <div class="btn-group">
                    <button id="mse-gen-top" class="btn-primary">Generate Handover</button>
                    <button id="mse-reset" class="btn-chip">Reset</button>
                </div>
            </div>
            <div class="mse-demo-row" style="margin-top:12px">
                <div>
                    <label class="field-lbl" for="mse-age">Age</label>
                    <input type="number" id="mse-age" class="input" placeholder="e.g., 38">
                </div>
                <div>
                    <label class="field-lbl" for="mse-gender">Gender</label>
                    <input type="text" id="mse-gender" class="input" placeholder="e.g., Male, Female">
                </div>
                <div>
                    <label class="field-lbl" for="mse-indig">Indigenous Status</label>
                    <select id="mse-indig" class="input">
                        <option>Not Stated</option>
                        <option>Aboriginal</option>
                        <option>Torres Strait Islander</option>
                        <option>Both</option>
                        <option>Neither</option>
                    </select>
                </div>
            </div>
        </div>

        <!-- Restored Named Session Manager -->
        <div class="card">
            <h3 class="sec-hdr">Local Session Manager (Restored)</h3>
            <div class="row-2">
                <div class="btn-group" style="width:100%">
                    <input type="text" id="mse-sess-name" class="input" placeholder="Label (e.g. Bed 4 Review)">
                    <button id="mse-sess-save" class="btn-primary" style="white-space:nowrap">Save Slot</button>
                </div>
                <div class="btn-group" style="width:100%">
                    <select id="mse-sess-list" class="input"></select>
                    <button id="mse-sess-load" class="btn-chip">Load</button>
                    <button id="mse-sess-del" class="btn-link-danger">Delete</button>
                </div>
            </div>
        </div>

        <div id="mse-accordions" class="mse-acc-stack"></div>

        <div class="card hidden" id="mse-output-card">
            <div class="hdr-between">
                <h3 class="sec-hdr" style="margin:0;border:0;padding:0">Generated Handover Output</h3>
                <div class="btn-group">
                    <button class="btn-primary" id="copy-narrative">Copy Narrative</button>
                    <button class="btn-chip" id="copy-bullets">Copy Bullets</button>
                </div>
            </div>
            <div class="row-2" style="margin-top:12px">
                <div>
                    <div class="field-lbl">Narrative Summary</div>
                    <pre id="mse-out-narr" class="pre-box"></pre>
                </div>
                <div>
                    <div class="field-lbl">Structured Bullets</div>
                    <pre id="mse-out-bull" class="pre-box"></pre>
                </div>
            </div>
        </div>
    </div>`;

    const q = sel => container.querySelector(sel);
    const accHost = q('#mse-accordions');

    // Build accordions
    for (const [secTitle, subs] of Object.entries(schema.sections)) {
        const secId = secTitle.replace(/\s+/g, '-').toLowerCase();
        const details = document.createElement('details');
        details.className = 'card mse-details';
        if (secTitle === 'Behavior and Motor Activity') details.open = true;

        const sum = document.createElement('summary');
        sum.className = 'summary-hdr';
        sum.textContent = secTitle;
        details.appendChild(sum);

        const body = document.createElement('div');
        body.className = 'mse-body';

        for (const [subTitle, opts] of Object.entries(subs)) {
            const subId = subTitle.replace(/\s+/g, '-').toLowerCase();
            const subBlock = document.createElement('div');
            subBlock.className = 'mse-sub';

            if (opts === 'textarea' || opts === 'section-textarea') {
                subBlock.innerHTML = `<label class="field-lbl">${subTitle}</label>
                    <textarea class="input" rows="${opts === 'textarea' ? 2 : 2}" data-sec="${secId}" ${opts === 'section-textarea' ? 'data-elab="section"' : `data-sub="${subId}"`} placeholder="Observations / verbatim examples..."></textarea>`;
            } else if (Array.isArray(opts)) {
                const isRadio = RADIO_SUBSECTIONS.has(subTitle);
                const h = document.createElement('div');
                h.className = 'field-lbl';
                h.textContent = subTitle;
                subBlock.appendChild(h);

                const grid = document.createElement('div');
                grid.className = 'mse-opt-grid';
                for (const opt of opts) {
                    const cleanOpt = opt.replace(/[^a-zA-Z0-9]/g, '-');
                    const uid = `mse-${secId}-${subId}-${cleanOpt}`;
                    const defKey = Object.keys(schema.definitions).find(k => opt.startsWith(k) || k === opt.split('(')[0].split('/')[0].trim());
                    const defObj = defKey ? schema.definitions[defKey] : null;

                    const wrap = document.createElement('div');
                    wrap.className = 'mse-opt';
                    wrap.innerHTML = `<label class="chk-inline">
                        <input type="${isRadio ? 'radio' : 'checkbox'}" name="${isRadio ? `r-${secId}-${subId}` : uid}" value="${opt}" data-sec="${secId}" data-sub="${subId}" ${(subTitle === 'Suicidal Ideation' || subTitle === 'Homicidal Ideation') ? `data-risk="${subTitle.split(' ')[0].toLowerCase()}"` : ''}>
                        <span>${opt}</span>
                        ${defObj ? `<button type="button" class="info-btn" title="Definition">ⓘ</button>` : ''}
                    </label>
                    ${defObj ? `<div class="info-pop hidden"><strong>${defObj.def}</strong><br><em>${defObj.ex}</em></div>` : ''}`;
                    grid.appendChild(wrap);
                }
                subBlock.appendChild(grid);
            } else if (opts === 'risk-assessment-si' || opts === 'risk-assessment-hi') {
                const rType = opts.endsWith('si') ? 'suicidal' : 'homicidal';
                const fields = rType === 'suicidal'
                    ? ['Intent', 'Plan', 'Means', 'Protective Factors']
                    : ['Target', 'Plan', 'Means'];
                subBlock.id = `mse-risk-${rType}`;
                subBlock.className = 'risk-box hidden';
                subBlock.innerHTML = `<div class="field-lbl">${toSentenceCase(rType)} Documentation Details</div>` +
                    fields.map(f => `<div style="margin-top:6px"><label class="hint">${f}</label>
                        <input type="text" class="input" data-sec="${secId}" data-sub="${rType}-details" data-field="${f}" placeholder="${f}..."></div>`).join('');
            }
            body.appendChild(subBlock);
        }
        details.appendChild(body);
        accHost.appendChild(details);
    }

    const collectData = () => {
        const data = {
            demographics: {
                age: q('#mse-age').value,
                gender: q('#mse-gender').value,
                indigenousStatus: q('#mse-indig').value
            },
            mse: {}
        };
        accHost.querySelectorAll('[data-sec]').forEach(el => {
            const sec = el.dataset.sec;
            if (!data.mse[sec]) data.mse[sec] = {};
            if (el.dataset.elab === 'section') {
                if (el.value.trim()) data.mse[sec].sectionElaboration = el.value.trim();
                return;
            }
            const sub = el.dataset.sub;
            if (el.dataset.field) {
                if (!data.mse[sec][sub]) data.mse[sec][sub] = {};
                if (el.value.trim()) data.mse[sec][sub][el.dataset.field] = el.value.trim();
                return;
            }
            if ((el.type === 'checkbox' || el.type === 'radio') && el.checked) {
                if (!data.mse[sec][sub]) data.mse[sec][sub] = [];
                data.mse[sec][sub].push(el.value);
            } else if (el.tagName === 'TEXTAREA' && el.value.trim()) {
                data.mse[sec][sub] = el.value.trim();
            }
        });
        return data;
    };

    const clearInputs = () => {
        container.querySelectorAll('input[type="text"], input[type="number"], textarea').forEach(i => { if (i.id !== 'mse-sess-name') i.value = ''; });
        container.querySelectorAll('input[type="checkbox"], input[type="radio"]').forEach(i => i.checked = false);
        q('#mse-indig').selectedIndex = 0;
        q('#mse-risk-suicidal')?.classList.add('hidden');
        q('#mse-risk-homicidal')?.classList.add('hidden');
    };

    const applyData = (data) => {
        clearInputs();
        if (!data) return;
        if (data.demographics) {
            q('#mse-age').value = data.demographics.age || '';
            q('#mse-gender').value = data.demographics.gender || '';
            q('#mse-indig').value = data.demographics.indigenousStatus || 'Not Stated';
        }
        for (const [sec, secObj] of Object.entries(data.mse || {})) {
            for (const [sub, val] of Object.entries(secObj)) {
                if (sub === 'sectionElaboration') {
                    const ta = accHost.querySelector(`[data-sec="${sec}"][data-elab="section"]`);
                    if (ta) ta.value = val;
                } else if (Array.isArray(val)) {
                    val.forEach(v => {
                        const inp = accHost.querySelector(`[data-sec="${sec}"][data-sub="${sub}"][value="${CSS.escape(v)}"]`);
                        if (inp) {
                            inp.checked = true;
                            if (inp.dataset.risk && v === 'Present') {
                                q(`#mse-risk-${inp.dataset.risk}`)?.classList.remove('hidden');
                            }
                        }
                    });
                } else if (typeof val === 'object') {
                    for (const [fk, fv] of Object.entries(val)) {
                        const inp = accHost.querySelector(`[data-sec="${sec}"][data-sub="${sub}"][data-field="${CSS.escape(fk)}"]`);
                        if (inp) inp.value = fv;
                    }
                } else if (typeof val === 'string') {
                    const ta = accHost.querySelector(`[data-sec="${sec}"][data-sub="${sub}"]`);
                    if (ta) ta.value = val;
                }
            }
        }
    };

    const buildOutput = (data) => {
        const lines = [];
        const d = data.demographics;
        const m = data.mse;
        let intro = `This is a ${d.age || '[age]'}-year-old ${d.gender ? d.gender.toLowerCase() : '[gender]'}.`;
        if (d.indigenousStatus && d.indigenousStatus !== 'Not Stated' && d.indigenousStatus !== 'Neither') {
            intro += ` Identifies as ${d.indigenousStatus}.`;
        }
        lines.push(intro);

        const bullets = [];
        if (d.age || d.gender) bullets.push(`Demographics: ${d.age || '?'}yo ${d.gender || ''}${d.indigenousStatus !== 'Not Stated' ? ` (${d.indigenousStatus})` : ''}`);

        for (const secTitle of Object.keys(schema.sections)) {
            const secId = secTitle.replace(/\s+/g, '-').toLowerCase();
            const secObj = m[secId];
            if (!secObj || !Object.keys(secObj).length) continue;
            const secParts = [];
            for (const [sub, val] of Object.entries(secObj)) {
                if (sub === 'sectionElaboration') {
                    secParts.push(`Notes: ${val}`);
                } else if (Array.isArray(val) && val.length) {
                    secParts.push(`${toSentenceCase(sub.replace(/-/g, ' '))}: ${formatList(val)}`);
                } else if (typeof val === 'object') {
                    const kv = Object.entries(val).map(([k, v]) => `${k}: ${v}`).join('; ');
                    if (kv) secParts.push(`${toSentenceCase(sub.replace(/-/g, ' '))} (${kv})`);
                } else if (typeof val === 'string') {
                    secParts.push(`${toSentenceCase(sub.replace(/-/g, ' '))}: "${val}"`);
                }
            }
            if (secParts.length) {
                bullets.push(`• ${secTitle}: ${secParts.join(' | ')}`);
                lines.push(`${secTitle}: ${secParts.join('; ')}.`);
            }
        }
        return { narrative: lines.join(' '), bullets: bullets.join('\n') };
    };

    const refreshSessions = () => {
        const all = JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}');
        const sel = q('#mse-sess-list');
        const keys = Object.keys(all);
        sel.innerHTML = keys.length
            ? keys.map(k => `<option value="${k}">${k}</option>`).join('')
            : '<option value="">No saved slots</option>';
    };

    accHost.addEventListener('click', e => {
        const btn = e.target.closest('.info-btn');
        if (!btn) return;
        e.preventDefault();
        btn.closest('.mse-opt').querySelector('.info-pop')?.classList.toggle('hidden');
    });

    container.addEventListener('change', e => {
        if (e.target.dataset?.risk) {
            const box = q(`#mse-risk-${e.target.dataset.risk}`);
            if (box) box.classList.toggle('hidden', e.target.value !== 'Present');
        }
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(collectData()));
    });

    q('#mse-gen-top').addEventListener('click', () => {
        const out = buildOutput(collectData());
        q('#mse-out-narr').textContent = out.narrative;
        q('#mse-out-bull').textContent = out.bullets;
        q('#mse-output-card').classList.remove('hidden');
        q('#mse-output-card').scrollIntoView({ behavior: 'smooth' });
    });

    q('#mse-reset').addEventListener('click', () => {
        clearInputs();
        localStorage.removeItem(AUTOSAVE_KEY);
        q('#mse-output-card').classList.add('hidden');
    });

    q('#mse-sess-save').addEventListener('click', () => {
        const name = q('#mse-sess-name').value.trim();
        if (!name) return;
        const all = JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}');
        all[name] = collectData();
        localStorage.setItem(SESSIONS_KEY, JSON.stringify(all));
        q('#mse-sess-name').value = '';
        refreshSessions();
    });

    q('#mse-sess-load').addEventListener('click', () => {
        const name = q('#mse-sess-list').value;
        if (!name) return;
        const all = JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}');
        if (all[name]) applyData(all[name]);
    });

    q('#mse-sess-del').addEventListener('click', () => {
        const name = q('#mse-sess-list').value;
        if (!name) return;
        const all = JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}');
        delete all[name];
        localStorage.setItem(SESSIONS_KEY, JSON.stringify(all));
        refreshSessions();
    });

    const wireCopy = (btnId, srcId) => {
        q(btnId).addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(q(srcId).textContent);
                const old = q(btnId).textContent;
                q(btnId).textContent = 'Copied!';
                setTimeout(() => { q(btnId).textContent = old; }, 1500);
            } catch (err) {
                // The person pressed copy and believes the handover is on their clipboard. Tell them
                // it is not. Record the failure WITHOUT the text: it is clinical free text.
                q(btnId).textContent = 'Copy failed — select the text manually';
                setTimeout(() => { q(btnId).textContent = 'Copy'; }, 3000);
                recordIncident({
                    severity: SEVERITY.DEGRADED, code: CODE.CLIPBOARD_FAILED,
                    message: 'Clipboard write was refused by the browser', error: err,
                    context: { target: btnId, characters: q(srcId).textContent.length }
                });
            }
        });
    };
    wireCopy('#copy-narrative', '#mse-out-narr');
    wireCopy('#copy-bullets', '#mse-out-bull');

    // Hydrate autosave & sessions
    refreshSessions();
    try {
        const saved = JSON.parse(localStorage.getItem(AUTOSAVE_KEY) || 'null');
        if (saved) applyData(saved);
    } catch (err) {
        // Autosaved work could not be restored. Record the failure and its size only — never the
        // content, which is clinical free text (see the privacy rule in engine/incident_log.mjs).
        recordIncident({
            severity: SEVERITY.DEGRADED, code: CODE.LOCAL_LOAD_FAILED,
            message: 'Autosaved examination could not be restored', error: err,
            context: { key: 'autosave', bytes: (localStorage.getItem(AUTOSAVE_KEY) || '').length }
        });
    }
}
