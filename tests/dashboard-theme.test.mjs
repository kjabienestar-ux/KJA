import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import postcss from 'postcss';

const html = fs.readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
const js = fs.readFileSync(new URL('../assets/js/dashboard-theme.js', import.meta.url), 'utf8');
const themeCss = postcss.parse(fs.readFileSync(new URL('../assets/css/paginas/dashboard-theme.css', import.meta.url), 'utf8'));
const themePalette = new Map();

themeCss.walkRules(rule => {
  if (rule.selector.trim() !== ':root') return;
  rule.walkDecls(/^--kja-theme-palette-/, declaration => {
    themePalette.set(declaration.prop, declaration.value);
  });
});

function resolveThemePalette(value) {
  const match = /^var\((--kja-theme-palette-[\w-]+)\)$/.exec(value.trim());
  return match ? themePalette.get(match[1]) ?? value : value;
}

function darkDeclaration(selectorPart, property) {
  const values = [];
  themeCss.walkRules(rule => {
    if (!rule.selector.includes('html[data-theme="dark"]') || !rule.selector.includes(selectorPart)) return;
    rule.walkDecls(property, declaration => {
      values.push(declaration.value);
      const resolved = resolveThemePalette(declaration.value);
      if (resolved !== declaration.value) values.push(resolved);
    });
  });
  return values;
}

function createDom() {
  return new JSDOM(html, {runScripts: 'outside-only', url: 'https://portal.example/dashboard.html'});
}

test('the appearance controls sit in the sidebar footer and expose their selected state', () => {
  const dom = createDom();
  const {document, Node} = dom.window;
  const switcher = document.getElementById('theme-switcher');
  const mobileToggle = document.getElementById('mobile-theme-toggle');
  const collapseToggle = document.getElementById('admin-rail-toggle');
  const sessionActions = document.getElementById('sidebar-session-actions');

  assert.equal(switcher.parentElement.id, 'sidebar');
  assert.equal(mobileToggle.closest('#portal').id, 'portal');
  assert.ok(collapseToggle.compareDocumentPosition(switcher) & Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(switcher.compareDocumentPosition(sessionActions) & Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(document.getElementById('login-theme-toggle').closest('#access').id, 'access');

  dom.window.eval(js);
  assert.equal(document.querySelector('[data-theme-choice="light"]').getAttribute('aria-pressed'), 'true');
  assert.equal(document.querySelector('[data-theme-choice="dark"]').getAttribute('aria-pressed'), 'false');
  assert.equal(document.getElementById('login-theme-toggle').getAttribute('aria-label'), 'Cambiar a modo oscuro');
  dom.window.close();
});

test('switching themes updates the page, browser tint and persisted preference', () => {
  const dom = createDom();
  const {document, localStorage} = dom.window;
  dom.window.eval(js);

  document.querySelector('[data-theme-choice="dark"]').click();
  assert.equal(document.documentElement.dataset.theme, 'dark');
  assert.equal(document.querySelector('meta[name="theme-color"]').content, '#071726');
  assert.equal(document.querySelector('[data-theme-choice="dark"]').getAttribute('aria-pressed'), 'true');
  assert.equal(document.querySelector('[data-theme-choice="light"]').getAttribute('aria-pressed'), 'false');
  assert.equal(localStorage.getItem('kja-dashboard-theme'), 'dark');
  assert.equal(document.getElementById('mobile-theme-toggle').getAttribute('aria-pressed'), 'true');
  assert.equal(document.getElementById('login-theme-toggle').getAttribute('aria-pressed'), 'true');
  assert.equal(document.querySelector('[data-theme-toggle-label]').textContent, 'Claro');

  document.getElementById('login-theme-toggle').click();
  assert.equal(document.documentElement.dataset.theme, 'light');
  assert.equal(document.querySelector('meta[name="theme-color"]').content, '#f4f1ec');
  assert.equal(document.querySelector('[data-theme-choice="light"]').getAttribute('aria-pressed'), 'true');
  assert.equal(document.getElementById('login-theme-toggle').getAttribute('aria-label'), 'Cambiar a modo oscuro');
  assert.equal(localStorage.getItem('kja-dashboard-theme'), 'light');
  dom.window.close();
});

test('the mobile theme toggle switches and persists the selected theme', () => {
  const dom = createDom();
  const {document, localStorage} = dom.window;
  dom.window.eval(js);

  const toggle = document.getElementById('mobile-theme-toggle');
  toggle.click();
  assert.equal(document.documentElement.dataset.theme, 'dark');
  assert.equal(toggle.getAttribute('aria-pressed'), 'true');
  assert.equal(localStorage.getItem('kja-dashboard-theme'), 'dark');

  toggle.click();
  assert.equal(document.documentElement.dataset.theme, 'light');
  assert.equal(toggle.getAttribute('aria-pressed'), 'false');
  assert.equal(localStorage.getItem('kja-dashboard-theme'), 'light');
  dom.window.close();
});

test('the saved theme is restored when the dashboard loads', () => {
  const dom = createDom();
  dom.window.localStorage.setItem('kja-dashboard-theme', 'dark');
  dom.window.eval(js);

  assert.equal(dom.window.document.documentElement.dataset.theme, 'dark');
  assert.equal(dom.window.document.querySelector('[data-theme-choice="dark"]').getAttribute('aria-pressed'), 'true');
  dom.window.close();
});

test('the saved theme is applied before the dashboard stylesheets are painted', () => {
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    url: 'https://portal.example/dashboard.html',
    beforeParse(window) {
      window.localStorage.setItem('kja-dashboard-theme', 'dark');
    }
  });

  assert.equal(dom.window.document.documentElement.dataset.theme, 'dark');
  assert.equal(dom.window.document.querySelector('meta[name="theme-color"]').content, '#071726');
  dom.window.close();
});

test('dark home surfaces and controls stay legible and the login card uses blue', () => {
  assert.ok(darkDeclaration('#portal', '--navy').includes('var(--text-strong)'));
  assert.ok(darkDeclaration('#portal', '--sidebar-ink').includes('var(--text-body)'));
  assert.ok(darkDeclaration('.side-brand .sidebar-label b', '-webkit-text-fill-color').includes('var(--text-strong)'));
  assert.ok(darkDeclaration('.day-card', 'background').includes('var(--surface-card)'));
  assert.ok(darkDeclaration('.day-card-grid .day-action', 'background').includes('var(--surface-subtle)'));
  assert.ok(darkDeclaration('#day-close .day-close-item', 'background').includes('#153650'));
  assert.ok(darkDeclaration('.clock-digit', 'background').includes('#203b56'));
  assert.ok(darkDeclaration('#day-close .day-close-action', 'background').includes('#122f49'));
  assert.ok(darkDeclaration('.rail-pausa-card .rail-pausa-info b', 'color').includes('#eaf2fb'));
  assert.ok(darkDeclaration('.day-context span', 'background').includes('#173650'));
  assert.ok(darkDeclaration('#sidebar .side-help', 'background').includes('#12324d'));
  assert.ok(darkDeclaration('.day-close-item-status', 'background').includes('#214b6c'));
  assert.ok(darkDeclaration('.calendar-card.attendance-calendar', 'background').includes('#102d47'));
  assert.ok(darkDeclaration('.attendance-calendar-heading', 'background').includes('#153650'));
  assert.ok(darkDeclaration('.attendance-stats .att-stat small', 'color').includes('var(--text-body)'));
  assert.ok(darkDeclaration('.attendance-stats .att-stat b', 'color').includes('var(--text-strong)'));
  assert.ok(darkDeclaration('.cal-day-top > b', 'color').includes('#d4e1ef'));
  assert.ok(darkDeclaration('.cal-day.p .cal-day-top > b', 'color').includes('#a7ead7'));
  assert.ok(darkDeclaration('.cal-day.t .cal-day-top > b', 'color').includes('#ffdc9a'));
  assert.ok(darkDeclaration('.cal-day.j .cal-day-top > b', 'color').includes('#bfd5ff'));
  assert.ok(darkDeclaration('.cal-day.ng .cal-day-top > b', 'color').includes('#ffc1cc'));
  assert.ok(darkDeclaration('.attendance-desktop-calendar-toggle b', 'color').includes('var(--text-body)'));
  assert.ok(darkDeclaration('.selected-day-summary dt', 'color').includes('var(--text-muted)'));
  assert.ok(darkDeclaration('.selected-day-summary dd', 'color').includes('var(--text-body)'));
  assert.ok(darkDeclaration('.selected-day-status', 'background').includes('#153d3a'));
  assert.ok(darkDeclaration('.selected-day-record', 'background').includes('#214b6c'));
  assert.ok(darkDeclaration('#portal:not(.admin-wide) #view-asistencia > .view-head h1', 'color').includes('var(--text-strong)'));
  assert.ok(darkDeclaration('.mobile-portal-home', 'background').includes('#081727'));
  assert.ok(darkDeclaration('.login-welcome', 'background').includes('#19536f'));
});

test('dark page gutters and attendance dialogs use dark surfaces', () => {
  assert.ok(darkDeclaration('#portal', 'background').includes('var(--surface-page)'));
  assert.ok(darkDeclaration('#attendance-day-modal .attendance-day-sheet', 'background').includes('#0c233a'));
  assert.ok(darkDeclaration('#attendance-day-modal .attendance-day-facts > div', 'background').includes('#153650'));
  assert.ok(darkDeclaration('#attendance-day-modal .attendance-day-status.t', 'background').includes('#45371f'));
  assert.ok(darkDeclaration('#attendance-day-modal .attendance-day-status.ng', 'color').includes('#ffc1cc'));
  assert.ok(darkDeclaration('#attendance-day-modal .attendance-day-validation span', 'background').includes('#173650'));
  assert.ok(darkDeclaration('#attendance-day-modal .attendance-day-request .request-status.rechazada', 'background').includes('#422633'));
  assert.ok(darkDeclaration('#mark-sheet:has(#mark-receipt', 'background').some(value => value.includes('#102d47')));
  assert.ok(darkDeclaration('.engineering-contact-dialog', 'background').includes('#102d47'));
});
