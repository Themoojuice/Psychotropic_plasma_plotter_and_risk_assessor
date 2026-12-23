// Writes docs/ANCHOR_REPORT.md: how the live model compares with every literature anchor.
// Usage:  npm run anchors:report      (re-run after changing constants, equations or anchors)

import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../tests/helpers/legacy_adapter.mjs';
import { renderAnchorReport } from '../tests/helpers/anchor_report.mjs';

const out = path.join(ROOT, 'docs', 'ANCHOR_REPORT.md');
fs.writeFileSync(out, renderAnchorReport());
console.log(`Wrote ${path.relative(ROOT, out)}`);
