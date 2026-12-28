import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import {
  sanitizeCrestSvg,
  stripImageMetadataServerSide,
} from '../src/server/geminiService.ts';
import {
  createOtpChallenge,
  sha256Hex,
  verifyOtpChallenge,
} from '../src/server/linkService.ts';

function buildPngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); // synthetic CRC ok for structural strip test
  return Buffer.concat([len, typeBuf, data, crc]);
}

describe('Privacy, Media Stripping & Cryptographic Primitives', () => {
  it('strips JPEG APP1 EXIF metadata segments while keeping image structure intact', () => {
    const sofSegment = Buffer.from([0xff, 0xc0, 0x00, 0x04, 0x08, 0x01]);
    const exifPayload = Buffer.from('EXIF_GPS_LAT_LON');
    const app1Len = Buffer.alloc(2);
    app1Len.writeUInt16BE(exifPayload.length + 2, 0);
    const app1Segment = Buffer.concat([Buffer.from([0xff, 0xe1]), app1Len, exifPayload]);

    const jpegBytes = Buffer.concat([
      Buffer.from([0xff, 0xd8]),
      app1Segment,
      sofSegment,
      Buffer.from([0xff, 0xd9]),
    ]);

    const result = stripImageMetadataServerSide(jpegBytes.toString('base64'), 'image/jpeg');
    assert.equal(result.bytesRemoved, app1Segment.length);

    const decoded = Buffer.from(result.cleanBase64, 'base64').toString('ascii');
    assert.ok(!decoded.includes('EXIF_GPS_LAT_LON'), 'EXIF bytes should be completely stripped');
  });

  it('strips PNG tEXt and eXIf metadata chunks while preserving IHDR and IEND', () => {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdr = buildPngChunk('IHDR', Buffer.alloc(13));
    const textChunk = buildPngChunk('tEXt', Buffer.from('Author\0SchoolCamera'));
    const exifChunk = buildPngChunk('eXIf', Buffer.from('GPS_INFO'));
    const idat = buildPngChunk('IDAT', Buffer.from([1, 2, 3, 4]));
    const iend = buildPngChunk('IEND', Buffer.alloc(0));

    const pngBytes = Buffer.concat([pngSig, ihdr, textChunk, exifChunk, idat, iend]);
    const result = stripImageMetadataServerSide(pngBytes.toString('base64'), 'image/png');

    assert.equal(result.bytesRemoved, textChunk.length + exifChunk.length);
    const out = Buffer.from(result.cleanBase64, 'base64');
    assert.ok(out.includes(Buffer.from('IHDR')));
    assert.ok(out.includes(Buffer.from('IDAT')));
    assert.ok(out.includes(Buffer.from('IEND')));
    assert.ok(!out.includes(Buffer.from('tEXt')));
    assert.ok(!out.includes(Buffer.from('eXIf')));
  });

  it('sanitizes dangerous SVG payloads while preserving valid Proof Crest artwork', () => {
    const malicious =
      '<svg viewBox="0 0 200 200" onload="alert(1)"><script>fetch("x")</script><foreignObject><div>evil</div></foreignObject><polygon points="100,10 190,100 100,190" fill="#06b6d4" onclick="hack()"/><circle cx="100" cy="100" r="24" fill="#38bdf8"/><line x1="20" y1="20" x2="180" y2="180" stroke="#10b981"/><a href="javascript:alert(2)"><rect x="10" y="10" width="20" height="20"/></a></svg>';
    const clean = sanitizeCrestSvg(malicious);

    assert.ok(clean.startsWith('<svg viewBox="0 0 200 200"'), 'Must normalize outer SVG root');
    assert.ok(!/<script/i.test(clean), 'Must strip <script> elements');
    assert.ok(!/<foreignObject/i.test(clean), 'Must strip <foreignObject> elements');
    assert.ok(!/on(?:load|click)=/i.test(clean), 'Must strip inline JS event handlers');
    assert.ok(!/javascript:/i.test(clean), 'Must strip javascript: URIs');
    assert.ok(clean.includes('<polygon'), 'Must retain safe SVG geometry');
    assert.ok(clean.includes('<circle'), 'Must retain safe SVG circles');
  });

  it('rejects missing or trivial SVG crests cleanly', () => {
    assert.throws(
      () => sanitizeCrestSvg('<div>not an svg</div>'),
      /Generated SVG crest lacked geometric shapes/
    );
  });

  it('validates double-SHA-256 OTP challenges in constant time and isolates request/pepper', () => {
    const requestId = 'lvr_1700000000_abcd';
    const pepper = 'test-pepper-secret';
    const { preimage, otpVerifier } = createOtpChallenge(requestId, '482913', pepper);

    assert.equal(preimage.length, 64);
    assert.equal(otpVerifier, crypto.createHash('sha256').update(preimage, 'utf8').digest('hex'));
    assert.equal(sha256Hex(preimage), otpVerifier);

    assert.equal(verifyOtpChallenge(requestId, '482913', otpVerifier, pepper).valid, true);
    assert.equal(verifyOtpChallenge(requestId, '000000', otpVerifier, pepper).valid, false);
    assert.equal(verifyOtpChallenge('lvr_other', '482913', otpVerifier, pepper).valid, false);
    assert.equal(verifyOtpChallenge(requestId, '482913', otpVerifier, 'wrong-pepper').valid, false);
  });
});
