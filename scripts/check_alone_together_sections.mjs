import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import {chromium} from 'playwright-core';
const root=path.resolve('wiki/bjarke');
const server=createServer(async(req,res)=>{try{
 const name=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html'));
 if(!name.startsWith(root+path.sep))throw Error('path');
 res.setHeader('Content-Type',name.endsWith('.html')?'text/html':'application/octet-stream');res.end(await readFile(name));
}catch{res.statusCode=404;res.end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
let page;
try{
 page=await browser.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(60000);
 await page.route('**/*',route=>route.request().url().startsWith(origin)||route.request().url().startsWith('blob:')?route.continue():route.abort());
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.$tw&&$tw.rootWidget);
 const parsed=await page.evaluate(async()=>{
  const source=$tw.wiki.getTiddler('Alone Together').fields['abc-source'];
  const ABC=await $tw.modules.execute('$:/plugins/huwiki/abc/loader.js').load();
  const before=source.replace(/^%%score .*$/m,'%%score 1 2 3 4 5 {6 7} 8 (9 10)');
  const clean=value=>JSON.stringify(value,(key,value)=>['startChar','endChar'].includes(key)?undefined:value);
  const audioUnchanged=clean(ABC.parseOnly(source)[0].setUpAudio({chordsOff:true}))===clean(ABC.parseOnly(before)[0].setUpAudio({chordsOff:true}));
  const model=$tw.modules.execute('$:/plugins/huwiki/repertoire/model.js');
  const views=model.availableViews($tw.wiki,'Alone Together');
  const view=views.find(view=>view.abc&&(!view.sourceTitle||view.sourceTitle==='Alone Together'));
  if(!view)throw Error('Missing Alone Together ABC view: '+JSON.stringify(views));
  const Book=$tw.modules.execute('$:/plugins/huwiki/repertoire/book-widget.js')['huwiki-repertoire-book'];
  const host=document.createElement('section');host.id='alone-section-test';document.body.appendChild(host);
  window.aloneBook=new Book({type:'huwiki-repertoire-book',attributes:{piece:{type:'string',value:'Alone Together'},role:{type:'string',value:view.role}}},{wiki:$tw.wiki,parentWidget:$tw.rootWidget,document});
  aloneBook.render(host,null);host.scrollIntoView();window.aloneScore=aloneBook._score;
  return {directive:source.match(/^%%score .*$/m)[0],audioUnchanged};
 });
 assert.equal(parsed.directive,'%%score [1 | 2] [3 | 4 | 5] [{6 | 7} 8 (9 10)]');assert.equal(parsed.audioUnchanged,true);
 await page.locator('#alone-section-test .huwabc-page svg').first().waitFor();
 async function checkGeometry(locator){
  const rows=await locator.locator('svg').evaluateAll(svgs=>svgs.filter(svg=>svg.querySelector('.abcjs-staff')&&svg.getBoundingClientRect().width>0&&svg.getBoundingClientRect().height>0).map(svg=>{
   const staves=[...svg.querySelectorAll('.abcjs-staff')].map(staff=>staff.getBBox());
   const bars=[...svg.querySelectorAll('.abcjs-bar')].flatMap(group=>{
    const measure=Number(group.getAttribute('class').match(/abcjs-mm(\d+)/)[1]);
    return [...group.querySelectorAll('path')].map(path=>{const b=path.getBBox();return {x:b.x,y:b.y,width:b.width,height:b.height,measure};});
   });
   const joins=[];
   for(let i=0;i<staves.length-1;i++){
    const part=i%9;if(part===8)continue;
    const y=(staves[i].y+staves[i].height+staves[i+1].y)/2;
    const last=Math.max(...bars.filter(b=>b.y<=staves[i+1].y+staves[i+1].height&&b.y+b.height>=staves[i].y).map(b=>b.measure));
    const joined=bars.some(b=>b.measure<last&&b.y+.5<y&&b.y+b.height-.5>y);
    joins.push({part,joined,...(joined!==[0,2,3,5].includes(part)?{top:[staves[i].x,staves[i].y,staves[i].width,staves[i].height],bottom:[staves[i+1].x,staves[i+1].y,staves[i+1].width,staves[i+1].height],last,bars:bars.slice(0,5)}:{})});
   }
   return {systems:staves.length/9,brackets:svg.querySelectorAll('.abcjs-bracket').length,braces:svg.querySelectorAll('.abcjs-brace').length,joins};
  }));
  assert.ok(rows.length);
  for(const row of rows){assert.ok(Number.isInteger(row.systems));assert.equal(row.brackets,3*row.systems);assert.equal(row.braces,row.systems);for(const join of row.joins)assert.equal(join.joined,[0,2,3,5].includes(join.part),JSON.stringify(join));}
  return rows.length;
 }
 const live=await checkGeometry(page.locator('#alone-section-test'));
 assert.equal(await page.evaluate(()=>aloneScore.openPrintPreview()),true);
 const dialog=page.locator('.huwabc-print-overlay');await dialog.waitFor();
 const pdfSystems=await checkGeometry(dialog);
 const save=dialog.getByRole('link',{name:'Gem PDF',exact:true});await save.waitFor({state:'visible'});
 const [download]=await Promise.all([page.waitForEvent('download'),save.click()]);
 const data=await readFile(await download.path());assert.equal(data.subarray(0,5).toString(),'%PDF-');
 // Check the actual PDF pixels along the joined lines, as well as SVG geometry.
 const pixels=await dialog.evaluate(async root=>{
  const bytes=new Uint8Array(await(await fetch([...root.querySelectorAll('a')].find(a=>a.download).href)).arrayBuffer());
  const binary=new TextDecoder('latin1').decode(bytes),regex=/\/Subtype \/Image[\s\S]*?\/Length (\d+) >>\nstream\n/g,images=[];let match;
  while((match=regex.exec(binary))){const start=match.index+match[0].length;images.push(bytes.slice(start,start+Number(match[1])));regex.lastIndex=start+Number(match[1]);}
  const pages=[...root.querySelectorAll('.huwabc-page')];let checked=0;const bad=[];
  for(let pi=0;pi<pages.length;pi++){
   const bitmap=await createImageBitmap(new Blob([images[pi]],{type:'image/jpeg'})),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);
   const body=pages[pi].querySelector('.huwabc-page-body'),w=bitmap.width*parseFloat(body.style.width)/100,x=(bitmap.width-w)/2;let y=14*200/25.4;
   for(const svg of body.querySelectorAll('.huwabc-system-block svg')){
    const vb=svg.viewBox.baseVal,staves=[...svg.querySelectorAll('.abcjs-staff')].map(staff=>staff.getBBox()),paths=[...svg.querySelectorAll('.abcjs-bar path')].map(path=>path.getBBox());
    for(let i=0;i<staves.length-1;i++)if([0,2,3,5].includes(i%9)){
     const middle=(staves[i].y+staves[i].height+staves[i+1].y)/2,b=paths.find(b=>b.y+.5<middle&&b.y+b.height-.5>middle);if(!b)throw Error('Missing joined barline');
     const px=x+(b.x+b.width/2-vb.x)*w/vb.width,py=y+(middle-vb.y)*w/vb.width,data=ctx.getImageData(Math.round(px)-2,Math.round(py)-1,5,3).data;let dark=0;
     for(let k=0;k<data.length;k+=4)if(data[k]<215&&data[k+1]<215&&data[k+2]<215)dark++;
     checked++;if(!dark)bad.push({page:pi+1,part:i%9});
    }
    y+=w*vb.height/vb.width;
   }
   bitmap.close();
  }
  return {pages:images.length,checked,bad};
 });
 assert.ok(pixels.checked>0);assert.deepEqual(pixels.bad,[]);console.log('Alone Together sections verified',{live,pdfSystems,pdfBytes:data.length,...pixels});
}catch(error){
 if(page)console.error('Reader state',await page.locator('#alone-section-test').evaluate(el=>({text:el.textContent.slice(0,2000),svg:el.querySelectorAll('svg').length,pages:el.querySelectorAll('.huwabc-page').length})).catch(()=>null));
 await mkdir('test-results/alone-together',{recursive:true});if(page)await page.screenshot({path:'test-results/alone-together/failure.png',fullPage:true}).catch(()=>{});throw error;
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
