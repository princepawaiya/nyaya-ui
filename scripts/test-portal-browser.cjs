/* Staging browser acceptance: synthetic, local server, no production calls. */
const engines=require("playwright");
const engine=process.env.SAM_BROWSER_ENGINE||"chromium";
if(!["chromium","webkit"].includes(engine))throw new Error("Unsupported browser engine");
const assert=require("node:assert/strict");
const base="http://127.0.0.1:3000";
const origin="https://samanjasya-odr-empanelment.samanjasya.com";
const widths=[1440,1024,390,320];
async function noOverflow(page,label){
  const measure=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:document.documentElement.clientWidth}));
  assert(measure.scroll<=measure.width+1,`${label}: horizontal overflow ${measure.scroll} > ${measure.width}`);
}
async function verify(page,locator,label){await locator.waitFor({state:"visible"});assert(await locator.isVisible(),label);}
async function run(){
  const browser=await engines[engine].launch({headless:true});
  try{
    for(const width of widths){
      const context=await browser.newContext({viewport:{width,height:900},reducedMotion:[1024,320].includes(width)?"reduce":"no-preference",isMobile:width<500,hasTouch:width<500,deviceScaleFactor:width<500?2:1});
      const page=await context.newPage(),errors=[];
      // No external network requests are permitted in this browser acceptance.
      await context.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
      page.on("pageerror",error=>errors.push(String(error)));
      await page.goto(base);
      await verify(page,page.getByRole("heading",{name:"Join Samanjasya ODR as a Neutral"}),"hero");
      await verify(page,page.getByRole("heading",{name:"Institutional Rules & Governance"}),"rules");
      await verify(page,page.locator('img[src="/institutional/approval-of-rules.webp"]').first(),"approval photograph");
      for (const src of ["/institutional/approval-of-rules.webp","/institutional/bhushan.webp","/institutional/sikri.webp","/institutional/bajpai.webp","/institutional/garg.webp"]) {
        const response=await context.request.get(base+src);assert(response.ok(),src);
      }
      // WebKit can report a visible image before its network load/decode finishes.
      // Wait for actual decoded pixels; a missing, invalid or broken logo still fails.
      const partnerBanner=page.getByRole("banner",{name:"Institutional partners"});
      for(const alt of ["NLU Delhi Foundation","Samanjasya ODR","National Law University, Delhi"]){
        const logo=partnerBanner.getByRole("img",{name:alt,exact:true});
        await verify(page,logo,"institutional logo "+alt);
        const src=await logo.getAttribute("src");
        assert(src&&src.startsWith("/"),"local original logo "+alt);
        await page.waitForFunction(({alt})=>{
          const img=Array.from(document.querySelectorAll('[role="banner"][aria-label="Institutional partners"] img')).find(el=>el.alt===alt);
          return Boolean(img&&img.complete&&img.naturalWidth>0&&img.naturalHeight>0);
        },{alt},{timeout:15000}).catch(async error=>{
          const state=await logo.evaluate(img=>({src:img.getAttribute("src"),complete:img.complete,naturalWidth:img.naturalWidth,naturalHeight:img.naturalHeight}));
          throw new Error("Failed to load original logo "+alt+" at "+engine+" "+width+"px: "+JSON.stringify(state),{cause:error});
        });
      }
      await noOverflow(page,"home "+width);
      const mainNav=page.getByRole("navigation",{name:"Main navigation"});
      await mainNav.getByRole("link",{name:"Advisory Board",exact:true}).click();
      await verify(page,page.getByRole("heading",{name:"Advisory Board",exact:true}),"advisory title");
      for(const name of ["Hon’ble Mr. Justice Ashok Bhushan","Hon’ble Mr. Justice Arjan Kumar Sikri (A.K. Sikri)","Prof. (Dr.) G.S. Bajpai","Prof. (Dr.) Risham Garg"]){
        await verify(page,page.getByRole("heading",{name,exact:true}),name);
      }
      assert.equal(await page.locator(".sam-board-card").count(),4);
      await noOverflow(page,"advisory "+width);
      await mainNav.getByRole("link",{name:"About Us"}).click();await verify(page,page.getByRole("heading",{name:"About Us"}),"about");await noOverflow(page,"about "+width);
      await mainNav.getByRole("link",{name:"Contact Us"}).click();await verify(page,page.getByRole("heading",{name:"Contact Us"}),"contact");await noOverflow(page,"contact "+width);
      await mainNav.getByRole("link",{name:"Home",exact:true}).click();
      await page.getByRole("button",{name:"Apply for Empanelment",exact:true}).first().click();
      await verify(page,page.getByRole("heading",{name:"Arbitrator Empanelment Application"}),"application");
      assert.equal(await page.locator(".sam-form-section").count(),6);
      assert.equal(await page.locator(".sam-form-section:visible").count(),1);
      await page.locator('input[name="firstName"]').fill("Synthetic");
      await page.locator('input[name="lastName"]').fill("Applicant");
      await page.locator('input[name="email"]').fill("synthetic@example.test");
      await page.locator('input[name="phone"]').fill("0000000000");
      await noOverflow(page,"personal "+width);
      const sectionNav=page.getByRole("navigation",{name:"Jump to application section"});
      for(const label of ["Professional Information","Arbitration Experience","Areas of Expertise","Upload Documents","Declaration & Consent"]){
        await sectionNav.getByRole("button",{name:label}).click();
        assert.equal(await page.locator(".sam-form-section:visible").count(),1);
        await noOverflow(page,label+" "+width);
        if(label==="Areas of Expertise"){
          await page.getByLabel("Other (Specify)",{exact:true}).check();
          await page.getByPlaceholder("Please specify other industry").fill("Synthetic expertise");
        }
        if(label==="Upload Documents"){
          assert.equal(await page.locator('input[type="file"]').count(),6);
          await page.getByLabel("CV",{exact:true}).setInputFiles({name:"synthetic.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.4\n%%EOF")});
          await verify(page,page.getByText("Attached: synthetic.pdf",{exact:false}),"CV attached");
        }
        if(label==="Declaration & Consent"){
          assert.equal(await page.locator('input[name="declarationDate"]').inputValue(),"");
          await page.locator('input[name="declarationName"]').fill("Synthetic Applicant");
          await page.locator('input[name="declarationDate"]').fill("2026-12-30");
        }
      }
      await page.getByRole("button",{name:"Show all sections"}).click();assert.equal(await page.locator(".sam-form-section:visible").count(),6);
      assert.equal(await page.locator('input[name="firstName"]').inputValue(),"Synthetic");
      await page.getByRole("button",{name:"Guided view"}).click();
      await page.getByRole("button",{name:"Save Draft (This Session)"}).click();
      await page.getByRole("button",{name:"Resume Saved Draft"}).click();
      await page.getByRole("navigation",{name:"Jump to application section"}).getByRole("button",{name:"Personal Details"}).click();
      assert.equal(await page.locator('input[name="firstName"]').inputValue(),"Synthetic");
      await page.getByRole("button",{name:"Preview Application",exact:true}).click();
      await verify(page,page.getByRole("heading",{name:"Preview Application"}),"preview");
      await verify(page,page.getByText("synthetic.pdf",{exact:true}),"file remains in app state");
      await noOverflow(page,"preview "+width);
      await page.getByRole("navigation",{name:"Main navigation"}).getByRole("link",{name:"Objective Test (Practice)"}).click();
      await verify(page,page.getByRole("heading",{name:"Arbitrator Practice Assessment"}),"practice");
      assert.equal(await page.locator('input[type="radio"]').count(),80);
      await page.locator('input[name="q-0"]').nth(1).check();
      assert(await page.locator('input[name="q-0"]').nth(1).isChecked());
      await noOverflow(page,"practice "+width);
      assert.deepEqual(errors,[],"uncaught browser errors");
      await context.close();console.log("PASS "+engine+" browser acceptance "+width+"px");
    }
    const response=await fetch(base+"/api/test/submit",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({answers:{"0":"Written"}})});
    assert(response.ok,"practice API local scoring");const result=await response.json();assert.equal(result.score,1);assert.equal(result.practiceOnly,true);assert.equal(result.certificateGenerated,false);
    assert.equal((await(await fetch(base+"/api/applications/submit")).json()).available,false,"real submissions disabled");
    assert.equal((await(await fetch(base+"/api/applicant/status")).json()).available,false,"real tracking disabled");
    console.log("PASS synthetic API checks; production not contacted");
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1});
