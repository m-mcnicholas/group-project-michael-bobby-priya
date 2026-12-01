async page=>{
 const b=page.context().browser(),cases=[["small",320,568,true],["phone",390,844,true],["landscape",844,390,true],["reported",512,746,true],["tablet",835,1112,true],["desktop",1280,900,false],["dark-reduced",390,844,true]];
 return {runtime:b.version(),cases:await Promise.all(cases.map(async([name,width,height,touch])=>{
  const c=await b.newContext({viewport:{width,height},isMobile:touch&&name!=="tablet",hasTouch:touch,serviceWorkers:"block",locale:"en-US",timezoneId:"America/Los_Angeles",reducedMotion:name==="dark-reduced"?"reduce":"no-preference"});
  const p=await c.newPage(),checks=[],errors=[];p.setDefaultTimeout(8000);p.on("pageerror",e=>errors.push(e.message));
  const yes=(v,l)=>{if(!v)throw Error(l);checks.push(l);};
  const act=(el,options)=>touch?el.tap(options):el.click(options);
  const shot=s=>p.screenshot({path:"/private/tmp/duckplan-inline-due-"+name+"-"+s+".png"});
  const f=p.locator("#task-form"), editor=p.locator("#task-modal"), drawer=p.locator("#task-deadline-options"), popup=p.locator("#task-timing-panel"), add=f.locator('[data-add-task-timing="due"]'), w=p.locator("#due-time-wheel"), trigger=f.getByRole("button",{name:"Due time",exact:true});
  const date=f.locator("[name=dueDate]"),time=f.locator("[name=dueTime]"),hour=w.getByRole("spinbutton",{name:"Hour",exact:true}), minute=w.getByRole("spinbutton",{name:"Minute",exact:true}), ampm=w.getByRole("spinbutton",{name:"AM or PM",exact:true});
  const ready=id=>p.waitForFunction(id=>{const e=document.getElementById(id);return e.open&&!e.dataset.popupMotion;},id);
  const idle=id=>p.waitForFunction(id=>!document.getElementById(id).dataset.uiExpansion,id);
  const see=el=>el.evaluate(e=>e.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"}));
  const title="Deadline wheel "+name;
  const clickNew=async()=>{const phone=p.locator("#phone-add-task");await act(await phone.isVisible()?phone:p.locator("#plan-selected-date"));await ready("task-modal");};
  const reopen=async()=>{await p.getByRole("button",{name:"View details for "+title,exact:true}).filter({visible:true}).first().click();await act(p.locator("#calendar-task-preview").getByRole("button",{name:"Edit",exact:true}));await ready("task-modal");};
  let stage="open Add due date",failure;
  try{
   await p.goto("http://127.0.0.1:8798/?demo=features-20261130&v=inline-due-drawer-20261130#calendar",{waitUntil:"domcontentloaded",timeout:18000});await p.waitForFunction(()=>workAlertContextReady);
   if(name==="dark-reduced")await p.evaluate(()=>document.documentElement.dataset.theme="dark");
   await clickNew();
   await f.locator("[name=title]").fill(title);
   const addBox=await add.boundingBox();
   await p.evaluate(()=>{const row=document.querySelector("#task-deadline-options");document.drawerFrames=[];let count=0;const tick=()=>{document.drawerFrames.push({phase:row.dataset.uiExpansion,height:row.getBoundingClientRect().height});if(++count<300)requestAnimationFrame(tick);};requestAnimationFrame(tick);});
   await act(add);await idle("task-deadline-options");
   yes(await drawer.evaluate(e=>e.open&&e.parentElement.classList.contains("task-editor-timing"))&&await popup.isHidden(),"Add opens the inline deadline drawer");
   const dateTrigger=drawer.locator('[data-date-field="dueDate"]'), summary=drawer.locator("summary");
   yes(await dateTrigger.evaluate(e=>e===document.activeElement),"Due date field receives focus");
   const openHeight=(await drawer.boundingBox()).height;
   if(name==="dark-reduced")yes(await drawer.evaluate(e=>e.getAnimations().length===0),"drawer respects reduced motion");
   await shot("drawer");
   await act(summary);await add.waitFor();
   yes(await add.evaluate(e=>e===document.activeElement)&&await drawer.isHidden(),"empty drawer collapses and returns focus to Add");
   if(name!=="dark-reduced")yes(await p.evaluate(({start,end})=>["opening","closing"].every(phase=>document.drawerFrames.some(s=>s.phase===phase&&s.height>start+1&&s.height<end-1)),{start:addBox.height,end:openHeight}),"drawer has intermediate frames in both directions");
   await add.press("Enter");await idle("task-deadline-options");
   yes(await drawer.evaluate(e=>e.open),"Enter reopens the Add due date button");
   yes(await time.isHidden()&&await trigger.innerText()==="End of day","date-only state has a full-width time launcher");
   await shot("field");
   stage="text side and Escape";
   if(name==="landscape")await p.evaluate(()=>{const base=document.getElementById("due-time-wheel");document.dueFrames=[];let count=0;const tick=()=>{document.dueFrames.push({phase:base.dataset.uiExpansion,height:base.getBoundingClientRect().height});if(++count<200)requestAnimationFrame(tick);};requestAnimationFrame(tick);});
   await act(trigger,{position:{x:8,y:21}});await idle("due-time-wheel");
   yes(await w.isVisible()&&await trigger.getAttribute("aria-expanded")==="true","tap on the text side opens shared wheel");
   yes(await minute.getAttribute("aria-valuenow")==="59"&&await time.inputValue()==="","empty time shows an end-of-day draft without committing it");
   await shot("wheel");
   if(name==="dark-reduced")yes(await w.evaluate(e=>e.getAnimations().length===0),"wheel respects reduced motion");
   if(name==="phone"){
    await see(minute);const box=await minute.boundingBox(),x=box.x+box.width/2,y=box.y+box.height*.68;
    const cdp=await c.newCDPSession(p);await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
    for(let n=1;n<=7;n++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:y-n*8}]});
    await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await p.waitForFunction(()=>document.querySelector('#due-time-wheel [data-wheel-part="minute"]').getAttribute("aria-valuenow")!=="59");
    checks.push("touch swipe advances the minute wheel");
   }
   if(name==="desktop"){
    await see(minute);await minute.hover();await p.mouse.wheel(0,72);
    await p.waitForFunction(()=>document.querySelector('#due-time-wheel [data-wheel-part="minute"]').getAttribute("aria-valuenow")!=="59");
    checks.push("mouse wheel advances minutes");
   }
   await p.keyboard.press("Escape");await w.waitFor({state:"hidden"});
   yes(await drawer.evaluate(e=>e.open)&&await time.inputValue()===""&&await trigger.evaluate(e=>e===document.activeElement),"Escape closes only the wheel and restores focus");
   if(name==="landscape")yes(await p.evaluate(()=>{const samples=document.dueFrames;const peak=Math.max(...samples.map(s=>s.height));return ["opening","closing"].every(phase=>samples.some(s=>s.phase===phase&&s.height>2&&s.height<peak-2));}),"wheel has intermediate opening and closing frames");
   stage="icon and switch pickers";
   await act(trigger.locator("svg"));await w.waitFor();
   await act(dateTrigger);await w.waitFor({state:"hidden"});
   const datePanel=f.locator("#task-date-panel-dueDate");await datePanel.waitFor();
   await act(datePanel.getByRole("button",{name:"Today",exact:true}));await datePanel.waitFor({state:"hidden"});
   yes((await date.inputValue()).length===10&&await time.inputValue()==="","switching to the date picker leaves time unset");
   stage="exact minute and save";
   await act(trigger);await idle("due-time-wheel");
   await hour.press("Home");
   for(let i=0;i<3;i++)await hour.press("ArrowDown");
   await minute.press("Home");
   for(let i=0;i<7;i++)await minute.press("PageDown");
   await minute.press("ArrowDown");await minute.press("ArrowDown");
   await ampm.press("End");
   yes(await minute.getAttribute("aria-valuenow")==="37","wheel selects the exact minute");
   await act(w.getByRole("button",{name:"Done",exact:true}));await w.waitFor({state:"hidden"});
   yes(await time.inputValue()==="16:37"&&(await trigger.innerText()).includes("4:37"),"Done updates the box with 4:37 PM");
   await act(p.locator("#save-task"));await editor.waitFor({state:"hidden"});
   stage="verify saved task";
   await p.waitForFunction(title=>tasks.some(t=>t.title===title&&t.dueTime==="16:37"),title);
   checks.push("task saves the exact selected time");
   if(name==="phone"||name==="desktop"){
    stage="reload saved task";
    await p.reload({waitUntil:"domcontentloaded"});await p.waitForFunction(title=>tasks.some(t=>t.title===title&&t.dueTime==="16:37"),title);
    const dueDate=await p.evaluate(title=>tasks.find(t=>t.title===title)?.dueDate,title);
    stage="open Tasks navigation";
    await act(p.locator('button[data-view="tasks"]').filter({visible:true}).first());
    await p.waitForFunction(()=>document.body.dataset.view==="tasks");
    stage="existing deadline and Clear";
    await reopen();
    yes((await trigger.innerText()).includes("4:37")&&await time.inputValue()==="16:37","saved time renders in the normal editor after reload");
    await act(trigger,{position:{x:8,y:21}});await w.waitFor();await minute.press("ArrowDown");await act(w.getByRole("button",{name:"Cancel",exact:true}));await w.waitFor({state:"hidden"});
    yes(await time.inputValue()==="16:37","Cancel discards the wheel adjustment");
    await act(trigger);await w.waitFor();await act(w.getByRole("button",{name:"Clear",exact:true}));await w.waitFor({state:"hidden"});
    yes(await time.inputValue()===""&&await date.inputValue()===dueDate&&await trigger.innerText()==="End of day","Clear leaves the deadline date in place");
    await act(p.locator("#save-task"));await editor.waitFor({state:"hidden"});
    await p.reload({waitUntil:"domcontentloaded"});
    await p.waitForFunction(({title,dueDate})=>tasks.some(t=>t.title===title&&t.dueDate===dueDate&&!t.dueTime),{title,dueDate});
    checks.push("date-only deadline survives reload");
   }
   yes(errors.length===0,"no browser errors");
  }catch(e){failure=stage+": "+e.message;await shot("failure").catch(()=>{});}
  finally{await c.close();}
  return {name,width,height,checks,errors,failure};
 }))};
}
