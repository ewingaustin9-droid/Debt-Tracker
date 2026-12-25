import { PGlite } from '@electric-sql/pglite'; import fs from 'fs'; import http from 'http'; import { createRequire } from 'module';
const { chromium } = createRequire('/')('playwright');  // uses a globally installed Playwright
process.chdir(import.meta.dirname); fs.mkdirSync('shots',{recursive:true});
const A='../', U={a:'11111111-1111-4111-8111-111111111111',b:'22222222-2222-4222-8222-222222222222',x:'33333333-3333-4333-8333-333333333333'};
const DEMO=process.argv[2]==='demo',PORT=DEMO?8098:8099;let bad=0; const ok=(n,c,x='')=>{ if(!c)bad++; console.log(c?'PASS':'FAIL',n,x) };
const db=new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
grant usage on schema auth to anon,authenticated; create publication supabase_realtime;
alter default privileges in schema public grant all on tables to anon,authenticated; alter default privileges in schema public grant execute on functions to anon,authenticated;
insert into auth.users values('${U.a}','person-one@example.com'),('${U.b}','person-two@example.com'),('${U.x}','x@example.com');`);
await db.exec(fs.readFileSync(A+'1-schema.sql','utf8'));
await db.exec(fs.readFileSync(A+'2-people.sql','utf8').replace('NAME ONE','Dana').replace('NAME TWO','Alex'));
await db.exec(`create role service_role; create schema net; create table net.calls(url text,body jsonb); create function net.http_post(url text,body jsonb) returns bigint language sql as $$insert into net.calls values(url,body);select 1::bigint$$;`);
await db.exec(fs.readFileSync(A+'4-negotiate.sql','utf8'));
await db.exec(fs.readFileSync(A+'3-notifications.sql','utf8').replace('create extension if not exists pg_net;',''));
const as=(uid,q,p=[])=>db.transaction(async t=>{await t.query(`select set_config('app.uid',$1,true)`,[uid||'']);await t.exec(`set local role ${uid?'authenticated':'anon'}`);return (await t.query(q,p)).rows});
const no=async(n,uid,q,p)=>{try{const r=await as(uid,q,p);ok(n,false,JSON.stringify(r))}catch(e){ok(n,true,'-> '+e.message)}};
const PUSH='BETSsPn7SA7TjphcH9wyQ6WsR9Zu3gzT04kqLnTunutDWwzjrfiyoA8Ew_MsC6pCaoJpZfGE1SG5b_UQQk5cfVw';let newPw='';const imgs=[],R={readable:true,store:'Target <i>',items:[{name:'Milk',price:3.49,taxable:false},{name:'Lamp <b>',price:40,taxable:true},{name:'Towels',price:20,taxable:true}],tax:4.95,other:0,total:68.44};const reads=[[200,R],[200,{...R,total:70}],[200,{readable:false,items:[],total:0}],[200,{readable:true,kind:'note',store:'What I owe',items:[{name:'Concert tickets',price:120,taxable:true},{name:'Gas',price:45.5,taxable:true},{name:'Rent help',price:600,taxable:true}],tax:0,other:-200,total:565.5}],[200,{readable:true,kind:'note',store:'',items:[{name:'Pizza',price:18,taxable:true},{name:'Uber',price:22.25,taxable:true}],tax:0,other:0,total:0}],[500,{error:'Receipt reading isn’t set up yet.'}]];
// server
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json'};
http.createServer(async(q,r)=>{const u=new URL(q.url,'http://x');let b='';for await(const c of q)b+=c;
 const send=(s,o)=>{r.writeHead(s,cors);r.end(o===undefined?'':JSON.stringify(o))};
 if(q.method==='OPTIONS')return send(200,{});
 if(u.pathname==='/config.js'){r.writeHead(200,{'content-type':'text/javascript'});return r.end(`window.TALLY_CONFIG={supabaseUrl:"http://localhost:${PORT}",supabaseKey:"k",pushKey:"${PUSH}"}`)}
 if(u.pathname.startsWith('/auth/v1/token')){const e=JSON.parse(b);const id={'person-one@example.com':U.a,'person-two@example.com':U.b,'x@example.com':U.x}[e.email];if(!id||e.password!=='pw')return send(400,{error_code:'invalid_credentials',msg:'Invalid login credentials'});
  const j=o=>Buffer.from(JSON.stringify(o)).toString('base64url');const exp=Math.floor(Date.now()/1e3)+9999;return send(200,{access_token:`${j({alg:'HS256'})}.${j({sub:id,exp})}.${j('s')}`,token_type:'bearer',expires_in:9999,expires_at:exp,refresh_token:'r',user:{id,email:e.email}})}
 if(u.pathname==='/auth/v1/user'&&q.method==='PUT'){newPw=JSON.parse(b).password;return send(200,{id:U.a,email:'person-one@example.com'})}
 if(u.pathname.startsWith('/auth'))return send(200,{});
 const tok=(q.headers.authorization||'').split('.')[1];let uid;try{uid=JSON.parse(Buffer.from(tok,'base64url')).sub}catch{}
 if(!DEMO&&u.pathname==='/reader.js'){r.writeHead(200,{'content-type':'text/javascript'});return r.end(`window.readPicture=async b=>{const x=await fetch('/fake-read?'+b.type),j=await x.json();if(!x.ok)throw Error(j.error);return j}`)}
 if(u.pathname==='/fake-read'){imgs.push(u.search);return send(...reads.shift())}
 try{if(u.pathname==='/rest/v1/members')return send(200,await as(uid,'select * from members'));
 if(u.pathname==='/rest/v1/entry_photos')return send(200,await as(uid,'select image from entry_photos where entry=$1',[u.searchParams.get('entry').slice(3)]));
 if(u.pathname==='/rest/v1/entries')return send(200,await as(uid,`select * from entries where status<>'cancelled' order by created_at desc limit 1000`));
 if(u.pathname.startsWith('/rest/v1/rpc/')){const f=u.pathname.split('/').pop(),o=JSON.parse(b),k=Object.keys(o);await as(uid,`select ${f}(${k.map((x,i)=>`${x}=>$${i+1}`)})`,Object.values(o));return send(204)}
 }catch(e){return send(400,{message:e.message,code:e.code})}
 try{const f=fs.readFileSync(A+(u.pathname==='/'?'index.html':u.pathname.slice(1)));r.writeHead(200,{'content-type':u.pathname.endsWith('.js')?'text/javascript':u.pathname==='/'?'text/html':'application/octet-stream'});r.end(f)}catch{send(404,{})}
}).listen(PORT);
const br=await chromium.launch(); const errs=[];
const page=async()=>{const c=await br.newContext({viewport:{width:390,height:844},hasTouch:true});const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(`http://localhost:${PORT}/`);return p};
const login=async(p,e,w='pw')=>{await p.fill('#email',e);await p.fill('#password',w);await p.click('#signin')};
const go=(p,t)=>p.click(`[data-tab=${t}]`), poke=p=>p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
if(!DEMO){
const a=await page(),b=await page(),x=await page();
await login(a,'person-one@example.com','no');await a.waitForFunction(()=>document.querySelector('#gateerr').textContent);ok('wrong password',true,await a.textContent('#gateerr'));await a.screenshot({path:'shots/gate.png'});
await login(a,'person-one@example.com');await login(b,'person-two@example.com');await login(x,'x@example.com');
await a.waitForSelector('#app:not([hidden])');await b.waitForSelector('#app:not([hidden])');
await x.waitForSelector('#leave:not([hidden])');ok('stranger sees nothing',await x.isHidden('#app'));
ok('empty',(await a.textContent('#who'))==='No debt yet');
const sub=async(p,k,amt,n)=>{await go(p,'confirm');await p.click(`[data-kind=${k}]`);await p.fill('#amount',amt);await p.fill('#note',n);await p.click('#submit')};
await no('debtor cannot set the start',U.a,`select set_starting_debt(gen_random_uuid(),5)`);await no('stranger cannot set the start',U.x,`select set_starting_debt(gen_random_uuid(),5)`);await no('anon cannot set the start',null,`select set_starting_debt(gen_random_uuid(),5)`);await no('zero start',U.b,`select set_starting_debt(gen_random_uuid(),0)`);
ok('debtor told who sets it',await a.isHidden('#start')&&(await a.textContent('#paid')).includes('sets the starting debt'),await a.textContent('#paid'));await a.waitForTimeout(900);await a.screenshot({path:'shots/s0.png'});
await b.waitForTimeout(900);await b.screenshot({path:'shots/s1.png'});await b.tap('#start');await b.waitForTimeout(500);for(const k of['1','0','0','0'])await b.tap(`[data-key="${k}"]`);await b.waitForTimeout(300);ok('start form is one number',await b.isHidden('#note')&&await b.isHidden('#seg')&&await b.isHidden('#snap'));await b.screenshot({path:'shots/s2.png'});
await b.tap('#unstart');await b.waitForTimeout(400);await go(b,'confirm');ok('leaving resets the form',await b.isVisible('#note')&&await b.inputValue('#amount')==='');await go(b,'home');
await b.tap('#start');await b.fill('#amount','1000');await b.tap('[data-key=ok]');await b.waitForTimeout(400);await b.tap('#submit');await b.waitForFunction(()=>document.querySelector('#total').textContent==='$1,000.00');ok('start counts at once',await b.isVisible('#home')&&await b.isHidden('#start'));
await no('start only once',U.b,`select set_starting_debt(gen_random_uuid(),5)`);await poke(a);await a.waitForFunction(()=>document.querySelector('#total').textContent==='$1,000.00');ok('debtor sees the start',true);
await sub(b,'charge','250.50','Laptop <b>x</b>');await b.waitForSelector('[data-act=cancel]');
await poke(a);await a.waitForSelector('#notice:not([hidden])');ok('notice',true,await a.textContent('#noticetext'));
await a.click('#notice');await a.click('[data-act=accept]');await go(a,'home');await a.waitForTimeout(1300);
ok('charge',await a.textContent('#total')==='$1,250.50',await a.textContent('#who'));
await go(a,'confirm');await a.click('[data-kind=payment]');await a.fill('#amount','1250.51');await a.fill('#note','n');ok('overpay blocked in UI',await a.isDisabled('#submit'));
await sub(a,'payment','250,50','Dec');await a.waitForSelector('[data-act=cancel]');await a.waitForTimeout(400);
ok('pending does not change total',await a.evaluate(()=>document.querySelector('#total').textContent)==='$1,250.50');
await poke(b);await b.click('[data-act=accept]');await go(b,'home');await b.waitForTimeout(1300);ok('payoff',await b.textContent('#total')==='$1,000.00',await b.textContent('#who'));
await sub(a,'payment','5','oops');await a.waitForSelector('[data-act=cancel]');await a.click('[data-act=cancel]');await a.waitForSelector('[data-act=cancel]',{state:'detached'});ok('cancel',true);
await sub(a,'payment','7','nope');await a.waitForSelector('[data-act=cancel]');await go(b,'confirm');await poke(b);await b.click('[data-act=decline]');await b.waitForTimeout(500);await poke(a);await go(a,'receipts');await a.waitForSelector('.row.off');
ok('receipts',await a.locator('.row').count()===4);const col=n=>a.locator('.row .num:not(small)').nth(n).evaluate(e=>getComputedStyle(e).color);ok('declined grey, payoff green, debt red',await col(0)==='rgb(152, 152, 159)'&&await col(1)==='rgb(48, 209, 88)'&&await col(2)==='rgb(255, 105, 97)');await go(b,'receipts');await poke(b);await b.waitForFunction(()=>document.querySelectorAll('.row').length===4);const cb=n=>b.locator('.row .num:not(small)').nth(n).evaluate(e=>getComputedStyle(e).color);ok('colours swapped for the person owed',await cb(0)==='rgb(152, 152, 159)'&&await cb(1)==='rgb(255, 105, 97)'&&await cb(2)==='rgb(48, 209, 88)');await b.screenshot({path:'shots/swap.png'});await a.locator('.row').nth(1).click();await a.waitForTimeout(600);ok('sheet',(await a.textContent('#sheet')).includes('$1,000.00'));
const bx=await a.locator('#grab').boundingBox();await a.mouse.move(200,bx.y+10);await a.mouse.down();await a.mouse.move(200,bx.y+160,{steps:4});await a.mouse.up();await a.waitForTimeout(600);ok('drag closes sheet',!await a.evaluate(()=>sheet.open));
await a.reload();await a.waitForSelector('#app:not([hidden])');ok('stays signed in',true);
// keypad + scan
await go(a,'confirm');await a.tap('#amount');await a.waitForTimeout(500);
for(const k of['1','2','.','5','5','9','del'])await a.tap(`[data-key="${k}"]`);ok('keypad',await a.inputValue('#amount')==='12.5',await a.inputValue('#amount'));
const kb=await a.locator('[data-key=ok]').boundingBox(),k3=await a.locator('[data-key="3"]').boundingBox(),am=await a.locator('#amount').boundingBox();ok('check right above keys',k3.y-kb.y-kb.height<=10&&am.y+am.height<=kb.y,JSON.stringify([am.y,kb.y,k3.y]));await a.screenshot({path:'shots/p1.png'});
await a.tap('[data-key=ok]');await a.waitForTimeout(600);ok('check moves to note, pad closes',await a.evaluate(()=>document.activeElement.id==='note'&&!document.querySelector('.padded')));await a.evaluate(()=>document.activeElement.blur());
const T=()=>a.textContent('#sum .t span:last-child');
await a.setInputFiles('#photo','sample.png');await a.waitForSelector('#use');ok('jpeg sent',imgs[0]==='?image/jpeg');ok('total ticked by default',await a.isChecked('#whole')&&await T()==='$68.44');
const tk=n=>a.locator(`label:has(#${n})`).tap();
await tk('i0');ok('untaxed item gets no tax',await T()==='$3.49'&&!await a.isChecked('#whole'),await T());await tk('i1');ok('item + its tax share',await T()==='$46.79',await T());await a.waitForTimeout(300);await a.screenshot({path:'shots/p2.png'});
await tk('i2');ok('all items = receipt total',await T()==='$68.44',await T());await tk('i2');
await a.tap('[data-price="1"]');await a.waitForTimeout(450);for(const k of['3','0'])await a.tap(`[data-key="${k}"]`);await a.tap('[data-key=ok]');await a.waitForTimeout(600);ok('edited price warns',await a.isVisible('#off'),await T());
await a.tap('[data-price="1"]');await a.waitForTimeout(450);for(const k of['4','0'])await a.tap(`[data-key="${k}"]`);await a.tap('[data-key=ok]');await a.waitForTimeout(600);ok('fixed price clears warning',!await a.isVisible('#off'));
await a.tap('#use');await a.waitForTimeout(500);ok('back on form',await a.inputValue('#amount')==='46.79',await a.textContent('#chiptext'));await a.waitForTimeout(500);const tb=await a.locator('#tabs').boundingBox();ok('tab bar stays put',Math.abs(tb.y+tb.height-830)<2,tb.y+tb.height);await a.screenshot({path:'shots/p3.png'});
await a.tap('#submit');await a.waitForSelector('[data-act=cancel]');await poke(b);await go(b,'confirm');await b.waitForSelector('#incoming summary');await b.click('#incoming summary');ok('other person sees items',(await b.textContent('#incoming')).includes('Lamp <b>'));await b.screenshot({path:'shots/p4.png'});await b.click('[data-act=accept]');await b.waitForTimeout(500);
await poke(a);await go(a,'receipts');await a.locator('.row').first().click();await a.waitForTimeout(500);ok('items on receipt',(await a.textContent('#sheet')).includes('Tax$3.30'));await a.screenshot({path:'shots/p5.png'});await a.click('[data-shut]');await a.waitForTimeout(500);await go(a,'confirm');
await a.setInputFiles('#photo','sample.png');await a.waitForSelector('#use');ok('mismatch warns',await a.isVisible('#off')&&await T()==='$70.00');await a.tap('#use');await a.tap('#submit');await a.waitForSelector('[data-act=cancel]');ok('mismatch whole submits',true);await a.click('[data-act=cancel]');await a.waitForSelector('[data-act=cancel]',{state:'detached'});
const bad2=async n=>{await a.setInputFiles('#photo','sample.png');await a.waitForFunction(()=>document.querySelector('#formerr').textContent);ok(n,await a.isHidden('#scan')&&await a.isVisible('#tabs'),await a.textContent('#formerr'))};
await bad2('unreadable');
await a.click('[data-kind=charge]');await a.setInputFiles('#photo','sample.png');await a.waitForSelector('#use');ok('note total less payment',await T()==='$565.50'&&!await a.isVisible('#off')&&(await a.textContent('#sum')).includes('Payments and adjustments-$200.00')&&!(await a.textContent('#scan')).includes('Tax'));await a.waitForTimeout(300);await a.screenshot({path:'shots/n1.png'});
await tk('i1');ok('note item keeps its full price',await T()==='$45.50',await T());await tk('whole');await a.tap('#use');await a.waitForTimeout(400);ok('chip without tax',!(await a.textContent('#chiptext')).includes('tax'),await a.textContent('#chiptext'));await a.tap('#submit');await a.waitForSelector('[data-act=cancel]');ok('note submits',true);await a.click('#outgoing summary');await a.locator('#outgoing').scrollIntoViewIfNeeded();await a.screenshot({path:'shots/n2.png'});await a.click('[data-act=cancel]');await a.waitForSelector('[data-act=cancel]',{state:'detached'});
await a.setInputFiles('#photo','sample.png');await a.waitForSelector('#use');ok('no written total: adds lines',await T()==='$40.25'&&(await a.textContent('#scan')).includes('No total was found'));await a.tap('[data-price="0"]');await a.waitForTimeout(450);await a.tap('[data-key="2"]');await a.tap('[data-key="0"]');await a.tap('[data-key=ok]');await a.waitForTimeout(600);ok('sum follows edits',await T()==='$42.25'&&await a.inputValue('[data-price=total]')==='42.25'&&!await a.isVisible('#off'));await a.screenshot({path:'shots/n3.png'});await a.tap('#back');
for(const n of['not set up'])await bad2(n);
await no('receipt must add up',U.a,`select submit_entry(gen_random_uuid(),'payment',500,'x','{"items":[{"name":"a","cents":1}],"tax":0,"other":0}')`);
const m=await br.newPage({viewport:{width:1990,height:850}});await m.setContent('<body style="margin:0;background:#444;display:flex;gap:8px">'+[1,2,3,4,5].map(i=>`<img src="data:image/png;base64,${fs.readFileSync('shots/'+['','p1','n1','n2','n3','p3'][i]+'.png','base64')}">`).join(''));await m.screenshot({path:'shots/all.png'});

// negotiate
const quietly=async(p,q)=>{for(let i=0;i<20&&await p.locator('[data-act=cancel],[data-act=accept]').count();i++){await p.locator('[data-act=cancel],[data-act=decline]').first().click();await p.waitForTimeout(500)}};
await go(a,'confirm');await quietly(a);await poke(b);await go(b,'confirm');await b.waitForSelector('[data-act]',{state:'detached'});
const was=await a.evaluate(()=>document.querySelector('#total').textContent);
await a.tap('#note');ok('no check on an empty box',await a.isHidden('#noteok'));await a.fill('#note','abc');{const f=await a.locator('#note').boundingBox(),k=await a.locator('#noteok').boundingBox();ok('check centred in the box',Math.abs(f.y+f.height/2-k.y-k.height/2)<.6&&Math.abs((f.x+f.width-k.x-k.width)-(k.y-f.y))<1.5,JSON.stringify([f,k]))}await a.waitForTimeout(500);await a.screenshot({path:'shots/k.png'});
await sub(b,'charge','45','Concert <i>ticket</i>');await b.waitForSelector('[data-act=cancel]');await poke(a);await a.waitForSelector('[data-act=negotiate]');await a.waitForTimeout(300);await a.screenshot({path:'shots/g1.png'});
await a.tap('[data-act=negotiate]');await a.waitForTimeout(500);for(const k of['4','5'])await a.tap(`[data-key="${k}"]`);ok('same amount refused',await a.isDisabled('#nsend')&&(await a.textContent('#nerr')).includes('same'));
await a.tap('[data-key=clear]');for(const k of['3','0'])await a.tap(`[data-key="${k}"]`);await a.tap('[data-key=ok]');await a.waitForTimeout(500);await a.fill('#nreason','I paid <b>parking</b>');await a.setInputFiles('#nphoto','sample.png');await a.waitForSelector('#nshot:not([hidden])');await a.evaluate(()=>document.activeElement.blur());await a.waitForTimeout(300);await a.screenshot({path:'shots/g2.png'});
await a.tap('#nsend');await a.waitForSelector('#nego',{state:'hidden'});await a.waitForSelector('[data-act=cancel]');ok('offer sent, total unchanged',await a.evaluate(()=>document.querySelector('#total').textContent)===was);
await poke(b);await b.waitForSelector('[data-act=negotiate]');ok('they see amount and reason',(await b.textContent('#incoming')).includes('$30.00')&&(await b.textContent('#incoming')).includes('I paid <b>parking</b>'));
await b.tap('[data-photo]');await b.waitForSelector('#incoming .shot');await b.waitForTimeout(300);ok('picture loads',await b.evaluate(()=>document.querySelector('#incoming .shot').naturalWidth>0));await b.screenshot({path:'shots/g3.png',fullPage:true});
await a.tap('[data-act=cancel]');await a.waitForSelector('[data-act=accept]');ok('taking it back restores the request',(await a.textContent('#incoming')).includes('$45.00'));
const offer=async(p,amt)=>{await p.waitForSelector('[data-act=negotiate]');await p.tap('[data-act=negotiate]');await p.fill('#namount',amt);await p.tap('[data-key=ok]');await p.waitForTimeout(400);await p.tap('#nsend');await p.waitForSelector('#nego',{state:'hidden'})};
await offer(a,'30');await poke(b);await b.waitForFunction(()=>document.querySelector('#incoming').textContent.includes('$30.00'));await offer(b,'40');await poke(a);await a.waitForFunction(()=>document.querySelector('#incoming .big')?.textContent.includes('$40.00'));
{const e=(await db.query("select id,status from entries where note like 'Concert%'")).rows,p=e.find(x=>x.status==='pending').id,o=e.find(x=>x.status==='countered').id;ok('one open offer',e.filter(x=>x.status==='pending').length===1);
await no('own offer',U.b,`select negotiate_entry($1,gen_random_uuid(),5)`,[p]);await no('old offer',U.a,`select negotiate_entry($1,gen_random_uuid(),5)`,[o]);await no('accept old offer',U.a,`select respond_entry($1,true)`,[o]);await no('stranger offer',U.x,`select negotiate_entry($1,gen_random_uuid(),5)`,[p]);await no('anon offer',null,`select negotiate_entry($1,gen_random_uuid(),5)`,[p]);await no('bad picture',U.a,`select negotiate_entry($1,gen_random_uuid(),5,'x','data:text/html;base64,AAAA')`,[p]);await no('negative offer',U.a,`select negotiate_entry($1,gen_random_uuid(),-5)`,[p]);
ok('stranger sees no pictures',(await db.query('select 1 from entry_photos')).rows.length===1&&(await as(U.x,'select * from entry_photos')).length===0)}
await a.tap('[data-act=accept]');await a.waitForSelector('[data-act=accept]',{state:'detached'});await go(a,'receipts');await a.locator('.row').first().click();await a.waitForTimeout(500);ok('receipt shows the agreed amount and how',(await a.textContent('#sheet')).includes('+$40.00')&&(await a.textContent('#sheet')).includes('$45.00 asked')&&(await a.textContent('#sheet')).includes('$30.00 offered'));await a.screenshot({path:'shots/g4.png'});await a.tap('#sheet [data-shut]');await a.waitForTimeout(500);
await sub(a,'payment','40','Paid back the ticket');await a.waitForSelector('[data-act=cancel]');await poke(b);await go(b,'confirm');await b.tap('[data-act=accept]');await b.waitForTimeout(400);

await go(a,'home');await a.tap('#me');await a.waitForTimeout(500);await a.tap('#chpw');await a.fill('#newpw','longenough1');await a.fill('#newpw2','different');await a.tap('#pwsave');ok('password mismatch',(await a.textContent('#pwerr')).includes('match')&&!newPw);await a.screenshot({path:'shots/pw.png'});await a.fill('#newpw2','longenough1');await a.tap('#pwsave');await a.waitForTimeout(700);ok('password changed',newPw==='longenough1'&&!await a.evaluate(()=>sheet.open));
// cheating
const id='44444444-4444-4444-8444-444444444444';
await as(U.a,`select submit_entry($1,'payment',95321,'all')`,[id]);await as(U.a,`select submit_entry($1,'payment',95321,'all')`,[id]);
ok('retry recorded once',(await db.query(`select 1 from entries where id='${id}'`)).rows.length===1);
await no('self accept',U.a,`select respond_entry($1,true)`,[id]);await no('direct update',U.a,`update entries set status='confirmed'`);
await no('direct insert',U.a,`insert into entries(id,kind,amount_cents,note,created_by) values(gen_random_uuid(),'charge',1,'x','${U.b}')`);await no('direct delete',U.a,'delete from entries');
await no('member edit',U.a,`update members set role='creditor'`);await no('stranger submit',U.x,`select submit_entry(gen_random_uuid(),'charge',5,'x')`);await no('stranger accept',U.x,`select respond_entry($1,true)`,[id]);
await no('anon read',null,'select * from entries');await no('anon submit',null,`select submit_entry(gen_random_uuid(),'charge',5,'x')`);
// notifications
await no('stranger device',U.x,`select save_device('https://web.push.apple.com/x','k','a')`);await no('device elsewhere',U.a,`select save_device('https://evil.example/web.push.apple.com/','k','a')`);await no('device lookalike',U.a,`select save_device('https://evilpush.apple.com.example/x','k','a')`);
await no('read devices',U.a,'select * from push_devices');await no('read keys',U.a,'select * from push_keys');await no('read sent',U.a,'select * from push_sent');
{const n=(await db.query('select count(*)::int c from net.calls')).rows[0].c,p=(await db.query("select count(*)::int c from entries where note<>'Starting debt'")).rows[0].c;ok('one announcement for each request, none for the start',n===p&&n>3,n+' '+p)}
{const full=await chromium.launch({channel:'chromium'});  // the headless shell crashes on icon badges
const c=await full.newContext({viewport:{width:390,height:844},hasTouch:true});await c.grantPermissions(['notifications'],{origin:`http://localhost:${PORT}`});
await c.addInitScript(()=>{if(location.protocol==='about:')return;let perm=localStorage.getItem('perm')||'default',sub=null;Object.defineProperty(Notification,'permission',{get:()=>perm});Notification.requestPermission=async()=>{perm='granted';localStorage.setItem('perm',perm);return perm};
 PushManager.prototype.getSubscription=async()=>sub;PushManager.prototype.subscribe=async o=>{if(o.applicationServerKey.length!==65)throw Error('key');return sub={endpoint:'https://web.push.apple.com/PHONE',toJSON:()=>({endpoint:'https://web.push.apple.com/PHONE',keys:{p256dh:'k',auth:'a'}}),unsubscribe:async()=>{sub=null}}}});
const n=await c.newPage();n.on('pageerror',e=>errs.push(e.message));await n.goto(`http://localhost:${PORT}/`);const dev=async()=>(await db.query('select member from push_devices')).rows.map(r=>r.member).join();
await login(n,'person-two@example.com');await n.waitForSelector('#app:not([hidden])');await n.waitForTimeout(1200);ok('requests come before the offer',await n.isVisible('#notice')&&await n.isHidden('#ask'));
await as(U.b,`select respond_entry($1,false)`,[id]);await poke(n);await n.waitForSelector('#ask:not([hidden])');ok('nothing saved before asking',await dev()==='');await n.screenshot({path:'shots/n1.png'});
await n.tap('#ask');await n.waitForSelector('#ask',{state:'hidden'});await n.waitForTimeout(300);ok('turning on saves the phone',await dev()===U.b,await n.textContent('#toast'));
await n.tap('#me');await n.waitForTimeout(500);await n.screenshot({path:'shots/n2.png'});await n.tap('#bell');await n.waitForTimeout(700);ok('turning off removes it',await dev()==='');
await n.reload();await n.waitForSelector('#app:not([hidden])');await n.waitForTimeout(700);ok('off stays off',await dev()==='');
await n.tap('#me');await n.waitForTimeout(500);await n.tap('#bell');await n.waitForTimeout(700);ok('back on',await dev()===U.b);
const w=await c.newCDPSession(n);let reg='';w.on('ServiceWorker.workerRegistrationUpdated',e=>e.registrations.forEach(x=>reg=x.registrationId));await w.send('ServiceWorker.enable');await n.waitForTimeout(300);
await w.send('ServiceWorker.deliverPushMessage',{origin:`http://localhost:${PORT}`,registrationId:reg,data:JSON.stringify({title:'New debt request: +$45.00',body:'Alex: Concert ticket',tag:'t'})});await n.waitForTimeout(500);
const seen=await n.evaluate(async()=>(await(await navigator.serviceWorker.ready).getNotifications()).map(x=>x.title+' / '+x.body));ok('notification shown',seen.join()==='New debt request: +$45.00 / Alex: Concert ticket',seen.join());
await n.evaluate(()=>{navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:'confirm'}))});ok('tap lands on Confirm',await n.isVisible('#confirm'));
await n.goto('about:blank');await n.goto(`http://localhost:${PORT}/#confirm`);await n.waitForSelector('#confirm:not([hidden])');ok('cold start lands on Confirm',true);
await go(n,'home');await n.tap('#me');await n.waitForTimeout(500);await n.tap('#out');await n.waitForSelector('#gate:not([hidden])');ok('signing out stops notifications',await dev()==='');
await as(U.a,`select submit_entry($1,'payment',95321,'all')`,[id.replace(/4$/,'6')]);}
ok('stranger reads 0 rows',(await as(U.x,'select * from entries')).length===0);await no('cancel other\'s',U.b,`select cancel_entry($1)`,[id.replace(/4$/,'6')]);await no('negative',U.a,`select submit_entry(gen_random_uuid(),'charge',-5,'x')`);
const id2=id.replace(/4$/,'5');await as(U.a,`select submit_entry($1,'payment',5,'x')`,[id2]);await as(U.b,`select respond_entry($1,true)`,[id.replace(/4$/,'6')]);await no('double accept',U.b,`select respond_entry($1,true)`,[id.replace(/4$/,'6')]);await no('accept past zero',U.b,`select respond_entry($1,true)`,[id2]);
}else{
// demo look
const c=await br.newContext({viewport:{width:390,height:844}});const d=await c.newPage();d.on('pageerror',e=>errs.push(e.message));await d.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.TALLY_CONFIG={}'}));await d.goto(`http://localhost:${PORT}/`);await d.waitForTimeout(1500);
const wide=()=>d.evaluate(()=>[...document.querySelectorAll('.view:not([hidden])')].some(v=>v.scrollWidth>v.clientWidth));
await d.screenshot({path:'shots/1.png'});await go(d,'confirm');await d.fill('#amount','250.00');await d.waitForTimeout(500);await d.screenshot({path:'shots/2.png'});await d.mouse.click(200,75);await d.waitForTimeout(700);ok('tap outside closes pad',!await d.evaluate(()=>document.querySelector('.padded')));await d.setInputFiles('#photo','sample.png');await d.waitForSelector('#use',{timeout:30000});ok('demo reads a real picture on the device',(await d.textContent('#sum')).includes('$3.49'),await d.textContent('#scan'));await d.screenshot({path:'shots/scan.png'});await d.click('#back');await go(d,'receipts');await d.waitForTimeout(500);await d.screenshot({path:'shots/3.png'});await d.locator('.row').nth(1).click();await d.waitForTimeout(600);await d.screenshot({path:'shots/4.png'});
await d.click('[data-shut]');await d.waitForTimeout(500);await go(d,'home');await d.click('#me');await d.waitForTimeout(500);await d.click('#out');await d.waitForTimeout(700);ok('brother view',(await d.textContent('#who'))==='Viado Vagabundo Violator owes you');await d.screenshot({path:'shots/6.png'});await d.waitForTimeout(500);await d.setViewportSize({width:320,height:568});for(const t of['home','confirm','receipts']){await go(d,t);ok('no overflow 320 '+t,!await wide())}await go(d,'home');await d.waitForTimeout(400);await d.screenshot({path:'shots/5.png'});
const m=await br.newPage({viewport:{width:1990,height:850}});await m.setContent('<body style="margin:0;background:#444;display:flex;gap:8px;align-items:start">'+['gate',1,2,3,4].map(i=>`<img src="data:image/png;base64,${fs.readFileSync('shots/'+i+'.png','base64')}">`).join(''));await m.screenshot({path:'shots/names.png'});
}
ok('no script errors',!errs.length,errs.join());console.log(bad?'FAILED '+bad:'ALL PASS');process.exit()
