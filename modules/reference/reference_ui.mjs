// Module 3: Secondary Psychosis & Catatonia Literature Reference (Pure Cited Lookup)
// Non-scoring educational reference distilled from peer-reviewed meta-analyses and cohorts.

export function mountReference(container, refData) {
    container.innerHTML = `
    <div class="ref-wrap">
        <div class="card">
            <div class="hdr-between">
                <div>
                    <h2 class="sec-hdr" style="margin:0;border:0;padding:0">${refData.title}</h2>
                    <p class="hint">${refData.scope_note}</p>
                </div>
                <input type="search" id="ref-search" class="input" style="max-width:280px" placeholder="Filter by feature, OR, NMDAR, catatonia...">
            </div>
        </div>
        <div id="ref-sections" class="mse-acc-stack"></div>
    </div>`;

    const host = container.querySelector('#ref-sections');
    const search = container.querySelector('#ref-search');

    const render = (term = '') => {
        const t = term.trim().toLowerCase();
        host.innerHTML = refData.sections.map(sec => {
            const rows = sec.rows.filter(r => !t || JSON.stringify(r).toLowerCase().includes(t) || sec.title.toLowerCase().includes(t));
            if (!rows.length) return '';
            return `<div class="card">
                <h3 class="sec-hdr">${sec.title}</h3>
                <p class="hint" style="margin-bottom:10px">${sec.summary}</p>
                <div class="table-wrap">
                    <table class="ref-table">
                        <thead><tr><th>Feature / Cohort</th><th>Primary Association</th><th>Secondary / Medical Association</th><th>Literature Context &amp; Citation</th></tr></thead>
                        <tbody>
                            ${rows.map(r => `<tr>
                                <td><strong>${r.feature}</strong></td>
                                <td>${r.primary_assoc}</td>
                                <td>${r.secondary_assoc}</td>
                                <td>${r.clinical_note}<div class="hint" style="margin-top:4px">${r.citation}</div></td>
                            </tr>`).join('')}
                        </tbody>
                    </table>
                </div>
            </div>`;
        }).join('') || '<div class="card hint">No matching literature entries.</div>';
    };

    search.addEventListener('input', e => render(e.target.value));
    render();
}
