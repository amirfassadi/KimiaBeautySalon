const BASE_URL='https://kimia-beauty-salon.miranco-projects.chatgpt.site';
function publicBaseUrl(env,settings={}){const candidate=env.SELF_HOSTED?(env.SELF_HOSTED_BASE_URL||env.PUBLIC_BASE_URL):(settings.public_base_url||env.PUBLIC_BASE_URL);try{const url=new URL(candidate);if(url.protocol==='https:')return url.origin}catch{}return BASE_URL}
const DEFAULT_SETTINGS={name:'سالن زیبایی کیمیا',phone:'+989307897802',address:'تهران، صادقیه، خیابان پیامبر شرقی، خیابان شهاب، گلستان ۱۲، پلاک ۱۱، واحد ۱',hero_title:'زیبایی تو، امضای کیمیا',hero_description:'خدمات تخصصی زیبایی بانوان، همراه با آتلیه عکاسی در صادقیه تهران.',whatsapp_enabled:false};
function resolveSiteSettings(content){
 const settings={...DEFAULT_SETTINGS,...content};
 if(settings.phone==='+989307897825')settings.phone=DEFAULT_SETTINGS.phone;
 return settings;
}
const DEFAULT_CATALOG=[['makeup','میکاپ و گریم','میکاپ عروس و گریم تخصصی'],['hair','خدمات مو','کوتاهی، رنگ و خدمات زیبایی مو'],['nails','خدمات ناخن','کاشت و طراحی ناخن'],['eyes','ابرو و مژه','زیبایی و فرم‌دهی ابرو و مژه'],['skin','مراقبت پوست','خدمات مراقبت و زیبایی پوست'],['atelier','آتلیهٔ عکاسی','هماهنگی جلسه‌های عکاسی پرتره']].map(([slug,name_fa,description_fa])=>({slug,name_fa,description_fa,is_active:true}));
const escapeHtml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const slugValid=v=>typeof v==='string'&&/^[a-z0-9-]{2,80}$/.test(v);
class ApiError extends Error{constructor(status,message){super(message);this.status=status}}
async function db(env,path,{method='GET',body}={}){
 if(typeof env.DB_ADAPTER==='function')return env.DB_ADAPTER(path,{method,body});
 if(!configReady(env))throw new ApiError(503,'پایگاه داده هنوز متصل نشده است.');
 const headers={'apikey':env.SUPABASE_SECRET_KEY,'content-type':'application/json','prefer':'return=representation'};
 // Legacy JWT service_role keys require Authorization; modern sb_secret keys use apikey.
 if(!env.SUPABASE_SECRET_KEY.startsWith('sb_secret_'))headers.authorization='Bearer '+env.SUPABASE_SECRET_KEY;
 let res;try{res=await fetch(env.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000)})}catch{throw new ApiError(502,'ارتباط با پایگاه داده برقرار نشد.')}
 if(!res.ok){const t=await res.text();const known=['slot_conflict','outside_business_hours','invalid_transition','invalid_time','invalid_staff','request_not_found','invalid_preferred_time','idempotency_conflict','rate_limited','invalid_name','invalid_phone','invalid_service','invalid_note','consent_required','service_unavailable','invalid_auth_request','otp_expired','otp_locked','otp_invalid','invalid_profile','registration_expired','account_exists'];const code=known.find(x=>t.includes(x));throw new ApiError(code==='rate_limited'||code==='otp_locked'?429:['idempotency_conflict','slot_conflict','invalid_transition','account_exists'].includes(code)?409:code?400:502,code||'عملیات پایگاه داده انجام نشد.')}
 return res.status===204?null:res.json();
}
function adminIdentity(request,env){const id=request.headers.get('oai-authenticated-user-id'),email=request.headers.get('oai-authenticated-user-email');const ids=(env.ADMIN_USER_IDS||'').split(',').map(s=>s.trim()).filter(Boolean),emails=(env.ADMIN_EMAILS||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);return id&&(ids.includes(id)||email&&emails.includes(email.toLowerCase()))?id:null}
function requireAdmin(request,env){const id=adminIdentity(request,env);if(!id)throw new ApiError(403,'دسترسی مدیریت ندارید.');return id}
function mutationOrigin(request){if(request.headers.get('origin')!==new URL(request.url).origin||request.headers.get('sec-fetch-site')==='cross-site')throw new ApiError(403,'درخواست معتبر نیست.')}
async function boundedBody(request,max=12000){const length=Number(request.headers.get('content-length')||0);if(length>max)throw new ApiError(413,'فایل یا درخواست بیش از حد بزرگ است.');if(!request.body)return new Uint8Array();const reader=request.body.getReader(),chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw new ApiError(413,'فایل یا درخواست بیش از حد بزرگ است.')}chunks.push(value)}const out=new Uint8Array(size);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.length}return out}
async function readJson(request){if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw new ApiError(415,'نوع درخواست معتبر نیست.');try{const b=JSON.parse(new TextDecoder().decode(await boundedBody(request)));if(!b||Array.isArray(b)||typeof b!=='object')throw Error();return b}catch(e){if(e instanceof ApiError)throw e;throw new ApiError(400,'اطلاعات درخواست معتبر نیست.')}}
function htmlResponse(page,status=200,privatePage=false){return new Response(page,{status,headers:secureHeaders({'content-type':'text/html; charset=utf-8','cache-control':privatePage?'no-store':'public, max-age=60',...(privatePage?{'x-robots-tag':'noindex, nofollow'}:{})})})}
async function publicData(env){if(!configReady(env))return {settings:DEFAULT_SETTINGS,services:DEFAULT_CATALOG,searchServices:searchServiceCatalog(DEFAULT_CATALOG),gallery:[],hours:[],team:[]};const [settings,services,gallery,hours,team]=await Promise.all([db(env,'site_settings?select=content&limit=1'),db(env,'services?select=*&order=sort_order.asc'),db(env,'gallery_items?is_published=eq.true&consent_confirmed=eq.true&select=*&order=sort_order.asc&limit=100'),db(env,'business_hours?select=*&order=iso_weekday.asc'),db(env,'staff_members?is_active=eq.true&select=display_name,role_title,bio&order=sort_order.asc')]);return {settings:resolveSiteSettings(settings[0]?.content),services:services.filter(s=>s.is_active!==false),searchServices:searchServiceCatalog(services),gallery,hours,team}}
function simplePage(title,body,head=''){return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>${head}<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;1,500&display=swap" rel="stylesheet"><style>@font-face{font-family:'Estedad';src:url('/fonts/Estedad-wght.woff2') format('woff2-variations'),url('/fonts/Estedad-wght.woff2') format('woff2'),url('https://cdn.jsdelivr.net/gh/aminabedi68/Estedad@master/fonts/webfonts/Estedad%5Bwght%5D.woff2') format('woff2');font-weight:100 900;font-style:normal;font-display:swap}:root{--bg-dark:#070f0c;--bg-panel:#10271d;--gold:#d8b675;--gold-hover:#ecd7ac;--text-light:#f5f0e7;--text-muted:#c0b7a9;--border-gold:rgba(216,182,117,0.25);--serif:'Cormorant Garamond',Georgia,serif;--sans:'Estedad',Tahoma,sans-serif}*{box-sizing:border-box}body{margin:0;background:var(--bg-dark);color:var(--text-light);font:400 16px/2 var(--sans);text-rendering:optimizeLegibility}header{border-bottom:1px solid var(--border-gold);background:rgba(7,15,12,0.9);backdrop-filter:blur(12px);padding:18px 5vw}header .shell{max-width:920px;margin:auto;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px}main{max-width:920px;margin:auto;padding:50px 5vw 90px}a{color:var(--gold);text-decoration:none;transition:color .2s}a:hover{color:var(--gold-hover)}h1{font-size:clamp(30px,4.5vw,44px);font-weight:600;margin:16px 0 20px;letter-spacing:-0.02em;line-height:1.4}h2{color:var(--gold);font-size:22px;font-weight:600;margin:32px 0 12px}.panel{padding:32px;background:var(--bg-panel);border:1px solid var(--border-gold);margin:28px 0;border-radius:18px}button,input,select,textarea{font:inherit}input,select,textarea{display:block;width:100%;box-sizing:border-box;margin:8px 0 20px;padding:12px;background:#faf6f0;color:#201c16;border:1px solid #dcd1c2;border-radius:10px;outline:none;font-size:16px}input:focus,select:focus,textarea:focus{border-color:var(--gold)}button,.cta{background:var(--gold);color:#0f1d16;border:0;padding:12px 26px;cursor:pointer;display:inline-block;text-decoration:none;font-weight:600;font-size:14.5px;border-radius:10px;transition:all .2s;margin-inline-end:10px}button:hover,.cta:hover{background:var(--gold-hover);transform:translateY(-1px);color:#070f0c}label{display:block;font-size:13.5px;color:var(--text-muted);margin-bottom:4px}nav{display:flex;gap:22px;flex-wrap:wrap;font-size:14px}nav a{opacity:0.85;font-weight:500}nav a:hover{opacity:1;color:var(--gold)}img{max-width:100%;border-radius:14px}p{white-space:pre-line;color:#ded6c8;font-size:15.5px;line-height:2.1}.brand-tag{display:inline-flex;align-items:center;gap:10px;font:400 12px var(--serif);color:var(--gold);letter-spacing:0.18em;direction:ltr}</style></head><body><header><div class="shell"><div class="brand-tag"><span style="width:30px;height:30px;border:1px solid var(--gold);border-radius:50%;display:grid;place-items:center;font-style:italic">K</span> KIMIA BEAUTY & ATELIER</div><nav><a href="/">کیمیا · صفحهٔ اصلی</a><a href="/#contact">تماس برای هماهنگی</a><a href="/#contact">تماس و آدرس</a></nav></div></header><main>${body}</main></body></html>`}
async function renderHome(env){let data;try{data=await publicData(env)}catch{if(env.SELF_HOSTED)return new Response('سایت موقتاً در دسترس نیست.',{status:503,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}});data={settings:DEFAULT_SETTINGS,services:DEFAULT_CATALOG,gallery:[],hours:[],team:[]}}const {settings,services,gallery,hours,team}=data,base=publicBaseUrl(env,settings);let page=PAGE_HTML.replace(/<meta name="description"[^>]*>/,'');
 const title=settings.name+' | سالن زیبایی در صادقیه و غرب تهران';
 const searchServices=data.searchServices||searchServiceCatalog(services);
 const description=settings.name+'؛ خدمات زیبایی و آتلیهٔ عکاسی پرتره در صادقیه، غرب تهران. برای اطلاعات و هماهنگی مراجعه با سالن تماس بگیرید.';
 const schema={'@context':'https://schema.org','@graph':[businessSchema(settings,base,hours),{'@type':'WebSite','@id':base+'/#website',url:base+'/',name:settings.name,inLanguage:'fa-IR',publisher:{'@id':base+'/#salon'}}]};
 page=page.replace(/<title>[\s\S]*?<\/title>/,'<title>'+escapeHtml(title)+'</title>').replace('__SEO_HEAD__',seoHead('/',title,description,schema,base));
 if(settings.google_site_verification)page=page.replace('</head>','<meta name="google-site-verification" content="'+escapeHtml(settings.google_site_verification)+'"></head>');
 page=page.replace('__TEAM__',(team||[]).length?'<section class="section"><div class="shell"><h2 class="section-title">همراهان تو در کیمیا</h2><div class="journey">'+team.map(t=>'<article><h3>'+escapeHtml(t.display_name)+'</h3><p>'+escapeHtml(t.role_title)+'</p><p>'+escapeHtml(t.bio)+'</p></article>').join('')+'</div></div></section>':'');
 const dayNames={1:'دوشنبه',2:'سه‌شنبه',3:'چهارشنبه',4:'پنج‌شنبه',5:'جمعه',6:'شنبه',7:'یکشنبه'};
 if(hours?.length){
  const everyDay=Array.from({length:7},(_,i)=>hours.find(h=>h.iso_weekday===i+1)).every(h=>h&&!h.is_closed&&h.opens_at?.slice(0,5)==='10:00'&&h.closes_at?.slice(0,5)==='19:00');
  const label=everyDay?'همه‌روزه، از ساعت ۱۰ تا ۱۹':hours.map(h=>dayNames[h.iso_weekday]+': '+(h.is_closed?'تعطیل':h.opens_at.slice(0,5)+' تا '+h.closes_at.slice(0,5))).join(' · ');
  page=page.replace(/(<span data-business-hours>)[\s\S]*?(<\/span>)/g,(_,open,close)=>open+escapeHtml(label)+close);
 }
 page=page.replace('__REAL_GALLERY__',gallery.map(g=>`<figure><img src="${escapeHtml(g.image_url)}" alt="${escapeHtml(g.alt_text_fa)}" loading="lazy"><figcaption>${escapeHtml(g.caption_fa)}</figcaption></figure>`).join(''));
 page=page.replace(/<!-- SERVICES_START -->[\s\S]*?<!-- SERVICES_END -->/,'<!-- SERVICES_START -->'+services.map((s,i)=>`<article class="service"><div class="service-top">${String(i+1).padStart(2,'0')} / KIMIA</div><h3>${escapeHtml(s.name_fa)}</h3><p>${escapeHtml(serviceSearchContent(s,settings).summary)}</p>${serviceSearchLinks(s.slug,searchServices)}<div class="service-footer"><a class="service-detail-link" href="/services/${encodeURIComponent(s.slug)}">${escapeHtml(serviceSearchContent(s,settings).heading)}</a><a class="service-choice" href="tel:${escapeHtml(settings.phone)}">تماس برای هماهنگی ←</a></div></article>`).join('')+'<!-- SERVICES_END -->');
 page=page.replace(/(<select name="service" required>)[\s\S]*?<\/select>/,`$1<option value="">انتخاب کن</option>${services.map(s=>`<option value="${escapeHtml(s.slug)}">${escapeHtml(s.name_fa)}</option>`).join('')}</select>`);
 page=page.replace(/(<span class="brand-name">)[\s\S]*?(<\/span>)/,(_,open,close)=>open+escapeHtml(settings.name)+close).replace(/(<a class="brand"[^>]*aria-label=")[^"]+(")/,(_,open,close)=>open+escapeHtml(settings.name)+' | KIMIA BEAUTY &amp; ATELIER'+close).replace(/(<h1 data-dynamic="hero-title">)[\s\S]*?(<\/h1>)/,`$1${escapeHtml(settings.hero_title)}$2`).replace(/(<p data-dynamic="hero-description">)[\s\S]*?(<\/p>)/,`$1${escapeHtml(settings.hero_description)}$2`).replace(/(<span data-dynamic="short-address">)[\s\S]*?(<\/span>)/,`$1${escapeHtml(settings.address.split('،').slice(0,2).join('، '))}$2`);
 page=page.replaceAll('۰۹۳۰ ۷۸۹ ۷۸۰۲',escapeHtml(settings.phone));
 page=page.replaceAll('تهران، صادقیه، خیابان پیامبر شرقی، خیابان شهاب، گلستان ۱۲، پلاک ۱۱، واحد ۱',escapeHtml(settings.address)).replaceAll('tel:+989307897802','tel:'+escapeHtml(settings.phone));
 if(settings.instagram_beauty)page=page.replaceAll('https://instagram.com/kb.kimiabeauty',escapeHtml(settings.instagram_beauty));
 if(settings.instagram_studio)page=page.replaceAll('https://instagram.com/kb.kimia.studio',escapeHtml(settings.instagram_studio));
 page=page.replace(/https:\/\/www.google.com\/maps\/search\/\?api=1&amp;query=[^\"]+/g,'https://www.google.com/maps/search/?api=1&amp;query='+encodeURIComponent(settings.address)).replace(/تهران، صادقیه، خیابان پیامبر شرقی، خیابان شهاب، گلستان ۱۲، پلاک ۱۱<\/p>/g,escapeHtml(settings.address)+'</p>');
 page=page.replace('__SALON_DIRECTIONS__',salonDirections()).replace('__LOCAL_SEARCH__',localServiceDiscovery(searchServices));
 if(settings.hero_image_url&&settings.hero_image_published&&settings.hero_image_consent_confirmed)page=page.replace('<section class="hero">','<section class="hero" style="background-image:linear-gradient(90deg,rgba(7,15,12,.92),rgba(7,15,12,.45)),url(\''+escapeHtml(settings.hero_image_url)+'\')">');
 if(settings.logo_url)page=page.replace('<span class="brand-mark">K</span>',`<img src="${escapeHtml(settings.logo_url)}" alt="لوگوی کیمیا" width="44" height="44" style="object-fit:contain">`);
 return htmlResponse(page);
}
async function servicePage(slug,env) {
 const data=await publicData(env),s=data.searchServices.find(x=>x.slug===slug),base=publicBaseUrl(env,data.settings);
 if(!s)return htmlResponse(simplePage('صفحه پیدا نشد','<h1>این خدمت پیدا نشد</h1>'),404);
 const {settings}=data,services=data.searchServices,{title,description,heading,summary}=serviceSearchContent(s,settings),path='/services/'+s.slug;
 const parent=services.find(other=>other.slug===s.parent_slug);
 const parentName=parent?.name_fa?.trim()||(parent?serviceSearchContent(parent,settings).heading:'');
 const currentName=s.name_fa?.trim()||SERVICE_SEARCH_CONTENT[s.slug]?.name||heading;
 const crumbs=[{name:settings.name?.trim()||'سالن زیبایی کیمیا',path:'/'},...(parent?[{name:parentName,path:'/services/'+parent.slug}]:[]),{name:currentName,path}];
 const breadcrumbs='<nav aria-label="مسیر صفحه">'+crumbs.map((crumb,i)=>i===crumbs.length-1?`<span aria-current="page">${escapeHtml(crumb.name)}</span>`:`<a href="${escapeHtml(crumb.path)}">${escapeHtml(crumb.name)}</a><span aria-hidden="true"> / </span>`).join('')+'</nav>';
 const schema={'@context':'https://schema.org','@graph':[
  businessSchema(settings,base,data.hours),
  {'@type':'Service','@id':base+path+'#service',name:heading,serviceType:s.name_fa,description,provider:{'@id':base+'/#salon'},areaServed:['صادقیه','غرب تهران'],url:base+path},
  {'@type':'WebPage','@id':base+path+'#page',url:base+path,name:title,description,inLanguage:'fa-IR',mainEntity:{'@id':base+path+'#service'},breadcrumb:{'@id':base+path+'#breadcrumb'}},
  {'@type':'BreadcrumbList','@id':base+path+'#breadcrumb',name:'مسیر صفحه: '+heading,itemListElement:crumbs.map((crumb,i)=>({'@type':'ListItem',position:i+1,name:crumb.name,item:base+crumb.path}))},
 ]};
 const gallery=s.id?(data.gallery||[]).filter(g=>g.service_id===s.id):[];
 const galleryHtml=gallery.length?'<section><h2>نمونه‌کارهای مرتبط</h2><div>'+gallery.map(g=>`<figure><img src="${escapeHtml(g.image_url)}" alt="${escapeHtml(g.alt_text_fa)}" loading="lazy"><figcaption>${escapeHtml(g.caption_fa||'')}</figcaption></figure>`).join('')+'</div></section>':'';
 const related=services.filter(other=>other.slug!==slug);
 const relatedHtml=related.length?'<section><h2>دیگر خدمات سالن کیمیا</h2><ul>'+related.map(other=>`<li><a href="/services/${encodeURIComponent(other.slug)}">${escapeHtml(serviceSearchContent(other,settings).heading)}</a></li>`).join('')+'</ul></section>':'';
 return htmlResponse(simplePage(title,`${breadcrumbs}<h1>${escapeHtml(heading)}</h1><p>${escapeHtml(summary)}</p>${SERVICE_DECISION_GUIDES[slug]?`<p>${escapeHtml(SERVICE_DECISION_GUIDES[slug].intro)}</p>`:""}${serviceDecisionContents(slug)}${serviceSearchLinks(slug,services)}<div class="panel"><h2>برای هماهنگی این خدمت</h2><p>${escapeHtml(s.details_fa||'برای آشنایی با جزئیات این خدمت و بررسی سبک دلخواهتان، با سالن هماهنگ کنید. زمان و جزئیات پس از بررسی توسط مجموعه هماهنگ می‌شود.')}</p><a class="cta" href="tel:${escapeHtml(settings.phone)}">تماس برای هماهنگی</a><p>شماره تماس: <a href="tel:${escapeHtml(settings.phone)}" dir="ltr">${escapeHtml(settings.phone)}</a></p></div>${galleryHtml}${serviceSearchBody(slug,services,settings)}<section id="salon-address"><h2>نشانی سالن و مسیر مراجعه</h2><p>${escapeHtml(settings.address)}</p><p>برای مراجعه به ${escapeHtml(s.name_fa)} در صادقیه و غرب تهران، مسیر سالن در خیابان پیامبر شرقی و اشرفی اصفهانی را با یکی از مسیریاب‌ها باز کنید.</p>${salonDirections()}</section>${relatedHtml}`,seoHead(path,title,description,schema,base)+`<style>${SERVICE_GUIDE_CSS}</style>`));
}
function authConfigured(env){return env.AUTH_CUSTOMER_ENABLED==='true'&&configReady(env)&&typeof env.AUTH_SMS_URL==='string'&&env.AUTH_SMS_URL.length>0&&typeof env.AUTH_SMS_TOKEN==='string'&&env.AUTH_SMS_TOKEN.length>0}
function authResponse(data,status=200,cookie=null){const headers=secureHeaders({'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});if(cookie)headers['set-cookie']=cookie;return new Response(JSON.stringify(data),{status,headers})}
function authToken(){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
async function authHash(salt,value){const bytes=new TextEncoder().encode(salt+':'+value);const digest=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')}
function authErrorMessage(code){return {otp_expired:'کد تأیید منقضی یا نامعتبر است.',otp_invalid:'کد تأیید درست نیست.',otp_locked:'تعداد تلاش‌های کد تأیید بیش از حد مجاز است.',registration_expired:'فرصت تکمیل ثبت‌نام تمام شده است.',invalid_profile:'نام و نام خانوادگی را درست وارد کنید.',account_exists:'این شماره قبلاً ثبت شده است.'}[code]||'عملیات احراز هویت انجام نشد.'}
function authCookie(token){return `kimia_customer_session=${token}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax`}
async function sendCustomerOtp(env,phone,code){
 const response=await fetch(env.AUTH_SMS_URL,{method:'POST',headers:{authorization:'Bearer '+env.AUTH_SMS_TOKEN,'content-type':'application/json'},body:JSON.stringify({to:phone,message:`کد ورود کیمیا: ${code} (۵ دقیقه اعتبار دارد)`,from:env.AUTH_SMS_FROM||'Kimia'}),signal:AbortSignal.timeout(10000)}).catch(()=>null);
 if(!response||!response.ok)throw new ApiError(502,'ارسال کد تأیید انجام نشد.');
}
async function customerAuthApi(request,env,path){
 if(!['POST'].includes(request.method))throw new ApiError(405,'روش درخواست معتبر نیست.');
 const b=await readJson(request);const phone=normalizeIranianPhone(b.phone);if(!phone)throw new ApiError(400,'شمارهٔ موبایل معتبر وارد کنید.');
 if(!authConfigured(env))return authResponse({code:'auth_not_configured',message:'ورود آنلاین هنوز برای این سامانه فعال نشده است.'},503);
 const ipHash=await digestIp(request.headers.get('cf-connecting-ip'),env.RATE_LIMIT_SALT);
 if(path==='/api/auth/otp/send'){
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0');
  const challengeHash=await authHash(env.RATE_LIMIT_SALT,phone+':'+code);
  let challenge;
  try{challenge=await db(env,'rpc/create_customer_otp',{method:'POST',body:{p_phone_e164:phone,p_code_hash:challengeHash,p_ip_hash:ipHash}})}catch(e){if(e instanceof ApiError)throw e;throw new ApiError(502,'ارسال کد تأیید انجام نشد.')}
  try{await sendCustomerOtp(env,phone,code)}catch(e){if(challenge?.[0]?.challenge_id)await db(env,'rpc/revoke_customer_otp',{method:'POST',body:{p_challenge_id:challenge[0].challenge_id}});throw e}
  return authResponse({ok:true},202);
 }
 if(path==='/api/auth/otp/verify'){
  const code=String(b.code??'').replace(/[^0-9]/g,'');if(!/^[0-9]{6}$/.test(code))throw new ApiError(400,'کد تأیید را کامل وارد کنید.');
  const token=authToken(),codeHash=await authHash(env.RATE_LIMIT_SALT,phone+':'+code),tokenHash=await authHash(env.RATE_LIMIT_SALT,token);
  const result=await db(env,'rpc/verify_customer_otp',{method:'POST',body:{p_phone_e164:phone,p_code_hash:codeHash,p_session_hash:tokenHash}});
  const row=Array.isArray(result)?result[0]:result;
  if(!row)throw new ApiError(400,'otp_invalid');
  if(row?.is_new_user)return authResponse({is_new_user:true,temp_token:token},200);
  return authResponse({is_new_user:false,session_token:token},200,authCookie(token));
 }
 if(path==='/api/auth/register'){
  const temp=String(b.temp_token??'');if(!/^[A-Za-z0-9_-]{40,60}$/.test(temp))throw new ApiError(400,'شناسهٔ ثبت‌نام معتبر نیست.');
  const first=String(b.first_name??'').trim(),last=String(b.last_name??'').trim();if(first.length<2||first.length>80||last.length<2||last.length>100||typeof b.marketing!=='boolean')throw new ApiError(400,'اطلاعات ثبت‌نام معتبر نیست.');
  const token=authToken(),tempHash=await authHash(env.RATE_LIMIT_SALT,temp),sessionHash=await authHash(env.RATE_LIMIT_SALT,token);
  const result=await db(env,'rpc/register_customer',{method:'POST',body:{p_phone_e164:phone,p_temp_hash:tempHash,p_first_name:first,p_last_name:last,p_marketing:b.marketing,p_session_hash:sessionHash}});
  const row=Array.isArray(result)?result[0]:result;if(!row?.account_id)throw new ApiError(502,'ثبت مشخصات انجام نشد.');
  return authResponse({ok:true,session_token:token},201,authCookie(token));
 }
 throw new ApiError(404,'این مسیر پیدا نشد.');
}
function customerAuthStatus(env){return authResponse({enabled:authConfigured(env)})}
async function adminApi(request,env,path){const actor=requireAdmin(request,env),method=request.method;
 if(path==='/api/admin/session'&&method==='GET')return json({ok:true,database_ready:configReady(env),uploads_ready:!!env.BUCKET,auth_mode:env.SELF_HOSTED?'standalone':'sites'});
 if(method!=='GET')mutationOrigin(request);
 if(path==='/api/admin/data'&&method==='GET'){const tables=['site_settings','services','service_categories','staff_members','business_hours','gallery_items','booking_requests','appointments'];const rows=await Promise.all(tables.map(t=>db(env,t+'?select=*&limit=200'+(t==='booking_requests'?'&order=created_at.desc':''))));return json(Object.fromEntries(tables.map((t,i)=>[t,rows[i]])))}
 if(path==='/api/admin/booking'&&method==='POST'){const b=await readJson(request);if(!uuid(b.id)||!['confirm','contacted','decline','cancel'].includes(b.action))throw new ApiError(400,'عملیات معتبر نیست.');return json(await db(env,'rpc/manage_booking',{method:'POST',body:{p_request_id:b.id,p_action:b.action,p_actor_id:actor,p_staff_id:b.staff_id||null,p_starts_at:b.starts_at||null,p_ends_at:b.ends_at||null}}))}
 if(path==='/api/admin/upload'&&method==='POST'){
  if(!configReady(env)||!env.BUCKET)throw new ApiError(503,'دیتابیس یا فضای تصاویر متصل نشده است.');
  const type=request.headers.get('content-type')?.split(';')[0],ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[type];if(!ext)throw new ApiError(415,'فقط JPG، PNG و WebP مجاز است.');
  const bytes=await boundedBody(request,5*1024*1024);const valid=type==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:type==='image/png'?bytes.slice(0,8).join(',')==='137,80,78,71,13,10,26,10':new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP';if(!valid)throw new ApiError(400,'محتوای فایل با نوع تصویر مطابقت ندارد.');
  const key=crypto.randomUUID()+'.'+ext;await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:type}});return json({image_url:'/uploads/'+key},201);
 }
 if(path==='/api/admin/settings'&&method==='PUT'){const b=await readJson(request);const out={};for(const k of ['name','phone','address','hero_title','hero_description','logo_url','hero_image_url','public_base_url','google_site_verification','instagram_beauty','instagram_studio'])if(k in b){if(typeof b[k]!=='string'||b[k].length>1000)throw new ApiError(400,'اطلاعات معتبر نیست.');out[k]=b[k].trim()}for(const k of ['hero_image_published','hero_image_consent_confirmed'])if(k in b){if(typeof b[k]!=='boolean')throw new ApiError(400,'مقدار وضعیت معتبر نیست.');out[k]=b[k]}if(out.phone&&!/^\+989[0-9]{9}$/.test(out.phone))throw new ApiError(400,'شماره را به قالب +989… وارد کنید.');for(const k of ['logo_url','hero_image_url'])if(out[k]&&!/^\/uploads\/[0-9a-f-]+\.(jpg|png|webp)$/.test(out[k]))throw new ApiError(400,'تصویر را ابتدا بارگذاری کنید.');if(out.public_base_url&&!/^https:\/\//.test(out.public_base_url))throw new ApiError(400,'آدرس پایهٔ سایت معتبر نیست.');if(out.hero_image_published&&!out.hero_image_consent_confirmed)throw new ApiError(400,'مجوز انتشار تصویر اصلی را تأیید کنید.');return json(await db(env,'site_settings?id=eq.true',{method:'PATCH',body:{content:{...((await db(env,'site_settings?select=content&limit=1'))[0]?.content||{}),...out},updated_at:new Date().toISOString()}}))}
 const entity=path.match(/^\/api\/admin\/(services|staff_members|gallery_items|business_hours)$/)?.[1];if(entity&&['POST','PUT'].includes(method)){
  const b=await readJson(request);const fields={services:['category_id','slug','name_fa','description_fa','details_fa','duration_minutes','sort_order','is_active','seo_title','seo_description'],staff_members:['display_name','role_title','bio','is_active','sort_order'],gallery_items:['service_id','image_url','alt_text_fa','caption_fa','is_published','sort_order','consent_confirmed'],business_hours:['opens_at','closes_at','is_closed']};const out=Object.fromEntries(fields[entity].filter(k=>k in b).map(k=>[k,b[k]]));
  if(Object.values(out).some(v=>typeof v==='string'&&v.length>10000))throw new ApiError(400,'متن بیش از حد طولانی است.');
  for(const k of ['is_active','is_published','is_closed','consent_confirmed'])if(k in out&&typeof out[k]!=='boolean')throw new ApiError(400,'مقدار وضعیت معتبر نیست.');
  if(entity==='services'&&(method==='POST'&&!slugValid(out.slug)||out.slug&&!slugValid(out.slug)||out.category_id&&!uuid(out.category_id)))throw new ApiError(400,'شناسهٔ خدمت معتبر نیست.');
  if(entity==='gallery_items'){
   if(out.image_url&&!/^\/uploads\/[0-9a-f-]+\.(jpg|png|webp)$/.test(out.image_url))throw new ApiError(400,'تصویر را ابتدا بارگذاری کنید.');
   if(out.is_published&&!out.consent_confirmed)throw new ApiError(400,'مجوز انتشار تصویر را تأیید کنید.');if(out.service_id&&!uuid(out.service_id))throw new ApiError(400,'خدمت معتبر نیست.');
  }
  if(entity==='business_hours'){if(method!=='PUT'||!Number.isInteger(b.iso_weekday)||b.iso_weekday<1||b.iso_weekday>7)throw new ApiError(400,'روز هفته معتبر نیست.');return json(await db(env,entity+'?iso_weekday=eq.'+b.iso_weekday,{method:'PATCH',body:out}))}
  if(method==='PUT'&&!uuid(b.id))throw new ApiError(400,'شناسه معتبر نیست.');return json(await db(env,entity+(method==='PUT'?'?id=eq.'+b.id:''),{method:method==='PUT'?'PATCH':'POST',body:out}),method==='POST'?201:200);
 }
 throw new ApiError(404,'این مسیر پیدا نشد.');
}
async function platformRoute(request,env){const url=new URL(request.url),path=url.pathname;
 try{
 if(request.method==='GET'&&(path==='/index.html'||/^\/services\/[a-z0-9-]+\/$/.test(path)))return new Response(null,{status:308,headers:{location:(path==='/index.html'?'/':path.slice(0,-1))+url.search,'cache-control':'public, max-age=3600'}});
if(path==='/api/auth/status'&&request.method==='GET')return customerAuthStatus(env);
if(path==='/api/auth/otp/send'||path==='/api/auth/otp/verify'||path==='/api/auth/register'){if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)throw new ApiError(403,'درخواست معتبر نیست.');return await customerAuthApi(request,env,path)}
 if(path==='/api/bookings/lookup'&&request.method==='POST'){
  mutationOrigin(request);const b=await readJson(request),phone=normalizeIranianPhone(b.phone),code=String(b.reference_code||'').trim().toUpperCase();if(!phone||!/^[A-F0-9]{10}$/.test(code))throw new ApiError(400,'شماره و کد پیگیری را درست وارد کنید.');const hash=await digestIp(request.headers.get('cf-connecting-ip'),env.RATE_LIMIT_SALT);const rows=await db(env,'rpc/lookup_booking',{method:'POST',body:{p_reference_code:code,p_phone_e164:phone,p_ip_hash:hash}});if(!rows.length)throw new ApiError(404,'درخواستی با این شماره و کد پیدا نشد.');return json(rows[0]);
 }
 if(path.startsWith('/api/admin/'))return await adminApi(request,env,path);
 if(path==='/admin'&&request.method==='GET'){if(!request.headers.get('oai-authenticated-user-id'))return new Response(null,{status:302,headers:{location:'/signin-with-chatgpt?return_to=%2Fadmin','cache-control':'no-store','x-robots-tag':'noindex'}});if(!adminIdentity(request,env))return htmlResponse(simplePage('مدیریت کیمیا','<h1>دسترسی مدیریت ندارید</h1><p>با حساب مجاز مدیر وارد شوید.</p><a href="/signout-with-chatgpt?return_to=%2Fadmin" target="_top">خروج و تغییر حساب</a>'),403,true);return htmlResponse(ADMIN_HTML,200,true)}
 if(['GET','HEAD'].includes(request.method)&&(path==='/'||path==='/index.html'))return await renderHome(env);
 if(request.method==='GET'&&/^\/services\/[a-z0-9-]+$/.test(path))return await servicePage(path.split('/')[2],env);
 if(path==='/privacy'&&request.method==='GET'){
  const title='حریم خصوصی | کیمیا';
  const description='حریم خصوصی کیمیا دربارهٔ اطلاعات درخواست هماهنگی، دسترسی به داده‌ها و شناسهٔ هش‌شدهٔ IP؛ درخواست زمان به‌معنی نوبت قطعی نیست.';
  const settingsRows=configReady(env)?await db(env,'site_settings?select=content&limit=1'):[];
  const settings=resolveSiteSettings(settingsRows[0]?.content);
  const base=publicBaseUrl(env,settings);
  const schema={'@context':'https://schema.org','@type':'WebPage','@id':base+'/privacy#page',url:base+'/privacy',name:title,description,inLanguage:'fa-IR'};
  const body='<h1>اطلاعات شما و هماهنگی نوبت</h1><p>نام، شمارهٔ تماس، خدمت، زمان پیشنهادی و توضیحات را برای پاسخ‌گویی و هماهنگی درخواست دریافت می‌کنیم. دسترسی درخواست‌ها محدود به مدیریت مجاز مجموعه است. تا فعال‌شدن دیتابیس، فرم درخواست را ذخیره نمی‌کند.</p><p>برای جلوگیری از ارسال زیاد، شناسه‌ای از IP با مقدار محرمانه محاسبه می‌شود؛ IP خام در جدول درخواست‌ها ثبت نمی‌شود. برای پیگیری، اصلاح یا درخواست حذف اطلاعات با سالن تماس بگیرید. ارسال درخواست به معنی قطعی‌شدن نوبت نیست.</p><p>عکس مشتریان فقط پس از تأیید مجوز انتشار در گالری قرار می‌گیرد. مدت نگهداری اطلاعات و سیاست نهایی مجموعه پیش از استفادهٔ عمومی تکمیل خواهد شد.</p>';
  return htmlResponse(simplePage(title,body,seoHead('/privacy',title,description,schema,base)));
 }
 if(path==='/robots.txt'&&request.method==='GET'){const {settings}=await publicData(env),base=publicBaseUrl(env,settings);return new Response('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: '+base+'/sitemap.xml\n',{headers:{'content-type':'text/plain; charset=utf-8'}})}
 if(path==='/sitemap.xml'&&request.method==='GET'){const {searchServices,settings}=await publicData(env),base=publicBaseUrl(env,settings);return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+['/','/privacy',...searchServices.map(s=>'/services/'+s.slug)].map(p=>'<url><loc>'+base+escapeHtml(p)+'</loc></url>').join('')+'</urlset>',{headers:{'content-type':'application/xml; charset=utf-8'}})}
 if(/^\/uploads\/[0-9a-f-]+\.(jpg|png|webp)$/.test(path)&&request.method==='GET'){
  if(!env.BUCKET)return new Response('Not found',{status:404});let allowed=!!adminIdentity(request,env);if(!allowed&&configReady(env)){const gallery=await db(env,'gallery_items?is_published=eq.true&consent_confirmed=eq.true&image_url=eq.'+encodeURIComponent(path)+'&select=id&limit=1');const settings=await db(env,'site_settings?select=content&limit=1');const content=settings[0]?.content||{};allowed=gallery.length>0||(content.logo_url===path)||(content.hero_image_url===path&&content.hero_image_published===true&&content.hero_image_consent_confirmed===true)}if(!allowed)return new Response('Not found',{status:404});const obj=await env.BUCKET.get(path.slice(9));if(!obj)return new Response('Not found',{status:404});return new Response(obj.body,{headers:secureHeaders({'content-type':obj.httpMetadata?.contentType||'application/octet-stream','cache-control':'private, max-age=60',})});
 }
 return null;
 }catch(e){const message=e instanceof ApiError?(path.startsWith('/api/auth/')?authErrorMessage(e.message):e.message):'عملیات انجام نشد.';return json({message},e instanceof ApiError?e.status:500)}
}
