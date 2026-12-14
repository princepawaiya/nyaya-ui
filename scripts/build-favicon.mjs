import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
const require = createRequire(import.meta.url);
// Next.js already installs sharp for image processing.
const sharp = require("sharp");
const dir = join(process.cwd(), "public");
const source = join(dir, "Samanjasya - Final Logo.png");
const meta = await sharp(source).metadata();
if (meta.width !== 1536 || meta.height !== 1024) throw new Error("Unexpected Samanjasya logo dimensions; verify emblem crop.");
// Crop only the original circular handshake emblem, preserving its artwork.
const crop = { left: 512, top: 18, width: 524, height: 524 };
const png = size => sharp(source).extract(crop).resize(size,size,{kernel:"lanczos3"}).png().toBuffer();
const sizes = [16,32,48];
const images = await Promise.all(sizes.map(png));
await Promise.all([
  writeFile(join(dir,"favicon-16x16.png"),images[0]),
  writeFile(join(dir,"favicon-32x32.png"),images[1]),
  png(180).then(data=>writeFile(join(dir,"apple-touch-icon.png"),data))
]);
// ICO container with 16, 32 and 48 pixel PNG frames.
const header=Buffer.alloc(6+16*sizes.length);
header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
let offset=header.length;
for(let i=0;i<sizes.length;i++){
 const pos=6+i*16;
 header[pos]=sizes[i];header[pos+1]=sizes[i];
 header.writeUInt16LE(1,pos+4);header.writeUInt16LE(32,pos+6);
 header.writeUInt32LE(images[i].length,pos+8);header.writeUInt32LE(offset,pos+12);
 offset+=images[i].length;
}
await writeFile(join(dir,"favicon.ico"),Buffer.concat([header,...images]));
console.log("Samanjasya favicon assets generated from original emblem.");
