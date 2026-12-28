import assert from 'node:assert/strict';
import { test } from 'vitest';
import { parseHtmlDocument } from './html.ts';
import { dropUnusedKisoPseudoElements } from './drop-unused-kiso-pseudos.ts';

const KISO_PSEUDO_CSS = `
*,::before,::after,::backdrop{box-sizing:border-box}
:where(button,input,select,textarea),::file-selector-button{border-width:1px}
:where(:enabled)::file-selector-button{cursor:pointer}
::placeholder{opacity:unset}
::details-content{box-sizing:border-box}
:where(summary)::-webkit-details-marker{display:none}
:where(dialog)::backdrop{background-color:black}
.prose li::marker{color:red}
input::placeholder{opacity:0.5}
.upload::file-selector-button{color:red}
`;

function drop(html: string, css = KISO_PSEUDO_CSS): string {
	return dropUnusedKisoPseudoElements(css, parseHtmlDocument(html));
}

test('drops kiso file-selector-button rules when the page has no file input', () => {
	const css = drop('<!doctype html><html><body><p>file input dialog</p></body></html>');
	assert.doesNotMatch(css, /(?<!\.upload)::file-selector-button/);
	assert.match(css, /:where\(button, ?input, ?select, ?textarea\)/);
	assert.match(css, /\.upload::file-selector-button/);
});

test('keeps kiso file-selector-button rules when a file input is present', () => {
	const css = drop('<!doctype html><html><body><input type="file"></body></html>');
	assert.match(css, /::file-selector-button/);
	assert.match(css, /:where\(:enabled\)::file-selector-button/);
});

test('treats input type as case-insensitive when deciding file-selector-button', () => {
	const css = drop('<!doctype html><html><body><input type="FILE"></body></html>');
	assert.match(css, /::file-selector-button/);
});

test('drops kiso file-selector-button when the page only has a text input', () => {
	const css = drop('<!doctype html><html><body><input type="text"></body></html>');
	assert.doesNotMatch(css, /(?<!\.upload)::file-selector-button/);
	assert.match(css, /::placeholder/);
	assert.match(css, /\.upload::file-selector-button/);
});

test('drops kiso placeholder when the page has no placeholder-capable control', () => {
	const css = drop('<!doctype html><html><body><input type="checkbox"><p>placeholder</p></body></html>');
	assert.doesNotMatch(css, /(?<!input)::placeholder/);
	assert.match(css, /input::placeholder/);
});

test('keeps kiso placeholder when a textarea is present', () => {
	const css = drop('<!doctype html><html><body><textarea></textarea></body></html>');
	assert.match(css, /::placeholder/);
});

test('keeps kiso placeholder when an input has no type', () => {
	const css = drop('<!doctype html><html><body><input></body></html>');
	assert.match(css, /::placeholder/);
});

test('drops kiso details-content when the page has no details element', () => {
	const css = drop('<!doctype html><html><body><p>details</p></body></html>');
	assert.doesNotMatch(css, /::details-content/);
});

test('keeps kiso details-content when a details element is present', () => {
	const css = drop('<!doctype html><html><body><details></details></body></html>');
	assert.match(css, /::details-content/);
});

test('drops kiso webkit-details-marker when the page has neither details nor summary', () => {
	const css = drop('<!doctype html><html><body><p>summary</p></body></html>');
	assert.doesNotMatch(css, /-webkit-details-marker/);
});

test('keeps kiso webkit-details-marker when a details element is present', () => {
	const css = drop('<!doctype html><html><body><details></details></body></html>');
	assert.match(css, /-webkit-details-marker/);
});

test('keeps kiso webkit-details-marker when a summary element is present', () => {
	const css = drop('<!doctype html><html><body><summary>x</summary></body></html>');
	assert.match(css, /-webkit-details-marker/);
});

test('drops kiso dialog backdrop when the page has no dialog element', () => {
	const css = drop('<!doctype html><html><body><p>dialog</p></body></html>');
	assert.doesNotMatch(css, /:where\(dialog\)::backdrop/);
	assert.match(css, /::backdrop/);
});

test('keeps kiso dialog backdrop when a dialog element is present', () => {
	const css = drop('<!doctype html><html><body><dialog></dialog></body></html>');
	assert.match(css, /:where\(dialog\)::backdrop/);
});

test('leaves universal kiso pseudo-elements in place', () => {
	const css = drop('<!doctype html><html><body><p>x</p></body></html>');
	assert.match(css, /::?before/);
	assert.match(css, /::?after/);
	assert.match(css, /::backdrop/);
});

test('leaves non-kiso pseudo-element selectors even when the matching tag is absent', () => {
	const css = drop('<!doctype html><html><body><p>x</p></body></html>');
	assert.match(css, /\.prose li::marker/);
	assert.match(css, /input::placeholder/);
	assert.match(css, /\.upload::file-selector-button/);
});

test('returns the original css when nothing needs to be dropped', () => {
	const html = '<!doctype html><html><body><p class="used">x</p></body></html>';
	const css = '.used{color:red}';
	assert.equal(drop(html, css), css);
});
