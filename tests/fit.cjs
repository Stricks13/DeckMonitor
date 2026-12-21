const {chromium}=require('playwright');
const assert=require('assert');
const {pathToFileURL}=require('url');

(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  const page=await browser.newPage();
  try{page.setDefaultTimeout(3500);await page.addInitScript(()=>{window.__TAURI__={core:{invoke:async()=>null}};});
  await page.goto(pathToFileURL(process.cwd()+'/ui/index.html').href);

  // Click #options then 배경 구도 button to open wall fit dialog
  await page.click('#options');await page.click('#pref-wall');
  await page.locator('#settings').getByText('배경 구도',{exact:true}).click();
  await page.waitForSelector('#wallFit[open]');

  // Change x range and fit via fill/selectOption
  await page.fill('#wfx','75');
  await page.selectOption('#wffit','contain');
  await page.fill('#wfy','30');

  // Save and verify CSS variables on scene
  await page.click('.saveFit');
  await page.waitForSelector('#wallFit',{state:'hidden'});
  await page.reload();
  assert.equal(await page.locator('#scene>*').first().evaluate(n=>getComputedStyle(n).objectFit),'contain');
  let vars=await page.$eval('#scene',el=>({fit:el.style.getPropertyValue('--fit'),x:el.style.getPropertyValue('--x'),y:el.style.getPropertyValue('--y')}));
  assert.strictEqual(vars.fit,'contain');
  assert.strictEqual(vars.x,'75%');
  assert.strictEqual(vars.y,'30%');

  // Reload and verify persistence from localStorage
  await page.reload();
  vars=await page.$eval('#scene',el=>({fit:el.style.getPropertyValue('--fit'),x:el.style.getPropertyValue('--x'),y:el.style.getPropertyValue('--y')}));
  assert.strictEqual(vars.fit,'contain');
  assert.strictEqual(vars.x,'75%');

  // Reset then cancel preserves saved values
  await page.click('#options');await page.click('#pref-wall');
  await page.locator('#settings').getByText('배경 구도',{exact:true}).click();
  await page.waitForSelector('#wallFit[open]');
  await page.click('.resetFit');
  await page.click('.cancelFit');
  await page.waitForSelector('#wallFit',{state:'hidden'});
  vars=await page.$eval('#scene',el=>({fit:el.style.getPropertyValue('--fit'),x:el.style.getPropertyValue('--x')}));
  assert.strictEqual(vars.fit,'contain');
  assert.strictEqual(vars.x,'75%');

  console.log('PASS')}finally{await browser.close()}
})();