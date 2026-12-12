const {chromium}=require('playwright');
const assert=require('node:assert/strict');

const pilot=process.env.PILOT_TEST_URL || 'http://127.0.0.1:3000';
const invite='r1.2000000000.'+'D'.repeat(22)+'.'+'H'.repeat(43);
const device='Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try {
  let attempts=0;
  const start=async(iphone,installed=false)=>{
   const context=await browser.newContext({viewport:{width:390,height:844},...(iphone?{userAgent:device,isMobile:true,hasTouch:true}:{})});
   if(iphone)await context.addInitScript(({installed})=>{
    Object.defineProperty(navigator,'standalone',{value:installed});
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>window.__copiedInvite=value}});
   },{installed});
   await context.route('https://riders.example.invalid/v1/**',route=>{
    const request=route.request(), headers={'access-control-allow-origin':new URL(pilot).origin,'access-control-allow-methods':'GET, POST, PATCH, DELETE, OPTIONS','access-control-allow-headers':'authorization, content-type'};
    if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(request.url().endsWith('/session')&&request.method()==='POST'){
     attempts++;
     assert.equal(request.postDataJSON().accessCode,invite);
     return route.fulfill({status:201,headers,json:{token:'test-session',user:{id:'123',name:'Ahmet'}}});
    }
    return route.fulfill({status:200,headers,json:{peers:[],calls:[],messages:[]}});
   });
   return [context,await context.newPage()];
  };
  const field='Davet kodu';
  const [androidContext,android]=await start(false);
  await android.goto(pilot+'/#davet='+invite);
  await android.getByText('Davet kodun hazır.').waitFor();
  assert.equal(await android.getByLabel(field).inputValue(),invite);
  assert.equal(new URL(android.url()).hash,'');
  assert.equal(attempts,0,'Opening a private link must not consume it');
  assert(!await android.evaluate(code=>JSON.stringify({...localStorage,...sessionStorage}).includes(code),invite));
  await android.getByLabel('Adın').fill('Ahmet');
  await android.getByRole('button',{name:'Katıl'}).click();
  await android.getByRole('heading',{name:'Sürücüler'}).waitFor();
  assert.equal(attempts,1);
  await androidContext.close();

  const [iosContext,ios]=await start(true);
  await ios.goto(pilot+'/#davet='+invite);
  await ios.getByRole('button',{name:'Davet kodunu kopyala'}).click();
  assert.equal(await ios.evaluate(()=>window.__copiedInvite),invite);
  assert(await ios.getByRole('button',{name:'Ana ekrandan aç'}).isDisabled());
  assert.equal(attempts,1,'Safari tab must not consume one-use invite before installation');
  await iosContext.close();

  const [installedContext,installed]=await start(true,true);
  await installed.goto(pilot+'/#davet='+invite+'&extra=1');
  await installed.waitForFunction(()=>location.hash==='');
  assert.equal(await installed.getByLabel(field).inputValue(),'');
  await installed.getByLabel('Adın').fill('Deniz');
  await installed.getByLabel(field).fill(invite);
  await installed.getByRole('button',{name:'Katıl'}).click();
  await installed.getByRole('heading',{name:'Sürücüler'}).waitFor();
  assert.equal(attempts,2);
  await installedContext.close();
  console.log('PASS: fragment scrubbed without signup, malformed fragment rejected, iPhone Safari copy then installed manual paste, explicit join only.');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
