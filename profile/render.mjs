import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const cfg = JSON.parse(await readFile('profile/config.json', 'utf8'));
const data = await readJson('profile/data/github.json');
const sample = !data;
const sampleDays = Array.from({ length: 365 }, (_, i) => { const date = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1) + i * 86400000).toISOString().slice(0, 10); const n = (i * 7 + 3) % 13; const count = n < 5 ? 0 : (n % 5) + 1; return { date, contributionCount: count, contributionLevel: count === 0 ? 'NONE' : count < 2 ? 'FIRST_QUARTILE' : count < 3 ? 'SECOND_QUARTILE' : count < 5 ? 'THIRD_QUARTILE' : 'FOURTH_QUARTILE' }; });
const fallback = {
  stats: { commits: 128, prs: 9, issues: 6, stars: 24, repos: 18 },
  calendar: { totalContributions: 386, days: sampleDays },
  streak: { current: 4, longest: 21, longestStart: `${new Date().getUTCFullYear()}-03-04`, longestEnd: `${new Date().getUTCFullYear()}-03-24` },
  languages: [{name:'JavaScript',percent:38},{name:'Python',percent:30},{name:'HTML',percent:16},{name:'CSS',percent:10},{name:'Other',percent:6}],
  repositories: [], latestCommits: [], followers: 0
};
const github = data ?? fallback;
const outDir = 'profile/cards';
await mkdir(outDir, { recursive: true });

const themes = {
  light: { bg:'#FBF3EC', border:'#EAD3CC', text:'#1E0B0C', muted:'#7A5E5A', shades:['#F1E2DD','#F7C6BF','#F08A80','#E1141A','#9A0B10'], accent:'#E1141A', soft:'#F7C6BF' },
  dark: { bg:'#140A0B', border:'#2E1A1C', text:'#FBF3EC', muted:'#A98F8B', shades:['#24100F','#5A0D12','#9A1218','#E1141A','#FF5A5E'], accent:'#FF5A5E', soft:'#9A1218' }
};
const icons = await loadIcons();
const fontBuffer = await loadFont();

function esc(s='') { return String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;'); }
function roundRect(x,y,w,h,fill,stroke,rx=14,extra='') { return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" ${extra}/>`; }
function txt(x,y,value,size=18,fill='currentColor',weight=400,extra='') { return `<text x="${x}" y="${y}" font-family="JB,JetBrains Mono,monospace" font-size="${size}" font-weight="${weight}" fill="${fill}" ${extra}>${esc(value)}</text>`; }
function base(w,h,t,font='') {
  const css = `<style>${font}.card{fill:${t.bg};stroke:${t.border};stroke-width:2}.title{font-weight:700;letter-spacing:1px}.muted{fill:${t.muted}}.sq{transform-box:fill-box;transform-origin:center;animation:tile-cycle 12s ease-in-out infinite;animation-delay:var(--d,0s)}@keyframes tile-cycle{0%,52%{opacity:1;transform:scale(1)}64%{opacity:0;transform:scale(.45)}100%{opacity:1;transform:scale(1)}}.pop{transform-box:fill-box;transform-origin:center;animation:pop-cycle 12s ease-in-out infinite;animation-delay:var(--d,0s)}@keyframes pop-cycle{0%,55%{opacity:1;transform:translateY(0) rotateY(0deg)}68%{opacity:0;transform:translateY(-7px) rotateY(90deg)}100%{opacity:1;transform:translateY(0) rotateY(0deg)}}.sweep{animation:sweep 12s ease-in-out infinite}@keyframes sweep{0%,58%{transform:translateX(-150px);opacity:0}72%{opacity:.65}92%,100%{transform:translateX(900px);opacity:0}}@media(prefers-reduced-motion:reduce){.sq,.pop,.sweep{animation:none!important;opacity:1!important;transform:none!important}}</style>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">${css}<rect class="card" x="1" y="1" width="${w-2}" height="${h-2}" rx="22"/></svg>`;
}
function add(svg, content) { return svg.replace('</svg>', `${content}</svg>`); }
function label(t, x=30, y=38, title='') { return txt(x,y,title.toUpperCase(),13,t.muted,700,'letter-spacing="2.2"'); }
function tile(x,y,size,fill,delay=0,klass='sq',rx=3) { return `<rect class="${klass}" style="--d:${delay.toFixed(2)}s" x="${x}" y="${y}" width="${size}" height="${size}" rx="${rx}" fill="${fill}"/>`; }
function sampleMark(t,w=1280) { return txt(w-26,36,'SAMPLE DATA',11,t.muted,700,'text-anchor="end" letter-spacing="1.5"'); }
function shortHash(s) { let h=2166136261; for (const c of s) h=Math.imul(h^c.charCodeAt(0),16777619); return (h>>>0).toString(16).slice(0,7).padStart(7,'0'); }
function dateLabel(v) { if (!v) return '—'; const d=new Date(v); return d.toLocaleDateString('en-US',{month:'short',day:'2-digit'}); }
function photoPalette(t) {
 const mix=(a,b,k)=>{const aa=a.match(/[0-9a-f]{2}/gi).map(v=>parseInt(v,16)),bb=b.match(/[0-9a-f]{2}/gi).map(v=>parseInt(v,16));return '#'+aa.map((v,i)=>Math.round(v+(bb[i]-v)*k).toString(16).padStart(2,'0')).join('');};
 return [t.shades[0],t.shades[1],mix(t.shades[1],t.shades[2],.5),t.shades[2],mix(t.shades[2],t.shades[3],.5),t.shades[3],t.shades[4]];
}
function colorForLevel(level,t) { const n = ({'NONE':0,'FIRST_QUARTILE':1,'SECOND_QUARTILE':2,'THIRD_QUARTILE':3,'FOURTH_QUARTILE':4})[level] ?? 0; return t.shades[n]; }
function wrapWords(value,max=48) { const words=String(value??'').split(/\s+/); const lines=[]; let line=''; for(const word of words){ if(line && (line+' '+word).length>max){lines.push(line);line=word;}else line=line?line+' '+word:word;} if(line)lines.push(line); return lines.slice(0,2); }
function safeText(text,max=60) { const s=String(text??''); return s.length>max ? `${s.slice(0,max-1)}…` : s; }

async function makeHeader(t) {
  let mosaic = '';
  try {
    if (cfg.photo) {
      await access(cfg.photo);
      const { data: px, info } = await sharp(cfg.photo).resize(40,40,{fit:'cover',position:'attention'}).removeAlpha().raw().toBuffer({resolveWithObject:true});
      for (let y=0;y<40;y++) for (let x=0;x<40;x++) {
        const i=(y*40+x)*info.channels, lum=(px[i]*.2126+px[i+1]*.7152+px[i+2]*.0722)/255;
        const shade=Math.min(6,Math.max(0,Math.round((1-lum)*6)));
        const palette=photoPalette(t);
        mosaic += tile(42+x*7.3,65+y*7.3,5.7,palette[shade],(y*40+x)*.0012,'sq',1.3);
      }
    } else {
      // Deterministic pixel portrait placeholder until the workflow downloads the GitHub avatar.
      for (let y=0;y<40;y++) for (let x=0;x<40;x++) {
        const dx=(x-19.5)/14, dy=(y-18)/18;
        const head=dx*dx+dy*dy<1 && y>4 && y<35;
        const hair=(y<13 && Math.abs(x-20)<13) || (y>8&&y<15&&(x<8||x>31));
        const eyes=y>17&&y<20&&(x===14||x===25);
        const neck=y>=32&&y<37&&x>15&&x<25;
        const active=head||neck;
        const shade=eyes?4:hair?3:active?((x+y)%3===0?2:1):0;
        mosaic+=tile(42+x*7.3,65+y*7.3,5.7,t.shades[shade],(y*40+x)*.0012,'sq',1.3);
      }
    }
  } catch { /* fall through to deterministic pixel portrait */ }
  if (!mosaic) {
    for (let y=0;y<40;y++) for (let x=0;x<40;x++) {
      const dx=(x-19.5)/14, dy=(y-18)/18;
      const head=dx*dx+dy*dy<1 && y>4 && y<35;
      const hair=(y<13 && Math.abs(x-20)<13) || (y>8&&y<15&&(x<8||x>31));
      const eyes=y>17&&y<20&&(x===14||x===25);
      const neck=y>=32&&y<37&&x>15&&x<25;
      const active=head||neck, shade=eyes?4:hair?3:active?((x+y)%3===0?2:1):0;
      mosaic+=tile(42+x*7.3,65+y*7.3,5.7,t.shades[shade],(y*40+x)*.0012,'sq',1.3);
    }
  }
  let nameBg = '';
  for (let gy=0;gy<14;gy++) for (let gx=0;gx<60;gx++) {
    const n=(gx*37+gy*19+gx*gy*7)%17;
    if(n<6) nameBg+=`<rect x="${690+gx*9.3}" y="${92+gy*9.3}" width="5.8" height="5.8" rx="1.5" fill="${t.shades[n%5]}" opacity=".42"/>`;
  }
  let name = '';
  const glyphs = pixelGlyphs(cfg.name.toUpperCase().slice(0,8));
  const cell=9, gap=3, startX=690, startY=115;
  let idx=0;
  for (let ci=0;ci<glyphs.length;ci++) for (let y=0;y<7;y++) for (let x=0;x<5;x++) {
    if (glyphs[ci][y][x]==='1') name+=tile(startX+ci*6*(cell+gap)+x*(cell+gap),startY+y*(cell+gap),cell,t.shades[3+(idx%2)],idx*.018,'sq',2);
    idx++;
  }
  let roleLines=wrapWords(cfg.role,48);
  let svg=base(1280,420,t,await fontCss('HEADER '+cfg.name+' '+cfg.role+' '+cfg.location,t));
  svg=add(svg, label(t,42,38,'IDENTITY / 001')+txt(42,405,'SHADOWBLUE  /  BUILT WITH INTENT',12,t.muted,500,'letter-spacing="1.8"')+mosaic+nameBg+name+
    `<rect class="sweep" x="675" y="95" width="5" height="170" fill="${t.accent}" opacity="0"/>`+
    roleLines.map((line,i)=>txt(690,260+i*24,line,15,t.text,500)).join('')+txt(690,316,'⌖  '+cfg.location,15,t.muted,400)+
    txt(690,365,'DESIGN  ·  ENGINEERING  ·  EXPERIMENTATION',11,t.muted,600,'letter-spacing="1.5"')+
    roundRect(1090,65,145,34,t.soft,t.border,17)+txt(1162,87,'OPEN TO BUILD',10,t.text,700,'text-anchor="middle" letter-spacing="1"'));
  return svg;
}
function pixelGlyphs(value) {
 const map={A:['01110','10001','10001','11111','10001','10001','10001'],B:['11110','10001','10001','11110','10001','10001','11110'],C:['01111','10000','10000','10000','10000','10000','01111'],D:['11110','10001','10001','10001','10001','10001','11110'],E:['11111','10000','10000','11110','10000','10000','11111'],F:['11111','10000','10000','11110','10000','10000','10000'],G:['01111','10000','10000','10111','10001','10001','01111'],H:['10001','10001','10001','11111','10001','10001','10001'],I:['11111','00100','00100','00100','00100','00100','11111'],J:['00111','00010','00010','00010','10010','10010','01100'],K:['10001','10010','10100','11000','10100','10010','10001'],L:['10000','10000','10000','10000','10000','10000','11111'],M:['10001','11011','10101','10101','10001','10001','10001'],N:['10001','11001','11001','10101','10011','10011','10001'],O:['01110','10001','10001','10001','10001','10001','01110'],P:['11110','10001','10001','11110','10000','10000','10000'],Q:['01110','10001','10001','10001','10101','10010','01101'],R:['11110','10001','10001','11110','10100','10010','10001'],S:['01111','10000','10000','01110','00001','00001','11110'],T:['11111','00100','00100','00100','00100','00100','00100'],U:['10001','10001','10001','10001','10001','10001','01110'],V:['10001','10001','10001','10001','10001','01010','00100'],W:['10001','10001','10001','10101','10101','11011','10001'],X:['10001','10001','01010','00100','01010','10001','10001'],Y:['10001','10001','01010','00100','00100','00100','00100'],Z:['11111','00001','00010','00100','01000','10000','11111'],' ':['00000','00000','00000','00000','00000','00000','00000']};
 return [...value].map(c=>map[c]??map[' ']);
}

async function makeAbout(t) {
 const lines=cfg.about.slice(0,4).map((x,i)=>({message:x.message,date:x.date,hash:shortHash(x.message)}));
 let svg=base(1280,240,t,await fontCss(lines.map(x=>x.message).join(' '),t));
 let content=label(t,36,34,'COMMIT HISTORY / 002')+(sample?sampleMark(t):'');
 content+=`<path class="pop" style="--d:.1s" d="M55 58 V205" stroke="${t.accent}" stroke-width="2" stroke-dasharray="4 5" fill="none"/>`;
 lines.forEach((line,i)=>{
  const y=82+i*39;
  content+=`<circle class="pop" style="--d:${i*.18}s" cx="55" cy="${y-5}" r="5" fill="${t.accent}"/>`;
  content+=txt(78,y-1,line.hash,13,t.accent,700)+txt(190,y-1,line.message,15,t.text,500)+txt(1140,y-1,i===0?'(HEAD -> main)':line.date,12,t.muted,500,'text-anchor="end"');
 });
 return add(svg,content);
}

async function makeStack(t) {
 let svg=base(1280,250,t,await fontCss(cfg.stack.join(' '),t));
 let content=label(t,32,35,'TOOLCHAIN / 003');
 const cellW=148, cellH=80, startX=32, startY=62, gapX=8, gapY=10;
 cfg.stack.slice(0,16).forEach((slug,i)=>{
  const x=startX+(i%8)*(cellW+gapX), y=startY+Math.floor(i/8)*(cellH+gapY);
  const name=slugName(slug), icon=iconMarkup(slug,t);
  content+=roundRect(x,y,cellW,cellH,t.bg,t.border,12,`class="pop" style="--d:${i*.09}s"`)+
   `<g transform="translate(${x+15} ${y+18})">${icon}</g>`+txt(x+50,y+46,name,12,t.text,600);
 });
 return add(svg,content);
}
function slugName(s) { return ({nodejs:'Node.js',cplusplus:'C++',scikitlearn:'scikit-learn',postgresql:'PostgreSQL'})[s]??s.replace(/(^|[-_])([a-z])/g,(_,a,b)=>b.toUpperCase()); }
function iconMarkup(slug,t) {
 const aliases={nodejs:'Nodedotjs',cplusplus:'Cplusplus',scikitlearn:'Scikitlearn'};
 const key=aliases[slug]??slug.replace(/(^|[-_])([a-z])/g,(_,a,b)=>b.toUpperCase());
 const icon=icons[`si${key}`] ?? icons[`si${slugName(slug).replace(/[^a-z0-9]/gi,'')}`];
 if (icon?.path) return `<svg width="27" height="27" viewBox="0 0 24 24" fill="${t.text}"><path d="${icon.path}"/></svg>`;
 return `<svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="${t.accent}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18 12 4l8 14H4Z"/><path d="M8 14h8M12 10v8"/></svg>`;
}

async function makeStats(t) {
 const entries=[['COMMITS',github.stats.commits],['PULL REQUESTS',github.stats.prs],['ISSUES',github.stats.issues],['STARS',github.stats.stars],['REPOSITORIES',github.stats.repos]];
 let svg=base(630,300,t,await fontCss(entries.map(x=>x[0]).join(' '),t));
 let content=label(t,26,32,'ACTIVITY / 004')+(sample?sampleMark(t,630):'');
 const max=Math.max(1,...entries.map(x=>x[1]));
 entries.forEach(([name,value],i)=>{
  const x=38+i*116, height=value?Math.max(12,Math.log1p(value)/Math.log1p(max)*130):12, y=236-height;
  content+=txt(x+25,y-14,String(value),17,t.text,700,'text-anchor="middle"')+roundRect(x,y,50,height,t.shades[Math.min(4,Math.max(1,Math.ceil(height/32)))],t.border,5,`class="pop" style="--d:${i*.16}s"`);
  for(let k=1;k<Math.ceil(height/14);k++) content+=`<path d="M${x+2} ${y+k*14}h46" stroke="${t.bg}" stroke-width="2" opacity=".7"/>`;
  content+=txt(x+25,260,name,9,t.muted,700,'text-anchor="middle"');
 });
 return add(svg,content);
}

async function makeLanguages(t) {
 let langs=github.languages.slice(0,5);
 if (!langs.length) langs=[{name:'JavaScript',percent:38},{name:'Python',percent:30},{name:'HTML',percent:16},{name:'CSS',percent:10},{name:'Other',percent:6}];
 const total=langs.reduce((s,l)=>s+l.percent,0)||1;
 const percentages=langs.map(l=>({...l,percent:l.percent/total*100}));
 let colors=percentages.map((_,i)=>t.shades[Math.min(4,i+1)]);
 let squares='';
 for(let i=0;i<100;i++) {
  let cumulative=0, chosen=0;
  for(let j=0;j<percentages.length;j++){ cumulative+=percentages[j].percent; if(i<cumulative){chosen=j;break;} }
  const x=32+(i%10)*23, y=68+Math.floor(i/10)*19;
  squares+=tile(x,y,16,colors[chosen],i*.025,'sq',3);
 }
 let svg=base(630,300,t,await fontCss(langs.map(x=>x.name).join(' '),t));
 let content=label(t,26,32,'LANGUAGE MIX / 005')+(sample?sampleMark(t,630):'')+squares;
 percentages.forEach((l,i)=>{
  const y=88+i*34;
  content+=`<rect x="300" y="${y-12}" width="10" height="10" rx="2" fill="${colors[i]}"/>`+txt(322,y-2,l.name,12,t.text,500)+txt(575,y-2,`${l.percent.toFixed(1)}%`,12,t.muted,600,'text-anchor="end"');
 });
 return add(svg,content);
}

async function makeStreak(t) {
 const days=github.calendar.days;
 const year=new Date().getUTCFullYear();
 let normalized=days;
 if (!normalized.length) {
  const start=new Date(Date.UTC(year,0,1));
  normalized=Array.from({length:365},(_,i)=>({date:new Date(start.getTime()+i*86400000).toISOString().slice(0,10),contributionCount:(i*7%11<4)?(i*3%5):0,contributionLevel:['NONE','FIRST_QUARTILE','SECOND_QUARTILE','THIRD_QUARTILE','FOURTH_QUARTILE'][i*13%5]}));
 }
 const maxCells=371, gridStart=32, top=76, size=12, gap=4;
 let grid='';
 normalized.slice(-371).forEach((d,i)=>{
  const x=gridStart+Math.floor(i/7)*(size+gap), y=top+(i%7)*(size+gap);
  const level=d.contributionLevel??(d.contributionCount===0?'NONE':d.contributionCount<2?'FIRST_QUARTILE':d.contributionCount<4?'SECOND_QUARTILE':d.contributionCount<7?'THIRD_QUARTILE':'FOURTH_QUARTILE');
  grid+=tile(x,y,size,colorForLevel(level,t),i*.004,'sq',2);
 });
 const streak=github.streak;
 let svg=base(1280,280,t,await fontCss('CONTRIBUTIONS CURRENT STREAK LONGEST STREAK',t));
 let content=label(t,32,34,'CONTRIBUTION YEAR / 006')+(sample?sampleMark(t):'')+grid;
 const sx=900;
 content+=txt(sx,104,String(github.calendar.totalContributions),40,t.text,700)+txt(sx,130,'TOTAL CONTRIBUTIONS',11,t.muted,700,'letter-spacing="1.3"');
 content+=txt(sx,181,String(streak.current),29,t.text,700)+txt(sx+78,181,'CURRENT STREAK',11,t.muted,700,'letter-spacing="1"');
 content+=txt(sx,224,String(streak.longest),29,t.text,700)+txt(sx+78,224,'LONGEST STREAK',11,t.muted,700,'letter-spacing="1"');
 content+=txt(900,252,`${dateLabel(streak.longestStart)} — ${dateLabel(streak.longestEnd)}`,11,t.muted,500);
 return add(svg,content);
}

async function makeProjectHeading(t) { return add(base(1280,100,t,await fontCss('SELECTED WORK PROJECTS',t)),label(t,32,38,'SELECTED WORK / 007')+txt(32,72,'Projects built to learn, solve and ship.',22,t.text,600)); }
async function makeProject(project,t,index) {
 let svg=base(630,210,t,await fontCss(`${project.name} ${project.description} ${project.tags.join(' ')}`,t));
 const langColor=({Python:'#3572A5',JavaScript:'#F1E05A',TypeScript:'#3178C6',C:'#555555',Java:'#B07219'})[project.language]??t.accent;
 let content=label(t,26,32,`PROJECT / 0${index+1}`)+txt(26,76,safeText(project.name,34),20,t.text,700)+
  txt(26,111,safeText(project.description,74),12,t.muted,400)+txt(26,132,safeText(project.description.slice(74),74),12,t.muted,400)+
  `<circle cx="32" cy="164" r="5" fill="${langColor}"/>`+txt(45,168,project.language,11,t.text,600);
 let x=26;
 for(const tag of project.tags.slice(0,3)) { const w=tag.length*7+18; content+=roundRect(x,178,w,21,t.soft,t.border,10)+txt(x+w/2,192,tag,9,t.text,600,'text-anchor="middle"'); x+=w+8; }
 return add(svg,content);
}
async function makeLink(link,t,index) {
 const names={github:'GitHub',instagram:'Instagram',linkedin:'LinkedIn',email:'Email'};
 const iconNames={github:'github',instagram:'instagram',linkedin:'linkedin',email:'gmail'};
 const name=names[link]??link;
 let svg=base(300,110,t,await fontCss(name,t));
 let content=`<g transform="translate(30 34)">${iconMarkup(iconNames[link]??link,t)}</g>`+txt(76,62,name.toUpperCase(),14,t.text,700,'letter-spacing="1.4"')+txt(76,82,'CONNECT  ↗',9,t.muted,500,'letter-spacing="1.2"');
 return add(svg,content);
}
async function makeFooter(t) {
 let content=label(t,32,32,'SESSION / 009')+txt(32,70,'$ git push origin main',17,t.text,600);
 for(let i=0;i<44;i++) content+=tile(32+i*26,83,17,t.shades[Math.min(4,Math.floor(i/9))],i*.03,'sq',3);
 content+=txt(1280-32,70,'Everything up-to-date',14,t.muted,500,'text-anchor="end"');
 return add(base(1280,120,t,await fontCss('git push origin main Everything up-to-date',t)),content);
}

const cardMap = new Map();
for (const [themeName,t] of Object.entries(themes)) {
 const cards={
  '01-header':await makeHeader(t), '02-about':await makeAbout(t), '03-stack':await makeStack(t),
  '04-stats':await makeStats(t), '05-languages':await makeLanguages(t), '06-streak':await makeStreak(t),
  '07-projects-heading':await makeProjectHeading(t), '12-footer':await makeFooter(t)
 };
 for(let i=0;i<cfg.projects.length;i++) cards[`08-project-${i+1}`]=await makeProject(cfg.projects[i],t,i);
 for(const link of ['github','instagram','linkedin','email']) cards[`13-link-${link}`]=await makeLink(link,t,0);
 for(const [name,svg] of Object.entries(cards)) {
  const filename=`${name}-${themeName}.svg`;
  await writeFile(path.join(outDir,filename),svg,'utf8');
  cardMap.set(`${name}-${themeName}`,svg);
 }
}

const image=(name,alt,width)=>`<picture><source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="./profile/cards/${name}-light.svg"><img src="./profile/cards/${name}-dark.svg" alt="${esc(alt)}" width="${width}" /></picture>`;
const linked=(url,name,alt,width)=>`<a href="${esc(url)}">${image(name,alt,width)}</a>`;
const half=(html)=>`<td width="49%" valign="top">${html}</td>`;
const quarter=(html)=>`<td width="23%" valign="top">${html}</td>`;
let readme=`<!-- Generated by profile/render.mjs. Edit profile/config.json, then run npm run render. -->\n\n`;
readme+=image('01-header',`${cfg.name} — ${cfg.role}, ${cfg.location}`, '100%')+'\n\n';
readme+=image('02-about','Animated git log showing four recent milestones','100%')+'\n\n';
readme+=image('03-stack','Animated grid of development tools and technologies','100%')+'\n\n';
readme+=`<table><tr>${half(image('04-stats','GitHub commits, pull requests, issues, stars and repositories','100%'))}${half(image('05-languages','Language composition shown as a 10 by 10 pixel grid','100%'))}</tr></table>\n\n`;
readme+=image('06-streak','GitHub contribution calendar, total contributions and streaks','100%')+'\n\n';
readme+=image('07-projects-heading','Selected work and featured projects','100%')+'\n\n';
readme+=`<table><tr>${cfg.projects.slice(0,2).map((p,i)=>half(linked(p.url,`08-project-${i+1}`,`${p.name}: ${p.description}`,'100%'))).join('')}</tr><tr>${cfg.projects.slice(2,4).map((p,i)=>half(linked(p.url,`08-project-${i+3}`,`${p.name}: ${p.description}`,'100%'))).join('')}</tr></table>\n\n`;
const linkKeys=['instagram','github','linkedin','email'];
readme+=`<table><tr>${linkKeys.map((key)=>{const href=cfg.links[key];return quarter(href?linked(href,`13-link-${key}`,`${key} contact link`,'100%'):image(`13-link-${key}`,`${key} link — add URL in profile/config.json`,'100%'));}).join('')}</tr></table>\n\n`;
readme+=image('12-footer','Git push terminal footer','100%')+'\n';
await writeFile('README.md',readme,'utf8');
console.log(`Rendered ${cardMap.size} SVG cards (${Object.keys(themes).length} themes) and README.md${sample?' using clearly labelled sample metrics':''}.`);

async function readJson(file) { try { return JSON.parse(await readFile(file,'utf8')); } catch { return null; } }
async function loadIcons() { try { return await import('simple-icons'); } catch { console.warn('simple-icons not installed; using fallback line icons.'); return {}; } }
async function loadFont() {
 const candidates=['profile/JetBrainsMono-Regular.ttf','/usr/share/fonts/truetype/jetbrains/JetBrainsMono-Regular.ttf'];
 for(const p of candidates) try { return await readFile(p); } catch {}
 try {
  const url='https://raw.githubusercontent.com/JetBrains/JetBrainsMono/master/fonts/ttf/JetBrainsMono-Regular.ttf';
  const r=await fetch(url); if(r.ok) { const b=Buffer.from(await r.arrayBuffer()); await writeFile('profile/JetBrainsMono-Regular.ttf',b); return b; }
 } catch {}
 return null;
}
async function fontCss(text) {
 if (!fontBuffer) return '';
 try {
  const subsetModule=await import('subset-font');
  const subsetFont=subsetModule.default??subsetModule;
  const subset=await subsetFont(fontBuffer,[...new Set(String(text)+'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;!?()[]{}+-_/→⌖$')].join(''),{targetFormat:'woff2'});
  return `@font-face{font-family:JB;src:url(data:font/woff2;base64,${Buffer.from(subset).toString('base64')}) format('woff2');font-weight:100 900}`;
 } catch(error) { console.warn(`Font subsetting unavailable: ${error.message}`); return ''; }
}
