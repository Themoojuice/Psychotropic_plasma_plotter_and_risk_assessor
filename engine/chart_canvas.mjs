// Zero-Dependency High-DPI Canvas 2D Time-Series Chart Renderer
// Supports shaded bands (therapeutic ranges, 5th-95th IIV envelopes), reference rails,
// linear/log Y axes, and synchronized hover/touch crosshair across multiple stacked charts.

export class TimeSeriesCanvas {
    constructor(canvas, options = {}) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.options = {
            yLabel: '',
            yMin: 0,
            yMax: null,
            logScale: false,
            padding: { top: 20, right: 20, bottom: 32, left: 56 },
            ...options
        };
        this.data = {
            timestampsMs: [],
            series: [],    // [{ label, values, color, width, dash, fillBandTo }]
            bands: [],     // [{ yMin, yMax, color, borderColor, label }]
            hLines: [],    // [{ y, color, dash, label }]
            vLines: []     // [{ timestampMs, color, dash, label }]
        };
        this.hoverIndex = null;
        this.onHover = null;

        this._bindEvents();
    }

    _bindEvents() {
        const handleMove = (clientX) => {
            const rect = this.canvas.getBoundingClientRect();
            const x = clientX - rect.left;
            const idx = this._xToIndex(x, rect.width);
            if (this.onHover) this.onHover(idx);
            else this.setHoverIndex(idx);
        };
        this.canvas.addEventListener('mousemove', e => handleMove(e.clientX));
        this.canvas.addEventListener('mouseleave', () => {
            if (this.onHover) this.onHover(null);
            else this.setHoverIndex(null);
        });
        this.canvas.addEventListener('touchmove', e => {
            if (e.touches.length > 0) handleMove(e.touches[0].clientX);
        }, { passive: true });
    }

    setData(data, optionsPatch = {}) {
        this.data = data;
        Object.assign(this.options, optionsPatch);
        this.render();
    }

    setHoverIndex(idx) {
        this.hoverIndex = idx;
        this.render();
    }

    _xToIndex(cssX, cssW) {
        const ts = this.data.timestampsMs;
        if (!ts || ts.length < 2) return null;
        const { left, right } = this.options.padding;
        const plotW = cssW - left - right;
        if (cssX < left || cssX > cssW - right || plotW <= 0) return null;
        const frac = (cssX - left) / plotW;
        const targetMs = ts[0] + frac * (ts[ts.length - 1] - ts[0]);
        // Binary search closest index
        let lo = 0, hi = ts.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (ts[mid] < targetMs) lo = mid + 1;
            else hi = mid;
        }
        if (lo > 0 && Math.abs(ts[lo - 1] - targetMs) < Math.abs(ts[lo] - targetMs)) return lo - 1;
        return lo;
    }

    _computeYBounds() {
        let yMin = this.options.yMin;
        let yMax = this.options.yMax;

        const allVals = [];
        for (const s of this.data.series) {
            for (const v of s.values) {
                if (v !== null && v !== undefined && Number.isFinite(v)) allVals.push(v);
            }
        }
        if (yMax === null || yMax === undefined) {
            const maxData = allVals.length ? Math.max(...allVals) : 10;
            yMax = Math.max(maxData * 1.15, 10);
        }
        if (yMin === null || yMin === undefined) {
            const minData = allVals.length ? Math.min(...allVals, -12) : -15;
            yMin = Math.min(minData * 1.15, -12);
        }
        if (this.options.logScale) {
            yMin = Math.max(0.5, yMin > 0 ? yMin : 0.5);
            yMax = Math.max(yMin * 10, yMax);
        }
        return { yMin, yMax };
    }

    render() {
        const dpr = window.devicePixelRatio || 1;
        const rect = this.canvas.getBoundingClientRect();
        const w = Math.max(260, Math.floor(rect.width));
        const h = Math.max(180, Math.floor(rect.height));

        if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
            this.canvas.width = Math.floor(w * dpr);
            this.canvas.height = Math.floor(h * dpr);
        }

        const ctx = this.ctx;
        ctx.save();
        ctx.scale(dpr, dpr);

        const styles = getComputedStyle(document.documentElement);
        const bg = styles.getPropertyValue('--chart-bg').trim() || '#0f172a';
        const gridColor = styles.getPropertyValue('--chart-grid').trim() || 'rgba(148,163,184,0.16)';
        const textColor = styles.getPropertyValue('--chart-text').trim() || '#94a3b8';
        const axisColor = styles.getPropertyValue('--chart-axis').trim() || '#334155';

        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const { top, right, bottom, left } = this.options.padding;
        const plotW = w - left - right;
        const plotH = h - top - bottom;

        const ts = this.data.timestampsMs || [];
        if (ts.length < 2) {
            ctx.fillStyle = textColor;
            ctx.font = '13px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Add a dose or choose a clinical preset to plot', w / 2, h / 2);
            ctx.restore();
            return;
        }

        const tMin = ts[0];
        const tMax = ts[ts.length - 1];
        const { yMin, yMax } = this._computeYBounds();

        const xOf = t => left + ((t - tMin) / Math.max(1, tMax - tMin)) * plotW;
        const yOf = val => {
            if (this.options.logScale) {
                const lv = Math.log10(Math.max(yMin, val));
                const lMin = Math.log10(yMin);
                const lMax = Math.log10(yMax);
                return top + plotH - ((lv - lMin) / Math.max(1e-6, lMax - lMin)) * plotH;
            }
            return top + plotH - ((val - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;
        };

        // Clip region for bands & curves
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, plotW, plotH);
        ctx.clip();

        // 1. Shaded horizontal reference bands
        for (const b of (this.data.bands || [])) {
            const yTop = yOf(Math.min(yMax, b.yMax));
            const yBot = yOf(Math.max(yMin, b.yMin));
            ctx.fillStyle = b.color;
            ctx.fillRect(left, yTop, plotW, Math.max(0, yBot - yTop));
            if (b.borderColor) {
                ctx.strokeStyle = b.borderColor;
                ctx.lineWidth = 1;
                ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(left, yTop); ctx.lineTo(left + plotW, yTop);
                ctx.moveTo(left, yBot); ctx.lineTo(left + plotW, yBot);
                ctx.stroke();
                ctx.setLineDash([]);
            }
            if (b.label) {
                ctx.fillStyle = b.labelColor || textColor;
                ctx.font = '600 10px system-ui, sans-serif';
                ctx.textAlign = 'right';
                ctx.fillText(b.label, left + plotW - 6, yTop + 12);
            }
        }

        // 2. Grid lines (Y)
        const yTicks = this.options.logScale ? [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter(v => v >= yMin && v <= yMax) : (() => {
            const count = 5;
            const arr = [];
            for (let k = 0; k <= count; k++) arr.push(yMin + (k / count) * (yMax - yMin));
            return arr;
        })();

        ctx.strokeStyle = gridColor;
        ctx.lineWidth = 1;
        for (const yv of yTicks) {
            const yy = yOf(yv);
            ctx.beginPath();
            ctx.moveTo(left, yy);
            ctx.lineTo(left + plotW, yy);
            ctx.stroke();
        }

        // 3. Horizontal reference lines (e.g., AGNP alert, RODOC rails, 0-line)
        // Draw all lines first, then place labels with collision avoidance
        // (stagger x-positions when space permits; skip colliding labels on narrow viewports).
        const visibleHLines = [];
        for (const hl of (this.data.hLines || [])) {
            if (hl.y < yMin || hl.y > yMax) continue;
            const yy = yOf(hl.y);
            ctx.strokeStyle = hl.color;
            ctx.lineWidth = hl.width || 1.3;
            ctx.setLineDash(hl.dash || [6, 4]);
            ctx.beginPath();
            ctx.moveTo(left, yy);
            ctx.lineTo(left + plotW, yy);
            ctx.stroke();
            ctx.setLineDash([]);
            if (hl.label) visibleHLines.push({ hl, yy });
        }

        const placedLabels = [];
        const labelPadX = 12;
        const maxRightX = left + plotW - 4;
        ctx.font = '600 10px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';

        for (const { hl, yy } of visibleHLines) {
            const textW = ctx.measureText(hl.label).width;
            const ly = Math.max(top + 11, Math.min(top + plotH - 3, yy - 4));
            const y1 = ly - 9;
            const y2 = ly + 2;

            let lx = left + 6;
            let fits = true;
            for (let attempt = 0; attempt < placedLabels.length + 1; attempt++) {
                const blocker = placedLabels.find(
                    p => !(lx + textW + labelPadX <= p.x1 || lx >= p.x2 + labelPadX || y2 <= p.y1 || y1 >= p.y2)
                );
                if (!blocker) break;
                lx = blocker.x2 + labelPadX;
                if (lx + textW > maxRightX) {
                    fits = false;
                    break;
                }
            }
            if (!fits) continue;

            ctx.fillStyle = hl.color;
            ctx.fillText(hl.label, lx, ly);
            placedLabels.push({ x1: lx, y1, x2: lx + textW, y2 });
        }

        // 4. Shaded envelope polygons (e.g., 5th-95th IIV ribbon)
        for (const env of (this.data.envelopes || [])) {
            if (!env.upper || !env.lower) continue;
            ctx.fillStyle = env.color;
            ctx.beginPath();
            let started = false;
            for (let i = 0; i < ts.length; i++) {
                const v = env.upper[i];
                if (v === null || !Number.isFinite(v)) continue;
                const xx = xOf(ts[i]);
                const yy = yOf(v);
                if (!started) { ctx.moveTo(xx, yy); started = true; }
                else ctx.lineTo(xx, yy);
            }
            for (let i = ts.length - 1; i >= 0; i--) {
                const v = env.lower[i];
                if (v === null || !Number.isFinite(v)) continue;
                ctx.lineTo(xOf(ts[i]), yOf(v));
            }
            ctx.closePath();
            ctx.fill();
        }

        // 5. Data curves
        for (const s of this.data.series) {
            ctx.strokeStyle = s.color;
            ctx.lineWidth = s.width || 2.2;
            ctx.setLineDash(s.dash || []);
            ctx.beginPath();
            let penDown = false;
            for (let i = 0; i < ts.length; i++) {
                const v = s.values[i];
                if (v === null || v === undefined || !Number.isFinite(v) || (this.options.logScale && v <= 0.1)) {
                    penDown = false;
                    continue;
                }
                const xx = xOf(ts[i]);
                const yy = yOf(v);
                if (!penDown) { ctx.moveTo(xx, yy); penDown = true; }
                else ctx.lineTo(xx, yy);
            }
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // 5b. Vertical reference lines (e.g., NOW marker)
        const resolveColor = (c, fallback) => {
            if (!c) return fallback;
            if (typeof c === 'string' && c.startsWith('var(') && c.endsWith(')')) {
                const resolved = styles.getPropertyValue(c.slice(4, -1).trim()).trim();
                return resolved || fallback;
            }
            return c;
        };
        const visibleVLines = [];
        const defaultVColor = styles.getPropertyValue('--chart-now').trim() || 'rgba(148,163,184,0.65)';
        const defaultVLabelColor = styles.getPropertyValue('--chart-now-label').trim() || textColor;
        for (const vl of (this.data.vLines || [])) {
            if (!Number.isFinite(vl.timestampMs) || vl.timestampMs < tMin || vl.timestampMs > tMax) continue;
            const vx = xOf(vl.timestampMs);
            const vColor = resolveColor(vl.color, defaultVColor);
            ctx.strokeStyle = vColor;
            ctx.lineWidth = vl.width || 1.25;
            ctx.setLineDash(vl.dash || [4, 4]);
            ctx.beginPath();
            ctx.moveTo(vx, top);
            ctx.lineTo(vx, top + plotH);
            ctx.stroke();
            ctx.setLineDash([]);
            if (vl.label) {
                visibleVLines.push({
                    vx,
                    label: vl.label,
                    color: resolveColor(vl.labelColor, vl.color ? vColor : defaultVLabelColor)
                });
            }
        }

        // 6. Synchronized hover crosshair
        if (this.hoverIndex !== null && this.hoverIndex >= 0 && this.hoverIndex < ts.length) {
            const hx = xOf(ts[this.hoverIndex]);
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(hx, top);
            ctx.lineTo(hx, top + plotH);
            ctx.stroke();
            ctx.setLineDash([]);

            for (const s of this.data.series) {
                const v = s.values[this.hoverIndex];
                if (v === null || v === undefined || !Number.isFinite(v)) continue;
                if (this.options.logScale && v <= 0.1) continue;
                ctx.fillStyle = s.color;
                ctx.beginPath();
                ctx.arc(hx, yOf(v), 3.8, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        ctx.restore(); // end clip

        // 6b. Vertical reference line labels in top margin (avoids overlapping curves & hLine labels)
        if (visibleVLines.length) {
            ctx.font = '700 10px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            for (const vl of visibleVLines) {
                const textW = ctx.measureText(vl.label).width;
                const halfW = textW / 2 + 2;
                const lx = Math.max(left + halfW, Math.min(left + plotW - halfW, vl.vx));
                ctx.fillStyle = vl.color;
                ctx.fillText(vl.label, lx, top - 4);
            }
        }

        // 7. Axes & tick labels
        ctx.strokeStyle = axisColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(left, top);
        ctx.lineTo(left, top + plotH);
        ctx.lineTo(left + plotW, top + plotH);
        ctx.stroke();

        ctx.fillStyle = textColor;
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (const yv of yTicks) {
            const yy = yOf(yv);
            const label = Math.abs(yv) >= 10 || yv === 0 ? yv.toFixed(0) : yv.toFixed(1);
            ctx.fillText(label, left - 6, yy);
        }

        // X axis ticks (5 evenly spaced dates)
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const xCount = Math.min(6, Math.max(3, Math.floor(plotW / 110)));
        const spanDays = (tMax - tMin) / 86400000;
        for (let k = 0; k <= xCount; k++) {
            const tVal = tMin + (k / xCount) * (tMax - tMin);
            const d = new Date(tVal);
            const lbl = spanDays <= 4
                ? d.toLocaleDateString('en-AU', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', hour12: false })
                : d.toLocaleDateString('en-AU', { day: '2-digit', month: 'short' });
            ctx.fillText(lbl, xOf(tVal), top + plotH + 8);
        }

        // Y-axis rotated label
        if (this.options.yLabel) {
            ctx.save();
            ctx.translate(14, top + plotH / 2);
            ctx.rotate(-Math.PI / 2);
            ctx.textAlign = 'center';
            ctx.font = '600 11px system-ui, sans-serif';
            ctx.fillText(this.options.yLabel, 0, 0);
            ctx.restore();
        }

        ctx.restore();
    }
}
