#!/usr/bin/env node
/** Render a supplied, already checked ABC lead sheet to a vector A4 PDF.
 * Source music stays outside this repository. ABC line breaks are respected,
 * and each complete staff system stays on one printed page.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url),options={};
for(let i=2;i<process.argv.length;i++){
 const name=process.argv[i];
 if(!['--abc','--abcjs','--out','--label','--notes'].includes(name)||!process.argv[i+1])
  throw Error('Usage: --abc FILE --abcjs FILE --out FILE [--label TEXT] [--notes TEXT]');
 options[name.slice(2)]=process.argv[++i];
}
if(!options.abc||!options.abcjs||!options.out)throw Error('--abc, --abcjs and --out are required');
const abc=await fs.readFile(options.abc,'utf8');
const title=/^T:\s*(.+)$/m.exec(abc)?.[1]||path.basename(options.abc,'.abc');
const composer=/^C:\s*(.+)$/m.exec(abc)?.[1]||'';
// Print the title and provenance as HTML, leaving musical fields unchanged.
const engraved=abc.replace(/^[TCSN]:[^\n]*\n/gm,'')
 .replace(/^(K:.*)$/m,'%%vocalfont Arial 12\n%%gchordfont Arial 14\n%%partsfont Arial bold 14\n%%systemsep 22\n%%staffsep 22\n$1');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({headless:true,
 executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',
 args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width:980,height:1200}}),errors=[];
 page.on('pageerror',error=>errors.push(String(error)));
 await page.setContent(`<!doctype html><meta charset="utf-8"><style>
 @page{size:A4;margin:13mm 12mm 15mm}
 *{box-sizing:border-box}body{margin:0;color:#17231f;background:white;font:12px Arial,sans-serif}
 header{margin:0 0 7mm;break-after:avoid}h1{font-size:23px;margin:0 0 3mm;line-height:1.15}
 .credit{font-size:12px;margin:0 0 3mm}.label{font-size:12px;color:#294a3d;margin:0}
 #score{width:100%;display:block!important;position:static!important;overflow:visible!important}
 #score>div{break-inside:avoid;page-break-inside:avoid;margin:0 0 1.5mm;overflow:visible!important}
 #score svg{display:block;width:100%;height:auto;overflow:visible}
 .notes{font-size:9px;line-height:1.45;margin:5mm 0 0;color:#42534b;break-inside:avoid}
 </style><header><h1></h1><p class="credit"></p><p class="label"></p></header><main id="score"></main><p class="notes"></p>`);
 await page.addScriptTag({path:path.resolve(options.abcjs)});
 const rendered=await page.evaluate(({abc,title,composer,label,notes})=>{
  document.title=title;
  document.querySelector('h1').textContent=title;
  document.querySelector('.credit').textContent=composer;
  document.querySelector('.label').textContent=label||'';
  document.querySelector('.notes').textContent=notes||'';
  const tunes=window.ABCJS.renderAbc('score',abc,{
   oneSvgPerLine:true,responsive:'resize',staffwidth:696,scale:1,
   paddingtop:0,paddingbottom:6,paddingleft:3,paddingright:3,
   add_classes:true,minPadding:5,wrap:null
  });
  return {warnings:tunes.flatMap(tune=>tune.warnings||[]),
   systems:document.querySelectorAll('#score svg').length,
   notes:document.querySelectorAll('#score .abcjs-note').length};
 },{abc:engraved,title,composer,label:options.label,notes:options.notes});
 if(errors.length||rendered.warnings.length||!rendered.systems)
  throw Error(JSON.stringify({errors,...rendered}));
 await page.evaluate(()=>document.fonts.ready);
 const footer='<div style="font:9px Arial;color:#637069;width:100%;text-align:right;padding:0 12mm">'+
  '<span class="pageNumber"></span> / <span class="totalPages"></span></div>';
 await fs.mkdir(path.dirname(path.resolve(options.out)),{recursive:true});
 await page.pdf({path:path.resolve(options.out),format:'A4',printBackground:true,
  preferCSSPageSize:true,displayHeaderFooter:true,headerTemplate:'<div></div>',footerTemplate:footer,
  margin:{top:'13mm',bottom:'15mm',left:'12mm',right:'12mm'}});
 if(process.env.ABC_RENDER_DEBUG)await fs.writeFile(process.env.ABC_RENDER_DEBUG,await page.content());
 console.log(JSON.stringify({file:path.resolve(options.out),...rendered}));
}finally{await browser.close();}
