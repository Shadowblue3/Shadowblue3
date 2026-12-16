import { readdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';
const files=(await readdir('profile/cards')).filter(f=>f.endsWith('.svg'));
if(!files.length) throw new Error('No SVG cards found. Run npm run render first.');
const failures=[];
for(const file of files){
 try{
  const svg=await readFile(`profile/cards/${file}`);
  if(!svg.toString().startsWith('<svg'))throw new Error('Missing SVG root');
  await sharp(svg,{density:72}).metadata();
 }catch(e){failures.push(`${file}: ${e.message}`)}
}
if(failures.length){console.error(failures.join('\n'));process.exit(1)}
console.log(`Validated ${files.length} SVG cards with sharp.`);
