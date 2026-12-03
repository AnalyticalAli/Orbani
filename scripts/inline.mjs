// Produces a single self-contained standalone/ai-orb-demo.html that opens by double-click.
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
const html = readFileSync('index.html', 'utf8');
const js = readFileSync('standalone/demo.bundle.js', 'utf8').replace(/<\/script/gi, '<\\/script');
writeFileSync('standalone/ai-orb-demo.html', html.replace('<script type="module" src="/src/demo.js"></script>', () => `<script>${js}</script>`));
rmSync('standalone/demo.bundle.js');
