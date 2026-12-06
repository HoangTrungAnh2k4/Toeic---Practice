// Run: node --experimental-strip-types --test tests/unit/srt.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attachVi, indexAt, parseSrt, wordTimings, youtubeId } from '../../lib/listening/srt.ts';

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
