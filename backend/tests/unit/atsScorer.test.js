'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { calculateATSScore } = require('../../utils/atsScorer');

const BASE_RESUME = `
Jane Doe
jane.doe@example.com | +1 555-234-5678 | https://github.com/janedoe

Professional Summary
Full Stack Developer experienced with React, TypeScript, Node.js, Express, and MongoDB.

Experience
- Architected REST APIs in Node.js and Express serving 50,000 users with 99.9% uptime.
- Engineered React and TypeScript interfaces cutting latency by 42%.
- Automated CI/CD pipelines using Docker and deployed microservices to AWS.
- Mentored 4 junior developers and refactored legacy SQL queries.
- Led Agile sprints, optimized caching, and reduced cloud spend by $12,000.

Skills
React, TypeScript, Node.js, Express, MongoDB, C++, C#, .NET8, CI/CD, UI/UX, Go, AWS, Docker, Git

Projects
- Designed a real-time analytics dashboard using React/Redux and GraphQL.

Education
B.S. Computer Science

Certifications
AWS Certified Developer
`;

const BASE_JD = `
Looking for a Full Stack Developer with React, TypeScript, Node.js, Express, MongoDB,
C++, C#, .NET8, CI/CD, UI/UX, Go, Docker, Kubernetes, Redux, and Terraform.
`;

describe('atsScorer unit tests', () => {
  it('is deterministic across repeated invocations', () => {
    const first = calculateATSScore(BASE_RESUME, BASE_JD);
    const second = calculateATSScore(BASE_RESUME, BASE_JD);
    assert.deepEqual(first, second);
  });

  it('computes weighted total using 40/20/15/15/10 formula', () => {
    const res = calculateATSScore(BASE_RESUME, BASE_JD);
    const expected = Math.min(
      100,
      Math.max(
        0,
        Math.round(
          res.keywordScore * 0.4 +
            res.sectionScore * 0.2 +
            res.actionVerbScore * 0.15 +
            res.formattingScore * 0.15 +
            res.lengthDensityScore * 0.1
        )
      )
    );
    assert.equal(res.atsScore, expected);
    assert.ok(res.atsScore > 0 && res.atsScore <= 100);
  });

  it('handles empty or whitespace-only resume safely', () => {
    const res = calculateATSScore('   \n\t  ', 'React TypeScript Kubernetes Docker');
    assert.equal(res.atsScore, 0);
    assert.equal(res.keywordScore, 0);
    assert.equal(res.formattingScore, 0);
    assert.equal(res.wordCount, 0);
    assert.ok(res.missingKeywords.includes('react'));
    assert.ok(res.missingKeywords.includes('kubernetes'));
    assert.ok(res.suggestions.length > 0);
  });

  it('preserves special tech tokens (c++, c#, .net8, ci/cd, ui/ux, go, react/redux)', () => {
    const res = calculateATSScore(BASE_RESUME, BASE_JD);
    const matched = new Set(res.matchedKeywords);
    for (const token of ['c++', 'c#', '.net8', 'ci/cd', 'ui/ux', 'go', 'redux']) {
      assert.ok(matched.has(token), `expected matchedKeywords to include "${token}"`);
    }
    const missing = new Set(res.missingKeywords);
    assert.ok(missing.has('kubernetes'));
    assert.ok(missing.has('terraform'));
  });

  it('detects all sections, metrics, bullets, and action verbs accurately', () => {
    const res = calculateATSScore(BASE_RESUME, BASE_JD);
    assert.equal(res.sectionAnalysis.hasContact, true);
    assert.equal(res.sectionAnalysis.hasSummary, true);
    assert.equal(res.sectionAnalysis.hasExperience, true);
    assert.equal(res.sectionAnalysis.hasEducation, true);
    assert.equal(res.sectionAnalysis.hasSkills, true);
    assert.equal(res.sectionAnalysis.hasProjects, true);
    assert.equal(res.sectionAnalysis.hasCertifications, true);
    assert.equal(res.hasMetrics, true);
    assert.ok(res.bulletCount >= 6);
    assert.ok(res.actionVerbsUsed.length >= 6);
  });

  it('does not misclassify a year range as a phone number for contact section detection', () => {
    const resume = 'Senior Engineer\n2019-2024 Built backend services\nNo email or phone here';
    const res = calculateATSScore(resume, 'backend services');
    assert.equal(res.sectionAnalysis.hasContact, false);
  });

  it('penalizes keyword stuffing (>16% density) vs balanced density', () => {
    const stuffed = Array(120).fill('react').join(' ');
    const balanced = `${Array(15).fill('react').join(' ')} ${Array(300).fill('delivered scalable systems').join(' ')}`;
    const stuffedRes = calculateATSScore(stuffed, 'react');
    const balancedRes = calculateATSScore(balanced, 'react');
    assert.ok(balancedRes.lengthDensityScore > stuffedRes.lengthDensityScore);
  });

  it('handles 60k-char adversarial punctuation inputs well under 500ms (ReDoS guard)', () => {
    const adversarial = `${'@'.repeat(20000)} ${'!'.repeat(20000)} ${'.'.repeat(20000)} react node.js`;
    const start = performance.now();
    const res = calculateATSScore(adversarial, 'react node.js');
    const elapsedMs = performance.now() - start;
    assert.ok(elapsedMs < 500, `Expected < 500ms, got ${elapsedMs.toFixed(1)}ms`);
    assert.ok(res.matchedKeywords.includes('react'));
  });
});
