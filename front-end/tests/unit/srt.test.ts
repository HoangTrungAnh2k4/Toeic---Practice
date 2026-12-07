// Run: node --experimental-strip-types --test tests/unit/srt.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexAt, pollLine } from '../../lib/listening/player.ts';
import { attachVi, countLong, parseSrt, splitLines, toClipLines, wordTimings, youtubeId } from '../../lib/listening/srt.ts';

const EN = `﻿1\r\n00:00:01,000 --> 00:00:03,500\r\n<i>I don't know,</i> Dad.\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,000\r\n{\\an8}Honestly,\r\nsometimes\r\n\r\n3\r\nbroken block\r\n\r\n4\r\n00:00:07.5 --> 00:00:08.000\r\nWebVTT style\r\n`;

test('parseSrt reads times, joins rows, strips tags, skips broken blocks', () => {
    assert.deepEqual(parseSrt(EN), [
        { s: 1000, e: 3500, text: "I don't know, Dad." },
        { s: 4000, e: 6000, text: 'Honestly, sometimes' },
        { s: 7500, e: 8000, text: 'WebVTT style' },
    ]);
});

test('parseSrt reads WebVTT cues without hours', () => {
    const vtt = 'WEBVTT\n\n00:01.000 --> 00:04.250 align:start\nHello there\n\n01:02:03.000 --> 01:02:04.000\nLate';
    assert.deepEqual(parseSrt(vtt), [
        { s: 1000, e: 4250, text: 'Hello there' },
        { s: 3723000, e: 3724000, text: 'Late' },
    ]);
});

test('parseSrt unrolls YouTube auto-generated captions', () => {
    const vtt = [
        'WEBVTT',
        'Kind: captions',
        '',
        '00:00:00.030 --> 00:00:02.270 align:start position:0%',
        ' ',
        'hello<00:00:00.539><c> everyone</c>',
        '',
        '00:00:02.270 --> 00:00:02.280 align:start position:0%',
        'hello everyone',
        ' ',
        '',
        '00:00:02.280 --> 00:00:05.000 align:start position:0%',
        'hello everyone',
        'how<00:00:02.900><c> are</c><00:00:03.100><c> you</c>',
        '',
        '00:00:05.000 --> 00:00:07.000 align:start position:0%',
        'how are you',
        'how<00:00:05.500><c> are</c><00:00:05.800><c> you</c>',
        '',
    ].join('\n');
    // The speaker really says "how are you" twice: both stay
    assert.deepEqual(parseSrt(vtt), [
        { s: 30, e: 2270, text: 'hello everyone' },
        { s: 2280, e: 5000, text: 'how are you' },
        { s: 5000, e: 7000, text: 'how are you' },
    ]);
});

test('parseSrt does not take the next index as text of an empty cue', () => {
    const srt = '1\n00:00:01,000 --> 00:00:02,000\n \n2\n00:00:03,000 --> 00:00:04,000\nHi\n';
    assert.deepEqual(parseSrt(srt), [{ s: 3000, e: 4000, text: 'Hi' }]);
});

test('attachVi picks the most-overlapping cue', () => {
    const vi = [
        { s: 900, e: 3000, text: 'Con không biết, bố à.' },
        { s: 3000, e: 4100, text: 'lệch' },
        { s: 4200, e: 6500, text: 'Thật lòng mà nói' },
    ];
    assert.deepEqual(
        attachVi(parseSrt(EN), vi).map((line) => line.vi),
        ['Con không biết, bố à.', 'Thật lòng mà nói', undefined],
    );
});

test('wordTimings covers the whole line in order', () => {
    const words = wordTimings({ s: 1000, e: 2000, text: 'a bbb' });
    assert.deepEqual(words, [
        { w: 'a', s: 1000, e: 1333 },
        { w: 'bbb', s: 1333, e: 2000 },
    ]);
    assert.deepEqual(
        wordTimings({ s: 0, e: 100, text: ' a  b ' }).map((word) => word.w),
        ['a', 'b'],
    );
});

test('splitLines merges mid-sentence cues, splits sentences and long clauses', () => {
    const lines = [
        { s: 0, e: 4000, text: 'Are you a citizen? No, Senator. Have you applied for', vi: 'Ông là công dân? Không. Ông đã xin' },
        { s: 4000, e: 6000, text: 'Chinese citizenship? No.', vi: 'quốc tịch Trung Quốc chưa? Không.' },
    ];
    const out = splitLines(lines);
    assert.deepEqual(
        out.map((line) => [line.text, line.vi]),
        [
            ['Are you a citizen?', 'Ông là công dân?'],
            ['No, Senator.', 'Không.'],
            ['Have you applied for Chinese citizenship?', 'Ông đã xin quốc tịch Trung Quốc chưa?'],
            ['No.', 'Không.'],
        ],
    );
    assert.equal(out[0].s, 0);
    assert.equal(out.at(-1)!.e, 6000);
    assert.ok(out.every((line, i) => line.s < line.e && (i === 0 || line.s >= out[i - 1].e - 1)));

    const long = { s: 0, e: 10000, text: 'Mr. Chew, one two three four five six seven, eight nine ten eleven twelve, thirteen.' };
    assert.deepEqual(
        splitLines([long], 9).map((line) => line.text),
        ['Mr. Chew, one two three four five six seven,', 'eight nine ten eleven twelve, thirteen.'],
    );
    // VI that doesn't pair stays as is
    const odd = { s: 0, e: 1000, text: 'One. Two.', vi: 'Một hai.' };
    assert.deepEqual(splitLines([odd]), [odd]);
    // Same clause count, wrong halves: lengths give it away, so it stays whole
    const skew = {
        s: 0,
        e: 1000,
        text: 'So what we have here, we have a company that is a tool of the party poisoning kids.',
        vi: 'Vậy những gì ta thấy ở đây là một công ty làm công cụ cho đảng, đang đầu độc trẻ.',
    };
    assert.deepEqual(splitLines([skew], 8), [skew]);
    assert.equal(countLong([long], 8), 1);
});

test('splitLines caps unpunctuated runs and keeps overlapping cues in order', () => {
    const auto = Array.from({ length: 100 }, (_, i) => ({ s: i * 1000, e: i * 1000 + 1000, text: 'one two three four' }));
    const out = splitLines(auto);
    assert.ok(out.length > 1 && out.every((line) => line.text.split(' ').length <= 12 * 3 + 4));

    const overlap = [
        { s: 0, e: 5000, text: 'Hello there my old friend,' },
        { s: 1000, e: 2000, text: 'how have you been these days, really?' },
    ];
    const cut = splitLines(overlap, 5);
    assert.ok(cut.length > 1);
    assert.ok(cut.every((line, i) => line.s < line.e && (i === 0 || line.s >= cut[i - 1].e)));
});

test('indexAt finds the active item', () => {
    const items = [{ s: 0 }, { s: 100 }, { s: 200 }];
    assert.equal(indexAt(items, -1), -1);
    assert.equal(indexAt(items, 0), 0);
    assert.equal(indexAt(items, 150), 1);
    assert.equal(indexAt(items, 999), 2);
});

test('youtubeId accepts common URL shapes', () => {
    for (const url of [
        'dQw4w9WgXcQ',
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s',
        'https://youtu.be/dQw4w9WgXcQ?si=x',
        'https://www.youtube.com/shorts/dQw4w9WgXcQ',
        'https://www.youtube.com/embed/dQw4w9WgXcQ',
    ]) {
        assert.equal(youtubeId(url), 'dQw4w9WgXcQ');
    }
    assert.equal(youtubeId('https://example.com'), null);
});

const CLIP = [
    { s: 0, e: 2000, text: 'one' },
    { s: 2500, e: 4000, text: 'two' },
];

test('pollLine pauses just inside a line that just ended, once', () => {
    assert.deepEqual(pollLine(CLIP, 2100, 0, -1, 'pause', false), { line: 0, ms: 1950, action: 'pause' });
    // Play pressed after the auto-pause: same line already held, so playback runs on into the next line
    assert.deepEqual(pollLine(CLIP, 2100, 0, 0, 'pause', false), { line: 0, ms: 2100, action: null });
    assert.equal(pollLine(CLIP, 2600, 0, 0, 'pause', false).line, 1);
});

test('pollLine loops back, but ignores seeks, settle windows and continue mode', () => {
    assert.deepEqual(pollLine(CLIP, 2100, 0, -1, 'loop', false), { line: 0, ms: 0, action: 'loop' });
    assert.equal(pollLine(CLIP, 3000, 0, -1, 'loop', false).action, null, 'jumped >400ms past the end');
    assert.equal(pollLine(CLIP, 2100, 0, -1, 'loop', true).action, null, 'still settling after our seek');
    assert.equal(pollLine(CLIP, 2100, 0, -1, 'continue', false).action, null);
});

test('pollLine keeps an overlapping line until it ends', () => {
    const overlap = [
        { s: 0, e: 3000, text: 'long' },
        { s: 2000, e: 4000, text: 'next' },
    ];
    assert.equal(pollLine(overlap, 2500, 0, -1, 'continue', false).line, 0);
    assert.equal(pollLine(overlap, 2500, -1, -1, 'continue', false).line, 1, 'fresh seek shows the later cue');
});

test('toClipLines drops malformed DB entries', () => {
    assert.deepEqual(toClipLines([{ s: 1, e: 2, text: 'ok', vi: 'được' }, { s: '1', e: 2, text: 'bad' }, null]), [
        { s: 1, e: 2, text: 'ok', vi: 'được' },
    ]);
    assert.deepEqual(toClipLines('nope'), []);
});
