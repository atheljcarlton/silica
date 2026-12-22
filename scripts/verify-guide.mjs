import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {strict as assert} from 'node:assert'
import {mkdirSync} from 'node:fs'
const runs=[
 ['detect',12,'go',1],['count','go','go',0],['area','go',6,1],['amplitude',.5,180,0],['phase',180,0,0],
 ['wave',6,'go',1],['barrier',.4,3,1],['bond',2.5,'go',1],['split',2.5,'go',0],
 ['bands',100,'go',1],['states','go','go',0],['outer','go','go',1],['swap','go','go',0],['spectrum','17','18',0],['hole','go',1,1],
 ['heat',300,680,0],['volts',1,'go',1],['resist',7,'go',0],['junction',0,'go',1],
 ['balance',.19,'go',0],['bias',-.45,.45,0],['gate',.3,1,1],['channel',1,0,0],['logic',1.8,'logic',1]
]
const local=process.env.GUIDE_URL
const server=local?null:await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'})
await server?.listen()
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1366,height:768}})
page.setDefaultTimeout(11000)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-200))})
const el=s=>page.locator(s)
const click=s=>el(s).click()
const button=()=>click('.gMain')
const shots=process.env.GUIDE_SHOTS
if(shots)mkdirSync(shots,{recursive:true})
const shot=async(name)=>{if(shots)await page.screenshot({path:shots+'/'+name+'.png'})}
async function adjust(target){
 if(typeof target==='string'&&/^\d+$/.test(target)){await page.getByText('State '+target,{exact:true}).last().click()}
 else if(target==='go'||target==='logic')await click('.gControls .gAction')
 if(typeof target==='number'||target==='logic')await el('#measurement').evaluate((e,value)=>{
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,String(value))
   e.dispatchEvent(new Event('input',{bubbles:true}))
 },target==='logic'?.9:target)
 await el('.gMeter.met').waitFor()
}
try{
 await page.goto((local||server.resolvedUrls.local[0])+'#guide')
 await el('.gPin').waitFor()
 await shot('start')
 for(const [id,a,b,answer] of runs){
   await el('.gPin').waitFor()
   await click('.gTerm');await el('.gDefinition').waitFor();await click('.gDefinition button')
   assert(await el('.gPin text').innerText().catch(()=>el('.gPin text').textContent()))
   while(await el('.gSteps button:first-child.active').count())await button()
   if(id==='swap')await page.getByLabel('Replacement site').selectOption('3')
   await adjust(a)
   await button()
   await adjust(b)
   const val=await el('.gMeter strong').textContent()
   assert(!/undefined|NaN|Infinity/.test(val))
   if(id==='count')await page.waitForTimeout(1100)
   await shot(id)
   if(['hole','heat','bond','channel','junction'].includes(id)){
     await page.getByRole('button',{name:/Open full lab/}).click()
     await el('.microDesk, .devicePlots').first().waitFor()
     await page.getByRole('button',{name:/Guided course/}).first().click()
     assert.equal(await el('.gMeter strong').textContent(),val)
   }
   const cut=await el('.gTeacher').evaluate(e=>e.scrollHeight-e.clientHeight)
   console.log(id,val,cut>2?'scroll '+cut:'')
   await button()
   await el('.gChoice').nth(1-answer).click()
   await el('.gChoice.wrong').waitFor()
   await el('.gChoice').nth(answer).click()
   await el('.gChoice.right').waitFor()
   if(id!=='logic')await button()
 }
 await page.reload()
 await el('.gNotebook').waitFor()
 assert.equal(await el('.gNotebook span').innerText(),String(runs.length))
 await click('.gNotebook')
 assert.equal(await el('.gDrawer section').count(),runs.length)
 await click('.gClose')
 await click('.gExplore')
 await page.getByRole('button',{name:/Guided course/}).first().click()
 await el('.gGuide').waitFor()
 await page.setViewportSize({width:390,height:844})
 await page.waitForSelector('.gFigure'); await shot('phone')
 assert(await el('.gGuide').evaluate(e=>e.scrollWidth<=e.clientWidth))
 assert.deepEqual(errors,[])
 console.log('All guided investigations complete')
}catch(e){
 console.log(errors.slice(-4),(await el('body').innerText()).slice(-620))
 await shot('error')
 throw e
}finally{
 await browser.close()
 await server?.close()
}
