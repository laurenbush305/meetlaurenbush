import { chromium, webkit } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const site = (process.env.QA_SITE || 'https://meetlaurenbush.com').replace(/\/$/,'');
const stage = process.env.QA_STAGE || 'public';
const release = process.env.QA_SHA || 'unknown';
const out = 'release-qa';
fs.mkdirSync(out,{recursive:true});
const routes = ['/','/casting-sheet.html','/talent-resume.html','/project-live-hosting.html','/project-scrambled-up.html','/project-finance-explainer.html','/project-pickleball-bag.html','/project-dear-diary-montis.html','/project-honcho-centerline.html'];
const widths = [[1440,1000],[1024,900],[820,1180],[768,1024],[430,900],[390,844],[360,800]];
const report = {site,stage,release,layouts:[],videos:[],links:[],print:[],failures:[],externalUnverified:[]};
const checkedTargets=new Map();
const fail=(s)=>report.failures.push(s);
const safeName=r=>r==='/'?'home':r.slice(1).replace('.html','');
const open=async(page,r)=>{const response=await page.goto(site+r,{waitUntil:'domcontentloaded',timeout:30000});if(!response?.ok())throw new Error('HTTP '+response?.status()+' '+r);await page.evaluate(()=>document.fonts.ready)};
const videoExpected={'/':21.37,'/project-live-hosting.html':136.74,'/project-finance-explainer.html':85.17,'/project-pickleball-bag.html':86.27,'/project-dear-diary-montis.html':96.64};
const chrome=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required']});
const safari=await webkit.launch();
for(const [engine,browser,viewportList] of [['chromium',chrome,widths],['webkit',safari,[[1440,1000],[768,1024],[390,844]]]]){
 for(const [width,height] of viewportList){
  const ctx=await browser.newContext({viewport:{width,height},colorScheme:'light'});
  for(const route of routes){
   const page=await ctx.newPage();
   const consoleErrors=[],badResponses=[];
   page.on('pageerror',e=>consoleErrors.push(String(e)));
   page.on('response',r=>{if(r.status()>=400&&new URL(r.url()).origin===new URL(site).origin)badResponses.push(r.status()+' '+r.url())});
   try{
    await open(page,route);
    const state=await page.evaluate(async()=>{
      for(const i of document.images)i.loading='eager';
      await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
      const visible=sel=>{const e=document.querySelector(sel);if(!e)return false;const r=e.getBoundingClientRect();return getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden'&&r.width>0&&r.height>0};
      const allIds=[...document.querySelectorAll('[id]')].map(e=>e.id);
      const content=document.body.innerText;
      return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,brokenImages:[...document.images].filter(i=>!i.naturalWidth).map(i=>i.getAttribute('src')),duplicates:allIds.filter((id,i)=>allIds.indexOf(id)!==i),h1:document.querySelectorAll('h1').length,metrics:visible('.v2-depth-stats .v2-stat:nth-child(3)'),creditStrip:visible('.credit-strip'),range:visible('.range-section'),thirdBrain:visible('.operator-proof article:nth-child(3)'),brainPhoto:visible('.operator-photo img'),factStrip:visible('.project-ledger'),notes:visible('.project-notes'),social:visible('.lb-social-hero a'),mp4Links:[...document.querySelectorAll('a')].filter(a=>/\.mp4\b/i.test(a.innerText)||/\.mp4(?:$|[?#])/i.test(a.getAttribute('href')||'')).length,internalLanguage:/\b(?:public-safe|local portfolio video|no performance metrics claimed|previously approved portfolio footage|on this site|timed gameplay)\b/i.test(content),sourceFlags:/Honcho requested the collaboration|Michael Yo told Lauren|host-celsius-a52\.mp4|explain-portrait[^\s"']*\.(jpg|png|webp)/i.test(document.documentElement.outerHTML),driveLink:[...document.querySelectorAll('a,source,video')].some(e=>/drive\.google\.com|docs\.google\.com/i.test(e.getAttribute('href')||e.getAttribute('src')||''))};
    });
    report.layouts.push({engine,route,width,height,...state,consoleErrors,badResponses});
    if(state.scrollWidth>width||state.brokenImages.length||state.duplicates.length||state.h1!==1||state.mp4Links||state.internalLanguage||state.sourceFlags||state.driveLink||consoleErrors.length||badResponses.length)fail(engine+' '+route+' '+width+' layout/source error '+JSON.stringify({overflow:state.scrollWidth>width,broken:state.brokenImages,duplicate:state.duplicates,h1:state.h1,mp4Links:state.mp4Links,language:state.internalLanguage,sourceFlags:state.sourceFlags,driveLink:state.driveLink,consoleErrors,badResponses}));
    if(route==='/'&&(!state.metrics||!state.social))fail('Homepage hidden metric/social '+width+' '+engine);
    if(route==='/casting-sheet.html'&&(!state.creditStrip||!state.range||!state.thirdBrain||!state.brainPhoto))fail('Casting sections hidden '+width+' '+engine);
    if(route.startsWith('/project-')&&route!=='/project-live-hosting.html'&&(!state.factStrip||!state.notes))fail('Project fact strip/notes hidden '+route+' '+width+' '+engine);
    if(route==='/project-finance-explainer.html'&&width<=430){
      const bounds=await page.locator('.evidence-media video').evaluate(v=>{const r=v.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height,fit:getComputedStyle(v).objectFit,viewport:innerWidth}});
      if(bounds.left<0||bounds.right>bounds.viewport+1||bounds.fit!=='contain'||bounds.width/bounds.height<1.65)fail('Finance phone video bounds '+JSON.stringify(bounds));
    }
    if(engine==='chromium'&&[1440,768,390].includes(width))await page.screenshot({path:path.join(out,stage+'-'+width+'-'+safeName(route)+'.png'),fullPage:true,animations:'disabled'});
    if(engine==='chromium'&&[1440,390].includes(width)&&route in videoExpected){
      const video=page.locator('video').first();
      await video.scrollIntoViewIfNeeded();
      const result=await video.evaluate(async v=>{
        const muted=v.muted;
        v.preload='auto';
        await Promise.race([v.readyState>=2?Promise.resolve():new Promise((resolve,reject)=>{v.addEventListener('loadeddata',resolve,{once:true});v.addEventListener('error',()=>reject(new Error(v.error?.message||'media error')),{once:true});v.load()}),new Promise((_,reject)=>setTimeout(()=>reject(new Error('load timeout')),15000))]);
        const duration=v.duration;
        await Promise.race([v.play(),new Promise((_,reject)=>setTimeout(()=>reject(new Error('play timeout')),12000))]);
        const start=v.currentTime;
        await new Promise(r=>setTimeout(r,1300));
        const advanced=v.currentTime-start;
        v.pause();
        v.currentTime=duration*.5;
        await Promise.race([new Promise(resolve=>v.addEventListener('seeked',resolve,{once:true})),new Promise(r=>setTimeout(r,2500))]);
        const seeked=Math.abs(v.currentTime-duration*.5)<1;
        return {duration,muted,advanced,seeked,paused:v.paused,readyState:v.readyState,error:v.error?.message||null,source:v.currentSrc};
      });
      report.videos.push({route,width,...result});
      if(result.muted||result.advanced<0.2||!result.seeked||!result.paused||result.error||Math.abs(result.duration-videoExpected[route])>1.0)fail('Video failed '+route+' '+width+' '+JSON.stringify(result));
    }
    if(engine==='chromium'&&width===1440){
      // Click every actual link occurrence. Capture mailto locally to avoid sending email.
      const links=await page.locator('a[href]').evaluateAll(as=>as.map((a,i)=>({i,href:a.getAttribute('href'),text:a.innerText.trim()||a.getAttribute('aria-label')||'',url:a.href})));
      for(const link of links){
        const entry={route,...link};
        try{
          const a=page.locator('a[href]').nth(link.i);
          if(link.href.startsWith('mailto:')){
            await page.evaluate(()=>{window.__clickedHref=null;document.addEventListener('click',function listener(e){const a=e.target.closest('a');if(a?.href.startsWith('mailto:')){e.preventDefault();window.__clickedHref=a.href;}},{once:true,capture:true})});
            await page.evaluate(()=>document.activeElement?.blur()); await a.click({timeout:4000});
            const actual=await page.evaluate(()=>window.__clickedHref);
            const parsed=new URL(link.href);
            entry.clicked=actual===link.url;
            entry.subject=parsed.searchParams.get('subject');entry.hasBody=!!parsed.searchParams.get('body');
            if(!entry.clicked||(/book|inquir|opportunity|quote|plan your event/i.test(link.text)&&(!entry.subject||!entry.hasBody)))fail('Booking link failed '+route+' '+link.text);
          }else{
            const target=new URL(link.url);
            if(!['http:','https:'].includes(target.protocol)){entry.skipped='non-http';report.links.push(entry);continue;}
            const internal=target.origin===new URL(site).origin||(stage==='candidate'&&target.hostname==='meetlaurenbush.com');
            // Use the real browser click; preserve the originating page for the next link.
            await page.evaluate(()=>{window.__clickedHref=null;document.addEventListener('click',e=>{const a=e.target.closest('a[href]');if(a){e.preventDefault();window.__clickedHref=a.href;}},{once:true,capture:true})});
            try{await page.evaluate(()=>document.activeElement?.blur()); await a.click({timeout:4000});}catch(e){if(/skip to/i.test(link.text)){await a.focus();await page.keyboard.press('Enter');}else throw e;}
            entry.clicked=(await page.evaluate(()=>window.__clickedHref))===link.url;
            if(!entry.clicked)fail('Link click failed '+route+' '+link.text);
            if(internal||stage==='public'){
              const to=internal?site+target.pathname+target.search+target.hash:link.url;
              if(!checkedTargets.has(to)){
                const dest=await ctx.newPage();
                let targetResult;
                try{
                  const response=await dest.goto(to,{waitUntil:'domcontentloaded',timeout:15000});
                  let fragment=true;
                  if(internal&&target.hash)fragment=await dest.evaluate(id=>!!document.getElementById(id),decodeURIComponent(target.hash.slice(1)));
                  targetResult={status:response?.status()||0,url:dest.url(),fragment,ok:!!response?.ok()&&fragment};
                }catch(e){targetResult={ok:false,error:String(e)}}
                await dest.close();checkedTargets.set(to,targetResult);
              }
              entry.destination=checkedTargets.get(to);
              if(!entry.destination.ok){if(internal)fail('Internal link destination failed '+route+' '+link.href+' '+JSON.stringify(entry.destination));else report.externalUnverified.push({url:link.url,result:entry.destination});}
            }
          }
        }catch(e){entry.error=String(e);fail('Link interaction '+route+' '+link.text+' '+String(e));}
        report.links.push(entry);
      }
    }
    if(engine==='chromium'&&width===1440&&['/talent-resume.html','/casting-sheet.html'].includes(route)){
      if(route==='/talent-resume.html'){
       await page.evaluate(()=>{window.__printCalled=false;window.print=()=>{window.__printCalled=true}});
       await page.getByRole('button',{name:'Print / Save as PDF'}).click();
       if(!await page.evaluate(()=>window.__printCalled))fail('Print button not wired');
      }
      await page.emulateMedia({media:'print'});
      const pdf=path.join(out,stage+'-'+safeName(route)+'-print.pdf');
      await page.pdf({path:pdf,format:'Letter',printBackground:true,preferCSSPageSize:true});
      const pages=Number(execFileSync('pdfinfo',[pdf],{encoding:'utf8'}).match(/^Pages:\s+(\d+)/m)?.[1]);
      if(route==='/casting-sheet.html'&&(!Number.isInteger(pages)||pages<2||pages>3))fail('Casting PDF must be 2–3 Letter pages; got '+pages);
      report.print.push({route,pages,bytes:fs.statSync(pdf).size,button:route==='/talent-resume.html'?'passed':'not applicable',file:pdf});
    }
   }catch(e){fail(engine+' '+route+' '+width+' '+String(e));}
   await page.close();
  }
  await ctx.close();
 }
 await browser.close();
}
fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({stage,release,layoutCount:report.layouts.length,videoCount:report.videos.length,linkCount:report.links.length,printCount:report.print.length,failures:report.failures,externalUnverified:report.externalUnverified},null,2));
if(report.failures.length)process.exitCode=1;
