// A very small template language for src/index.html:
//   {{name}}             text, with special characters made safe
//   {{{name}}}           HTML made by the build
//   {{#name}}…{{/name}}  kept only when the value is truthy
// Any name the build does not know is an error, so typos never reach the page.

import { escapeHtml } from '../../src/scripts/markup.js';

function lookUp(values, name) {
  const value = name.split('.').reduce((current, key) => (current === null ? undefined : current?.[key]), values);
  if (value === undefined) throw new Error(`src/index.html uses "${name}", but the build has no value for it`);
  return value;
}

export function fillTemplate(template, values) {
  const block = /\{\{#([\w.]+)\}\}([\s\S]*?)\{\{\/\1\}\}/g;
  let html = template;
  while (html.search(block) !== -1) {
    html = html.replace(block, (_, name, inner) => (lookUp(values, name) ? inner : ''));
  }
  return html.replace(/\{\{\{([\w.]+)\}\}\}|\{\{([\w.]+)\}\}/g, (_, raw, text) =>
    raw ? String(lookUp(values, raw)) : escapeHtml(lookUp(values, text)),
  );
}
