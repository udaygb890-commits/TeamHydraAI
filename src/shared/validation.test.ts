import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSkillName,
  hasExactSkillToken,
  detectCanonicalSkillsInText,
  validateEmailAddress,
} from './skillNormalizer';
import {
  computeSpearmanCorrelation,
  computeKendallTau,
} from './benchmarkEngine';

test('normalizeSkillName maps aliases and variations correctly', () => {
  assert.equal(normalizeSkillName('ts'), 'TypeScript');
  assert.equal(normalizeSkillName('typescript'), 'TypeScript');
  assert.equal(normalizeSkillName('node.js'), 'Node.js');
  assert.equal(normalizeSkillName('nodejs'), 'Node.js');
  assert.equal(normalizeSkillName('postgres'), 'PostgreSQL');
  assert.equal(normalizeSkillName('pg'), 'PostgreSQL');
  assert.equal(normalizeSkillName('k8s'), 'Kubernetes');
  assert.equal(normalizeSkillName('gcp'), 'Google Cloud Platform');
  assert.equal(normalizeSkillName('sse'), 'Server-Sent Events');
});

test('hasExactSkillToken prevents substring false positives', () => {
  const text = 'Built backend services using JavaScript, TypeScript, Postgres, SQL, and Node.js with NoSQL datastores.';
  assert.equal(hasExactSkillToken(text, 'Java'), false);
  assert.equal(hasExactSkillToken(text, 'JavaScript'), true);
  assert.equal(hasExactSkillToken(text, 'TypeScript'), true);
  assert.equal(hasExactSkillToken(text, 'SQL'), true);
  assert.equal(hasExactSkillToken(text, 'NoSQL'), true);
  assert.equal(hasExactSkillToken(text, 'C'), false);
});

test('detectCanonicalSkillsInText discovers canonical skills accurately', () => {
  const text = 'Experienced TypeScript, Node.js, PostgreSQL, Docker, and GCP cloud engineer with Vitest.';
  const skills = detectCanonicalSkillsInText(text);
  assert.ok(skills.includes('TypeScript'));
  assert.ok(skills.includes('Node.js'));
  assert.ok(skills.includes('PostgreSQL'));
  assert.ok(skills.includes('Docker'));
  assert.ok(skills.includes('Google Cloud Platform'));
  assert.ok(skills.includes('Vitest'));
});

test('validateEmailAddress rejects malformed or header-injection emails', () => {
  assert.equal(validateEmailAddress('alex.mercer@example.test').valid, true);
  assert.equal(validateEmailAddress('alex.mercer[at]example.test').valid, false);
  assert.equal(validateEmailAddress('alex\nmercer@example.test').valid, false);
  assert.equal(validateEmailAddress(null).valid, false);
});

test('computeSpearmanCorrelation calculates exact rank correlation with ties', () => {
  const x = [1, 2, 3, 4, 5];
  const y = [1, 2, 3, 4, 5];
  const corr = computeSpearmanCorrelation(x, y);
  assert.equal(corr, 1.0);

  const inverted = [5, 4, 3, 2, 1];
  const invCorr = computeSpearmanCorrelation(x, inverted);
  assert.equal(invCorr, -1.0);
});

test('computeKendallTau calculates tau-b correlation accurately', () => {
  const x = [1, 2, 3, 4, 5];
  const y = [1, 2, 3, 4, 5];
  const tau = computeKendallTau(x, y);
  assert.equal(tau, 1.0);
});
