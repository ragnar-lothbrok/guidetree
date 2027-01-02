// The demo page: pick a sample, walk through it, and watch the map fill in.
import { drawMap } from './trail-map.js';

const demo = document.getElementById('demo');
const map = document.getElementById('map');
const trails = [...document.querySelectorAll('.trailhead')];
let widget;

const draw = () => { if (widget?.session) drawMap(map, widget.session); };
demo.addEventListener('guidetree:ready', () => setTimeout(draw)); // "ready" can come before mount returns
demo.addEventListener('guidetree:step', draw);
demo.addEventListener('click', () => setTimeout(draw)); // a language button changes the words but not the step
demo.addEventListener('guidetree:error', () => { map.textContent = 'The map appears when the guide has loaded.'; });

function show(name) {
  widget?.destroy();
  widget = window.guidetree.mount(demo, { guide: `samples/${name}.json`, language: name.split('.')[1] });
  trails.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.file === name)));
  document.getElementById('edit').href = `editor/#sample=${name}`;
}
trails.forEach((b) => b.addEventListener('click', () => show(b.dataset.file)));

const linked = /^#guidetree=([\w-]+)\//.exec(location.hash)?.[1];
show({ warranty: 'warranty', club: 'club', 'wifi-hi': 'wifi.hi', printer: 'printer', 'printer-help': 'printer' }[linked] || 'wifi');
