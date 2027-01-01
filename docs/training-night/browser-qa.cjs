const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5197/?dev=981',{waitUntil:'networkidle'});
 const close=page.getByRole('button',{name:'Отлично',exact:true});
 if(await close.isVisible())await close.click();
 await page.getByRole('button',{name:'Тренировки',exact:true}).click({timeout:15000});
 const summary=page.getByText('Подсказки по прошлым тренировкам',{exact:true});
 await summary.waitFor({timeout:15000});await summary.click();
 const proof=page.getByText(/Подходов стало больше; прежний вес не подставляем автоматически/).first();
 await proof.waitFor();const text=await proof.innerText();
 if(!text.includes('короткий сон'))throw Error('No short-sleep explanation');
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('horizontal overflow');
 await proof.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.QA_SCREENSHOT});
 if(errors.length)throw Error(errors.join('; '));
 console.log(JSON.stringify({viewport:'390x844',realEndpoint:true,explanation:text,pageErrors:errors},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)})
