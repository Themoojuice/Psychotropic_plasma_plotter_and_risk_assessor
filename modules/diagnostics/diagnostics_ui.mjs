// DIAGNOSTICS PANEL
//
// Shows what has gone wrong in this browser and gets it to someone who can fix it.
//
// It lives in the page shell rather than inside a tab, so it is still there when a tab fails to
// mount — which is exactly when it is needed.
//
// There is no server, so the loop has one human step: the person exports the report and hands it
// over. Two routes out, both one click:
//   • Copy or download the report, then paste or attach it into a chat with an AI agent.
//   • Open a prefilled GitHub issue. The repository's agents can already read issues, so the report
//     lands where work on this project is picked up.

import { buildReport, buildIssueUrl, getIncidents, clearIncidents, onIncident, SEVERITY, REPO } from '../../engine/incident_log.mjs';

const SEVERITY_LABEL = {
    [SEVERITY.ERROR]: 'Error',
    [SEVERITY.SUSPECT]: 'Possibly wrong output',
    [SEVERITY.DEGRADED]: 'Working, but not as intended'
};

const ymd = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

export function mountDiagnostics(container) {
    container.innerHTML = `
    <details class="card" id="diag-card">
        <summary style="cursor:pointer;font-weight:600">
            Diagnostics &amp; problem reporting <span id="diag-badge" class="lbl-muted"></span>
        </summary>
        <div style="margin-top:10px">
            <p class="hint" id="diag-blurb"></p>
            <div id="diag-list" style="margin:10px 0"></div>
            <div class="btn-group" style="flex-wrap:wrap;gap:6px">
                <button class="btn-chip" id="diag-copy">Copy report</button>
                <button class="btn-chip" id="diag-download">Download report</button>
                <button class="btn-chip" id="diag-issue">Open a GitHub issue</button>
                <button class="btn-chip" id="diag-clear">Clear log</button>
            </div>
            <p class="hint" style="margin-top:10px">
                The report describes what failed, the regimen on screen, and your browser. It carries no patient
                identifiers and nothing typed into the handover scribe. Please read it before sharing it.
            </p>
        </div>
    </details>`;

    const q = sel => container.querySelector(sel);
    const badge = q('#diag-badge');
    const list = q('#diag-list');
    const blurb = q('#diag-blurb');
    const card = q('#diag-card');

    const flash = (btn, text) => {
        const old = btn.textContent;
        btn.textContent = text;
        setTimeout(() => { btn.textContent = old; }, 1600);
    };

    function refresh(incidents = getIncidents()) {
        const total = incidents.reduce((n, i) => n + i.count, 0);
        const suspect = incidents.filter(i => i.severity === SEVERITY.SUSPECT).reduce((n, i) => n + i.count, 0);

        badge.textContent = total === 0 ? '— nothing recorded' : `— ${total} recorded${suspect ? `, ${suspect} affecting displayed numbers` : ''}`;
        badge.style.color = suspect ? 'var(--danger, #e5484d)' : '';

        blurb.textContent = total === 0
            ? 'Nothing has gone wrong in this browser. If something looks wrong anyway, open an issue and describe what you expected.'
            : 'Something went wrong while you were using this. Sending the report lets it be reproduced and fixed.';

        if (!incidents.length) {
            list.innerHTML = '';
            return;
        }
        list.innerHTML = incidents
            .slice()
            .sort((a, b) => b.lastSeen.localeCompare(a.lastSeen))
            .map(i => `
                <div style="border-left:3px solid ${i.severity === SEVERITY.SUSPECT ? 'var(--danger,#e5484d)' : 'var(--border,#888)'};padding:4px 0 4px 10px;margin-bottom:8px">
                    <div style="font-size:0.85em"><strong>${SEVERITY_LABEL[i.severity] ?? i.severity}</strong> · <code>${i.code}</code>${i.count > 1 ? ` · ${i.count}×` : ''}</div>
                    <div class="hint" style="margin:2px 0 0">${i.message.replace(/</g, '&lt;')}</div>
                    <div class="hint" style="font-size:0.78em;opacity:0.75">last seen ${new Date(i.lastSeen).toLocaleString('en-AU')}</div>
                </div>`)
            .join('');
    }

    q('#diag-copy').addEventListener('click', async () => {
        const { markdown } = buildReport();
        try {
            await navigator.clipboard.writeText(markdown);
            flash(q('#diag-copy'), 'Copied');
        } catch {
            // Clipboard is blocked without a secure context or a user gesture. Fall back to a download
            // rather than leaving the person with a button that does nothing.
            download(markdown);
            flash(q('#diag-copy'), 'Downloaded instead');
        }
    });

    const download = markdown => {
        const blob = new Blob([markdown], { type: 'text/markdown' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `psych-plotter-diagnostics-${ymd()}.md`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    };

    q('#diag-download').addEventListener('click', () => {
        download(buildReport().markdown);
        flash(q('#diag-download'), 'Downloaded');
    });

    q('#diag-issue').addEventListener('click', () => {
        window.open(buildIssueUrl(buildReport()), '_blank', 'noopener');
    });

    q('#diag-clear').addEventListener('click', () => {
        clearIncidents();
        refresh([]);
        flash(q('#diag-clear'), 'Cleared');
    });

    // Open the panel by itself the first time something is recorded that may have affected a number
    // on screen. Everything else waits to be looked for.
    onIncident(incidents => {
        refresh(incidents);
        if (!card.open && incidents.some(i => i.severity === SEVERITY.SUSPECT)) card.open = true;
    });

    refresh();
    return { refresh, repo: REPO };
}
