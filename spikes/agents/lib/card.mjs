// One realistic context card, and a small PNG drawn in code: an order total beside a different quote total.
import { crc32, deflateSync } from 'node:zlib';

const CARD = `Where: PathLine Orders, "New order", https://orders.example.test/orders/new?customer=...
Path: opened Orders > clicked New order > typed in Customer > picked "Acme Travel" > picked quote Q-88 > clicked Recalculate > opened Summary
Remark: "this total [1] does not match the quote [2]"
Marks:
 [1] cell "Total", text "$1,240.00", selector #summary .total, enabled, at 812,418
 [2] link "Quote Q-88", text "$1,180.00", selector #summary a.quote, enabled, at 812,366
Trouble: 1 console error, 1 failed request`;

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const frame = Buffer.alloc(8);
  frame.writeUInt32BE(data.length, 0);
  frame.writeUInt32BE(crc32(body), 4);
  return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)]);
}

function png(width, height, colorAt) {
  const rows = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) rows.set(colorAt(x, y), y * (width * 3 + 1) + 1 + x * 3);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const picture = png(320, 160, (x, y) => (x > 180 && x < 300 && y > 30 && y < 60 ? [30, 90, 200] : x > 180 && x < 300 && y > 90 && y < 120 ? [200, 50, 40] : [245, 245, 245]));

export function remark(init, text = CARD) {
  const blocks = [{ type: 'text', text }];
  if (init.agentCapabilities?.promptCapabilities?.image) blocks.push({ type: 'image', mimeType: 'image/png', data: picture.toString('base64') });
  return blocks;
}
