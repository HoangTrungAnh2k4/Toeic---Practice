// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countSentences, countWords } from '../../lib/domain/writing-text.ts';
import { locateAnnotations, parseWritingGrade } from '../../lib/scoring/writing.ts';

test('countSentences ignores common abbreviations', () => {
    assert.equal(countSentences(''), 0);
    assert.equal(countSentences('Mr. Lee is reading a newspaper in the park.'), 1);
    assert.equal(countSentences('The store opens at 9 a.m. on weekdays'), 1);
    assert.equal(countSentences('Dr. Smith, e.g. a doctor, works in the U.S. today!'), 1);
    assert.equal(countSentences('The shop closes at 5 p.m. Then the staff go home.'), 2);
    assert.equal(countSentences('A woman is walking. She carries a bag?! Yes'), 3);
    assert.equal(countSentences('Version 2.5 is out.'), 1);
});

test('countWords splits on any whitespace', () => {
    assert.equal(countWords('  '), 0);
    assert.equal(countWords(' one\ttwo\nthree '), 3);
});

const note = (quote: string) =>
    ({ quote, correction: 'x', explanation: 'y', criterion: 'grammar', severity: 'low' }) as const;

test('locateAnnotations places each quote once, skips taken ranges and missing quotes', () => {
    const located = locateAnnotations('he go and he go home', [note('he go'), note('he go'), note('missing')]);
    assert.deepEqual(
        located.map(({ start_offset, end_offset }) => [start_offset, end_offset]),
        [
            [0, 5],
            [10, 15],
        ],
    );
});

test('parseWritingGrade rounds score, rejects out of range, defaults annotations', () => {
    assert.deepEqual(parseWritingGrade('{"score": 2.6, "feedback": "Tốt"}', 3), {
        score: 3,
        feedback: 'Tốt',
        annotations: [],
    });
    assert.equal(parseWritingGrade('{"score": 4, "feedback": "Tốt"}', 3), null);
    assert.equal(parseWritingGrade('not json', 3), null);
});
