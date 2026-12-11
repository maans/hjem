/* Browser smoke: both print modes must display real content and launch native print. */
import assert from "node:assert/strict";
import path from "node:path";
import {pathToFileURL,fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(import.meta.url);
const browserModule=process.env.PLAYWRIGHT_MODULE||"playwright-core";
const {chromium}=require(browserModule);
const browser=await chromium.launch({
 headless:true,executablePath:process.env.CHROME_BIN||"/usr/bin/google-chrome",
 args:["--no-sandbox","--disable-dev-shm-usage"]
});
try{
 const page=await browser.newPage({viewport:{width:980,height:850}});
 const errors=[];
 page.on("pageerror",error=>errors.push(String(error)));
 await page.goto(pathToFileURL(path.join(root,"wiki/musik/index.html")).href,{waitUntil:"domcontentloaded"});
 await page.locator('[data-musik-print="chords"]').first().waitFor({timeout:30000});
 const chordButton=page.locator('button[data-musik-print="chords"]').first();
 await chordButton.click();
 await page.locator("#musik-print-preview .mp-grid .mp-bar").first().waitFor({timeout:15000});
 const bars=await page.locator("#musik-print-preview .mp-bar").count();
 const gridColumns=await page.locator('#musik-print-preview .mp-grid').first().evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(/\s+/).length);
 assert.equal(gridColumns,4,'Chord print preview must show four bars per row');
 const configBars=await page.evaluate(()=>$tw.wiki.getTiddler('Lille store verden').fields['abc-bars-per-line']);
 assert.equal(configBars,'4','Interactive ABC view must show four bars per staff');
 assert.equal(bars,34,"Expected exactly 34 handwritten ABC bars");
 assert.equal(await page.locator('#musik-print-preview a[href$="akkorder.pdf"]').count(),1);
 await page.locator("#musik-print-preview button").filter({hasText:"Luk"}).click();
 assert.equal(await page.locator("#musik-print-preview").count(),0);
 // The original ABC player's print icon must also route to the new preview.
 const original=page.locator('.tc-tiddler-frame[data-tiddler-title="Lille store verden"] button.huwabc-print-score').first();
 if(await original.count()){
  await original.click();
  await page.locator("#musik-print-preview .mp-bar").first().waitFor({timeout:15000});
  assert.equal(await page.locator("#musik-print-preview .mp-bar").count(),34);
  await page.locator("#musik-print-preview button").filter({hasText:"Luk"}).click();
 }
 await page.locator('button[data-musik-print="notes"]').first().click();
 await page.locator("#musik-print-preview .mp-notes svg").first().waitFor({timeout:15000});
 const systems=await page.locator("#musik-print-preview .mp-notes svg").count();
 assert.ok(systems>=4,"Expected actual ABCJS score systems, found "+systems);
 assert.equal(await page.locator('#musik-print-preview a[href$="noder.pdf"]').count(),1);
 await page.evaluate(()=>{window.print=()=>{window._musikPrintSmoke=true;}});
 await page.locator('#musik-print-preview button.mp-primary').click();
 assert.equal(await page.evaluate(()=>window._musikPrintSmoke),true,"Native print action did not fire");
 await page.locator("#musik-print-preview button").filter({hasText:"Luk"}).click();
 // Open the actual full text renderer and exercise its independent transport.
 await page.setViewportSize({width:768,height:600});
 await page.getByRole('link',{name:'Sangark – akkorder over teksten',exact:true}).first().click();
 const songFrame=page.locator('.tc-tiddler-frame[data-tiddler-title="Happy Xmas (War Is Over) – Sangark"]');
 const scrollBar=songFrame.locator('.huwabc-autoscroll');
 await scrollBar.waitFor({state:'visible',timeout:30000});
 const scrollButton=scrollBar.locator('button[data-action="toggle"]');
 await scrollButton.scrollIntoViewIfNeeded();
 await page.waitForTimeout(600); // Let TiddlyWiki finish the article-opening scroll.
 const scrollStart=await page.evaluate(()=>document.scrollingElement.scrollTop);
 await scrollButton.click();
 assert.equal(await scrollButton.getAttribute('aria-pressed'),'true','Text scroller did not start');
 await page.waitForFunction(start=>document.scrollingElement.scrollTop>start+2,scrollStart,{timeout:5000});
 await scrollButton.click();
 assert.equal(await scrollButton.getAttribute('aria-pressed'),'false','Text scroller did not pause');
 await page.emulateMedia({media:'print'});
 assert.equal(await scrollBar.isVisible(),false,'Autoscroll controls must not be printed');
 await page.emulateMedia({media:'screen'});
 const failing=errors.filter(s=>!/AudioContext|soundfont/i.test(s));
 assert.deepEqual(failing,[],"Page JavaScript errors");
 console.log("MusikWiki print smoke passed:",bars,"bars,",systems,"score SVGs, native print called");
}finally{await browser.close();}
