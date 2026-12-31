'use strict';
/* ============ Raporlar: Özet, Gelir/Gider raporları (pivot + boyutlar), takip sekmeleri ============ */
const NB = '(Belirtilmemiş)';
const nz = v => String(v ?? '').trim() || NB;
const uniq = (arr, cmp = trCmp) => [...new Set(arr)].sort(cmp);
function groupBy(rows, kf) { const m = new Map(); rows.forEach(r => { const k = kf(r); (m.get(k) || m.set(k, []).get(k)).push(r); }); return m; }

/** Onay kutulu liste (arama + tümünü seç). setItems() seçili öğeleri korur, yeni öğeler işaretli gelir. */
/* Telefon: filtre / ayar bloklarını katlanabilir yapar (masaüstünde görünmez, etkisizdir) */
function mToggle(label, target, { open = false } = {}) {
  const btn = h('button', { class: 'btn m-toggle', type: 'button' });
  const upd = () => { btn.textContent = (target.classList.contains('m-collapsed') ? '▸ ' : '▾ ') + label; };
  if (!open) target.classList.add('m-collapsed');
  btn.onclick = () => { target.classList.toggle('m-collapsed'); upd(); };
  upd(); return btn;
}
const isMob = () => document.body.classList.contains('mobile');

function checkList(title, onChange, { height = 180 } = {}) {
  let items = [], known = new Set(); const selected = new Set();
  const search = h('input', { type: 'search', placeholder: 'Ara...', style: { width: '100%', marginBottom: '4px' } });
  const list = h('div', { class: 'plist', style: { maxHeight: height + 'px', flex: 1 } });
  const all = h('input', { type: 'checkbox' });
  const cnt = h('span', { class: 'muted' });
  const render = () => {
    const q = fk(search.value.trim()), vis = items.filter(v => !q || fk(v).includes(q));
    list.replaceChildren(...vis.map(v => { const cb = h('input', { type: 'checkbox' }); cb.checked = selected.has(v); cb.onchange = () => { cb.checked ? selected.add(v) : selected.delete(v); sync(); onChange && onChange(); }; return h('label', {}, cb, v); }));
    sync();
  };
  const sync = () => { all.checked = items.length > 0 && items.every(v => selected.has(v)); cnt.textContent = `${items.filter(v => selected.has(v)).length}/${items.length}`; };
  all.onchange = () => { const q = fk(search.value.trim()); items.filter(v => !q || fk(v).includes(q)).forEach(v => all.checked ? selected.add(v) : selected.delete(v)); render(); onChange && onChange(); };
  search.oninput = render;
  const el = h('div', { class: 'fcol' }, h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, h('b', {}, title), h('span', { class: 'mid' }), cnt), search, h('label', { class: 'chk' }, all, '(Tümünü Seç)'), list);
  return { el, selected, get items() { return items; }, setItems(next) { items = next; [...selected].forEach(v => { if (!next.includes(v)) selected.delete(v); }); next.forEach(v => { if (!known.has(v)) selected.add(v); }); known = new Set([...known, ...next]); render(); }, render };
}
function multiPick(label, getOptions, selected, onChange) {
  const btn = h('button', { class: 'btn light', style: { minWidth: '130px', textAlign: 'left' } }, '');
  const upd = () => { btn.textContent = `${label}: ${selected.size === 0 ? 'Tümü' : selected.size === 1 ? [...selected][0] : selected.size + ' seçim'} ▾`; };
  btn.onclick = e => {
    const opts = getOptions(), box = h('div'), list = h('div', { class: 'plist' });
    const draw = () => list.replaceChildren(...opts.map(v => { const cb = h('input', { type: 'checkbox' }); cb.checked = selected.has(v); cb.onchange = () => { cb.checked ? selected.add(v) : selected.delete(v); upd(); onChange(); }; return h('label', {}, cb, v); }));
    draw(); box.append(h('h4', {}, label + ' (boş = tümü)'), list, h('div', { class: 'pact' }, h('button', { class: 'btn', onclick: () => { selected.clear(); upd(); onChange(); Popup.close(); } }, 'Tümü'), h('button', { class: 'btn primary', onclick: () => Popup.close() }, 'Kapat')));
    const r = btn.getBoundingClientRect(); Popup.show(box, r.left, r.bottom + 2);
  };
  upd(); btn.upd = upd; return btn;
}
function txDetailWindow(kind, title, rows) {
  const fields = kind === 'income' ? App.meta.income_fields : App.meta.expense_fields;
  const t = new DataTable({
    rows, rowId: r => r.id, numbering: true, columns: txColumns(fields), theme: kind === 'income' ? 'income' : 'exp', defaultSort: { key: 'date', dir: -1 },
    totalRow: v => ({ date: 'TOPLAM', amount_tl: fmt(sum(v, r => r.tl)), amount_usd: fmt(sum(v, r => r.usd)), amount_eur: fmt(sum(v, r => r.eur)) }), showTotal: () => true,
    onSelect: s => App.setSelection(selSummaryOf(s)), onDblClick: r => openTxDetail(kind, r, fields), onContext: (rows, e, r) => Edit.txMenu(kind, r),
  });
  const w = Win.open({ title, width: 1200, height: 660, body: t.host, foot: [h('button', { class: 'btn', onclick: () => t.exportExcel('detay.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print(title, '') }, 'PDF'), h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
}
async function openCariByName(name) {
  try {
    const p = await App.api('/api/parties/lookup?name=' + encodeURIComponent(name));
    if (!p || !p.id) throw new Error();
    openPartyMovements(p.id, p.name);
  } catch (e) { toast(`"${name}" adına ait bir cari kart bulunamadı.`); }
}


/* ---------------- Çek / Senet Takip (masaüstü v2026 portu, web salt-okunur) ---------------- */
const INST_WORD = {
  cek: /\bcek(?:ler|i|in|e)?\b/i, senet: /\bsenet(?:ler|i|in|e)?\b/i
};
const INST_BANKS = [
  ['ziraat katilim','Ziraat Katılım'],['ziraat','Ziraat Bankası'],['halkbank','Halkbank'],['halk bank','Halkbank'],
  ['vakif katilim','Vakıf Katılım'],['vakifbank','VakıfBank'],['vakif','VakıfBank'],['turkiye is','İş Bankası'],
  ['is bankasi','İş Bankası'],['isbank','İş Bankası'],['garanti','Garanti BBVA'],['yapi kredi','Yapı Kredi'],
  ['yapikredi','Yapı Kredi'],['akbank','Akbank'],['qnb','QNB'],['finansbank','QNB'],['denizbank','DenizBank'],
  ['teb','TEB'],['ing','ING'],['kuveyt turk','Kuveyt Türk'],['albaraka','Albaraka Türk'],['sekerbank','Şekerbank'],
  ['fibabanka','Fibabanka'],['odeabank','Odeabank'],['anadolubank','Anadolubank'],['turkiye finans','Türkiye Finans'],
  ['emlak katilim','Emlak Katılım'],['hsbc','HSBC'],['alternatif','Alternatif Bank'],['burgan','Burgan Bank'],
  ['icbc','ICBC Turkey'],['aktif bank','Aktif Bank'],['enpara','Enpara'],['papara','Papara']
];
const instFold = s => fk(String(s||'').replace(/İ/g,'i').replace(/I/g,'ı'));
function instDate(s) {
  const m = String(s||'').match(/(?:^|[^\d])(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?!\d)/);
  if (!m) return '';
  let y=+m[3]; if(y<100)y+=2000;
  const d=new Date(y,+m[2]-1,+m[1]);
  return d.getFullYear()===y&&d.getMonth()===+m[2]-1&&d.getDate()===+m[1] ? `${y}-${String(+m[2]).padStart(2,'0')}-${String(+m[1]).padStart(2,'0')}`:'';
}
function instFindNumber(desc, kind) {
  const f=instFold(desc), p=kind==='cek'?'cek':'senet';
  let m=f.match(new RegExp(p+'\\s*(?:no|nu|numara\\w*|num)\\s*[:.\\-#]?\\s*([a-z]{0,3}\\d{4,20})','i'));
  if(!m)m=f.match(/(?:no|nu|numara\w*)\s*[:.\-#]?\s*(\d{4,20})/i);
  if(!m)m=f.match(/#\s*(\d{4,20})/);
  if(m)return {number:m[1].toUpperCase(),confidence:'açık'};
  m=f.match(/(?<![\d.,/\-])(\d{6,20})(?![\d.,/\-])(?!\s*(?:tl|usd|eur|euro|lira|\$|€|₺))/i);
  return m?{number:m[1],confidence:'tahmini'}:{number:'',confidence:''};
}
function instBank(desc, person) {
  const texts=[desc,person];
  for(const text of texts){const f=instFold(text);for(const [k,v] of INST_BANKS)if(new RegExp('(?<![a-z])'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![a-z])').test(f))return v;
    const m=f.match(/([a-z0-9]+(?: [a-z0-9]+)?) bankasi/);if(m)return m[1].replace(/\b\w/g,c=>c.toUpperCase())+' Bankası';
  } return '';
}
function instDue(desc, entry) {
  const f=instFold(desc);
  for(const m of f.matchAll(/vade/g)){const d=instDate(f.slice(m.index+4,m.index+50));if(d)return {due:d,source:'açıklamadaki vade'};}
  const dates=[...f.matchAll(/(?<!\d)(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)/g)].map(m=>instDate(m[0])).filter(Boolean).filter(d=>d!==entry);
  const later=dates.filter(d=>!entry||d>=entry);return later.length?{due:later[0],source:'açıklamadaki tarih'}:{due:'',source:''};
}
function instStatus(raw,direction) {
  const s=instFold(raw);
  if(s.includes('karsiliksiz'))return 'Karşılıksız'; if(s.includes('protesto'))return 'Protestolu';
  if(s.includes('iptal')||s.includes('iade'))return 'İptal'; if(s.includes('ciro'))return 'Ciro edildi';
  if(s.includes('tahsil'))return 'Verildi'; if(s.includes('kasada'))return 'Bekliyor'; if(s.includes('odendi'))return 'Ödendi';
  if(s.includes('tahsilde')||s.includes('tahsile')||s.includes('bankada')||s.includes('bankaya'))return 'Bankada';
  return direction==='Verilen'?'Verildi':'Bekliyor';
}
function detectInstruments(rows, kind, table, todayIso) {
  const config=kind==='cek'?{word:INST_WORD.cek,dead:['İptal','Karşılıksız'],deadTitle:'İptal / Karşılıksız',extra:'Banka'}:{word:INST_WORD.senet,dead:['İptal','Protestolu'],deadTitle:'İptal / Protestolu',extra:'Kefil'};
  const now=todayIso||App.meta.today, found=[];
  rows.forEach(r=>{
    const type=String(r.type||''), statusRaw=String(r.collection_status||'');
    // "Nakit olarak tahsil edildi. Nakit Kasaya İşle." ile işlenen çek/senet: ilk evrak türü (cash_original_type) korunur.
    const cashColl=table==='income'&&Number(r.cash_collected||0)!==0&&!instFold(statusRaw).includes('kasada'), cashOrig=String(r.cash_original_type||'').trim();
    const instType=cashColl&&cashOrig?cashOrig:type;
    if(!config.word.test(instFold(instType))&&!config.word.test(instFold(statusRaw)))return;
    const direction=table==='income'?'Alınan':'Verilen', desc=String(r.description||''), entry=r.date_iso||'';
    const no=instFindNumber(desc,kind), extra=kind==='cek'?instBank(desc,r.person_name):(desc.match(/kefil\s*[:\-]?\s*([a-z][a-z ]{2,40})/i)||[])[1]||'';
    const due=instDue(desc,entry), days=due.due?Math.round((new Date(due.due+'T00:00:00')-new Date(now+'T00:00:00'))/86400000):null;
    const collected=table==='income'&&String(r.collection_date||'').trim()?(Edit.toIso(r.collection_date)||''):'';   // Tahsil Tarihi (durum Tahsil'e çevrildiği gün)
    const status=cashColl?'Tahsil edildi':instStatus(statusRaw,direction), timing=!due.due?'Vade yok':days<0?'Vadesi geçmiş':days<=7?'Yaklaşan':'Vadesi var';
    if(direction==='Alınan'&&!['Bekliyor','Bankada'].includes(status)){} 
    found.push({kind,table,id:r.id,direction,date_iso:entry,collected_iso:collected,cash_collected:cashColl,due_iso:due.due,days_left:days,timing,status,status_raw:statusRaw,type_raw:type,number:no.number,number_conf:no.confidence,extra,person:r.person_name||'',place:table==='income'?(r.district_person_task||''):(r.district_person||''),category:table==='income'?(r.infak_type||''):(r.expense_type1||''),source:r.source||'',budget_class:r.budget_class||'',tl:r.tl||0,usd:r.usd||0,eur:r.eur||0,description:desc});
  });
  return found.sort((a,b)=>(a.status==='Bekliyor'?0:1)-(b.status==='Bekliyor'?0:1)||(b.date_iso||'').localeCompare(a.date_iso||''));
}
function instrumentTracking(p, kind, incRows, expRows) {
  const isC=kind==='cek', name=isC?'Çek':'Senet', plural=isC?'Çekler':'Senetler', dead=isC?['İptal','Karşılıksız']:['İptal','Protestolu'];
  const all=[...detectInstruments(incRows,kind,'income'),...detectInstruments(expRows,kind,'expense')];
  const cardsSpec=[['open',`Portföydeki ${plural}`],['overdue','Vadesi Geçmiş'],['soon','7 Gün İçinde Vadesi Gelen'],['done','Tahsil / Tamamlanan'],['dead',isC?'İptal / Karşılıksız':'İptal / Protestolu'],['given',`Verilen ${plural}`]];
  const cardEls=[], cardFilter={value:''};
  // Kartların görünümü artık yalnızca dış CSS'e bağlı değil: eski/önbellekteki
  // stil dosyası kartları sıkıştırsa bile hedef tasarım inline temel stillerle korunur.
  const cardColors=['#4338ca','#be123c','#d97706','#15803d','#64748b','#0e7490'];
  const cardRow=h('div',{class:'cards instrument-summary-cards',style:{display:'grid',gridTemplateColumns:'repeat(6,minmax(0,1fr))',gap:'10px',width:'100%',margin:'0 0 6px',flex:'0 0 auto',alignItems:'stretch'}});
  cardsSpec.forEach(([k,label],i)=>{
    const c=h('button',{class:'card instrument-summary-card',onclick:()=>{cardFilter.value=k;draw();},style:{display:'flex',flexDirection:'column',alignItems:'flex-start',justifyContent:'flex-start',gap:'8px',boxSizing:'border-box',width:'100%',height:'106px',minWidth:0,padding:'12px 14px',border:'1px solid #dbe3ed',borderTop:`4px solid ${cardColors[i]}`,borderRadius:'0',background:'#fff',color:'#24364b',textAlign:'left',overflow:'hidden',cursor:'pointer'}},
      h('small',{style:{display:'block',fontSize:'12px',fontWeight:'700',lineHeight:'1.3',color:'#334e68',whiteSpace:'normal'}},label),
      h('b',{style:{display:'block',fontSize:'24px',fontWeight:'700',lineHeight:'1.15',color:cardColors[i]}},'0'),
      h('span',{style:{display:'block',fontSize:'12px',lineHeight:'1.35',color:'#334e68',whiteSpace:'normal'}},'0,00 TL'));
    cardEls.push({key:k,el:c,count:c.children[1],amount:c.children[2]});cardRow.append(c);
  });
  const direction=sel(['Tümü',`Alınan ${plural} (Gelir)`,`Verilen ${plural} (Gider)`],'Tümü');
  const status=sel(['Tümü','Bekliyor','Bankada','Verildi','Ödendi','Ciro edildi','İptal',isC?'Karşılıksız':'Protestolu','Vadesi geçmiş','Yaklaşan (7 gün)'],'Tümü');
  const extra=sel(['Tümü',...uniq(all.map(r=>r.extra).filter(Boolean))],'Tümü');
  const search=h('input',{type:'search',placeholder:'Ara: kişi, no, banka/kefil, açıklama…'});
  const clear=h('button',{class:'btn',onclick:()=>{direction.value='Tümü';status.value='Tümü';extra.value='Tümü';search.value='';cardFilter.value='';draw();}},'Temizle');
  const filters=h('div',{class:'titlebar'},h('label',{},'Yön ',direction),h('label',{},'Durum ',status),h('label',{},`${isC?'Banka':'Kefil'} `,extra),search,clear);
  const summary=h('div',{class:'summary',style:{textAlign:'left',flex:'0 0 auto',height:'auto',minHeight:0}});
  const tableHost=h('div',{class:'instrument-table-host',style:{flex:'1 1 auto',height:'auto',minHeight:0,maxHeight:'none',display:'flex',margin:0,padding:0}});
  let T=null,view=[];
  function matchesCard(r,k){if(k==='open')return r.direction==='Alınan'&&['Bekliyor','Bankada'].includes(r.status);if(k==='overdue')return r.direction==='Alınan'&&r.timing==='Vadesi geçmiş';if(k==='soon')return r.direction==='Alınan'&&r.timing==='Yaklaşan';if(k==='done')return r.direction==='Alınan'&&['Verildi','Ödendi','Tahsil edildi','Ciro edildi'].includes(r.status);if(k==='dead')return r.direction==='Alınan'&&dead.includes(r.status);if(k==='given')return r.direction==='Verilen';return true;}
  function draw(){
    view=all.filter(r=>{
      if(direction.value.startsWith('Alınan')&&r.direction!=='Alınan')return false;if(direction.value.startsWith('Verilen')&&r.direction!=='Verilen')return false;
      if(extra.value!=='Tümü'&&r.extra!==extra.value)return false;
      if(status.value==='Vadesi geçmiş'&&r.timing!=='Vadesi geçmiş')return false;if(status.value.startsWith('Yaklaşan')&&r.timing!=='Yaklaşan')return false;
      if(!['Tümü','Vadesi geçmiş'].includes(status.value)&&!status.value.startsWith('Yaklaşan')&&r.status!==status.value)return false;
      if(cardFilter.value&&!matchesCard(r,cardFilter.value))return false;
      const q=instFold(search.value);return !q||instFold([r.person,r.place,r.extra,r.number,r.description,r.category,r.status].join(' ')).includes(q);
    });
    const group={open:all.filter(r=>r.direction==='Alınan'&&['Bekliyor','Bankada'].includes(r.status)),overdue:all.filter(r=>r.direction==='Alınan'&&r.timing==='Vadesi geçmiş'),soon:all.filter(r=>r.direction==='Alınan'&&r.timing==='Yaklaşan'),done:all.filter(r=>r.direction==='Alınan'&&['Verildi','Ödendi','Tahsil edildi','Ciro edildi'].includes(r.status)),dead:all.filter(r=>r.direction==='Alınan'&&dead.includes(r.status)),given:all.filter(r=>r.direction==='Verilen')};
    cardEls.forEach(c=>{const rs=group[c.key];c.count.textContent=rs.length;c.amount.textContent=`TL ${fmt(sum(rs,r=>r.tl))}${sum(rs,r=>r.usd)?' · USD '+fmt(sum(rs,r=>r.usd)):''}${sum(rs,r=>r.eur)?' · EURO '+fmt(sum(rs,r=>r.eur)):''}`;c.el.classList.toggle('selected',cardFilter.value===c.key);});
    T=new DataTable({rows:view,rowId:r=>r.table+':'+r.id,defaultSort:{key:'date',dir:-1},columns:[
      {key:'status',label:'Durum',width:110},{key:'timing',label:'Vade Durumu',width:120},{key:'direction',label:'Yön',width:80},
      {key:'date',label:'İşlem Tarihi',type:'date',align:'c',width:100,get:r=>r.date_iso,fmt:r=>dd(r.date_iso)},
      {key:'collect_date',label:'Tahsil Tarihi',type:'date',align:'c',width:100,get:r=>r.collected_iso,fmt:r=>dd(r.collected_iso)},
      {key:'due',label:'Vade',type:'date',align:'c',width:100,get:r=>r.due_iso,fmt:r=>dd(r.due_iso)},
      {key:'days',label:'Kalan Gün',type:'num',align:'r',width:80,get:r=>r.days_left,fmt:r=>r.days_left==null?'':String(r.days_left)},
      {key:'no',label:name+' No',align:'c',width:120,get:r=>r.number+(r.number_conf==='tahmini'?' ?':'')},
      {key:'extra',label:isC?'Banka':'Kefil',width:140},{key:'person',label:'Kişi / Keşideci',width:170},
      {key:'place',label:'İlçe / Şahıs / Görev',width:160},{key:'category',label:'İnfak / Gider Tipi',width:140},
      {key:'tl',label:'TUTAR(TL)',type:'num',align:'r',width:115,fmt:r=>fmt(r.tl)},
      {key:'usd',label:'TUTAR(USD)',type:'num',align:'r',width:100,fmt:r=>r.usd?fmt(r.usd):''},
      {key:'eur',label:'TUTAR(EURO)',type:'num',align:'r',width:105,fmt:r=>r.eur?fmt(r.eur):''},
      {key:'description',label:'Açıklama',width:280}],
      onSelect:sel=>App.setSelection(selSummaryOf(sel)),onDblClick:detail,onContext:(rows,e,r)=>Edit.on()?[{label:'Ayrıntı (çift tık)',onClick:()=>detail(r)},'-',{label:'Durum Değiştir',onClick:Edit.guard(()=>Edit.instrumentStatus(r,name))},{label:'Hatırlatma Oluştur',onClick:Edit.guard(()=>Edit.instrumentReminder(r,name))},'-',...Edit.txMenu(r.table,r)]:roMenu(['Düzenle','Sil'])});
    tableHost.replaceChildren(T.host);
    summary.textContent=`Listelenen: ${view.length} ${name.toLowerCase()} · TL ${fmt(sum(view,r=>r.tl))}${sum(view,r=>r.usd)?' · USD '+fmt(sum(view,r=>r.usd)):''}${sum(view,r=>r.eur)?' · EURO '+fmt(sum(view,r=>r.eur)):''}  |  Satıra çift tıklayın: tespit ayrıntısı · “?” no tahmini`;
  }
  function detail(r){
    const body=h('div',{style:{lineHeight:1.7}},...[
      `${r.direction} ${name} · ${r.status}`,`${name} No: ${r.number||'—'}${r.number_conf==='tahmini'?' (tahmini)':''}`,`${isC?'Banka':'Kefil'}: ${r.extra||'—'}`,
      `İşlem tarihi: ${dd(r.date_iso)||'—'}`,`Tahsil tarihi: ${dd(r.collected_iso)||'—'}${r.cash_collected?" (nakit tahsil; Nakit Kasa'ya işlendi, evrak türü korunuyor)":''}`,`Vade: ${dd(r.due_iso)||'—'}`,`Kalan gün: ${r.days_left==null?'—':r.days_left+' ('+r.timing+')'}`,
      `Kişi / Keşideci: ${r.person||'—'}`,`İlçe / Şahıs / Görev: ${r.place||'—'}`,`Kayıt türü: ${r.table==='income'?'Gelir':'Gider'}`,
      `Bütçe kalem sınıfı: ${r.budget_class||'—'}`,`Kaynak: ${r.source||'—'}`,`Tutar: TL ${fmt(r.tl)}${r.usd?' · USD '+fmt(r.usd):''}${r.eur?' · EURO '+fmt(r.eur):''}`,
      `Kayıt no: ${r.id}`,`Açıklama: ${r.description||'—'}`].map(x=>h('div',{},x)));
    let dw;const foot=Edit.on()?[h('button',{class:'btn',onclick:()=>{dw.close();Edit.instrumentStatus(r,name);}},'Durum Değiştir'),h('button',{class:'btn',onclick:()=>{dw.close();Edit.instrumentReminder(r,name);}},'Hatırlatma Oluştur'),h('button',{class:'btn',onclick:()=>{dw.close();Edit.editTxById(r.table,r.id);}},'Düzenle'),h('span',{class:'mid'}),h('button',{class:'btn',onclick:()=>dw.close()},'Kapat')]:undefined;
    dw=Win.open({title:name+' Ayrıntısı',width:650,height:530,body,foot});
  }
  const chartBtn=h('button',{class:'btn donut',onclick:()=>{
    const source=(view.length?view:all).filter(r=>r.due_iso&&(r.direction==='Alınan'?['Bekliyor','Bankada'].includes(r.status):r.status==='Verildi'));
    if(!source.length){toast(`Vadesi belli, açık ${name.toLowerCase()} bulunmuyor.`);return;}
    const months=new Map();source.forEach(r=>{const k=r.due_iso.slice(0,7);const o=months.get(k)||months.set(k,{got:0,given:0}).get(k);o[r.direction==='Alınan'?'got':'given']+=r.tl;});
    const keys=[...months.keys()].sort(),labels=keys.map(k=>k.slice(5)+'.'+k.slice(0,4));
    openChartWindow(name+' Vade Takvimi (TL)',(w,hh)=>Ch.cols(labels,[{name:`Alınan ${name.toLowerCase()} (tahsil edilecek)`,color:'#15803d',values:keys.map(k=>months.get(k).got)},{name:`Verilen ${name.toLowerCase()} (ödenecek)`,color:'#800020',values:keys.map(k=>months.get(k).given)}],{w,h:hh,title:`Vade Aylarına Göre Açık ${plural} (TL)`}));
  }},'Vade Grafiği');
  const pdf=h('button',{class:'btn dark',onclick:()=>T&&T.print(name+' Takip',summary.textContent)},'PDF Yazdır');
  const csv=h('button',{class:'btn',onclick:()=>T&&T.exportExcel(name+'Takip.xlsx')},'Excel');
  const readNote=h('span',{class:'note'},'Web sürümü salt okunur: durum değiştirme ve hatırlatma oluşturma masaüstünde yapılır.');
  const one=()=>(T&&T.getSelected()[0])||null;
  const top=h('div',{class:'titlebar instrument-toolbar'},h('b',{},name+' Takip'),chartBtn,csv,pdf,
    ...(Edit.on()?[Edit.toolBtn('Durum Değiştir',r=>Edit.instrumentStatus(r,name),{cls:'save',needsSel:one}),Edit.toolBtn('Hatırlatma Oluştur',r=>Edit.instrumentReminder(r,name),{needsSel:one}),Edit.toolBtn('Düzenle',r=>Edit.editTxById(r.table,r.id),{needsSel:one}),Edit.toolBtn('Sil',r=>Edit.deleteTx(r.table,Edit.rawRow(r.table,r.id)),{cls:'danger',needsSel:one})]:[readNote]));
  trackingShell(p,[],h('div',{class:'instrument-content',style:{display:'flex',flexDirection:'column',flex:1,minHeight:0,gap:'4px'}},cardRow,filters,top,summary,tableHost));
  [direction,status,extra,search].forEach(x=>x.addEventListener('input',draw));[direction,status,extra].forEach(x=>x.addEventListener('change',draw));draw();
}
function chequeTracking(p,inc,exp){instrumentTracking(p,'cek',inc,exp);}
function senetTracking(p,inc,exp){instrumentTracking(p,'senet',inc,exp);}

/* Çek ve senet takiplerini ana menüden ayrı sayfa olarak da aç. */
Pages.cheques = async host => {
  const [inc, exp] = await Promise.all([App.data('income'), App.data('expense')]);
  chequeTracking(host, inc.rows, exp.rows);
};
Pages.notes = async host => {
  const [inc, exp] = await Promise.all([App.data('income'), App.data('expense')]);
  senetTracking(host, inc.rows, exp.rows);
};

Pages.reports = async host => {
  host.append(titlebar('Raporlar', 'Gelir/gider özeti, pivot tablolar ve takip raporları'));
  const [inc, exp] = await Promise.all([App.data('income'), App.data('expense')]);
  const box = h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } }); host.append(box);
  tabs(box, [
    { label: 'Gelir / Gider Özeti', build: p => financialTab(p, inc, exp) },
    { label: 'Gelir Raporları', build: p => dimTabs(p, 'income', inc) },
    { label: 'Gider Raporları', build: p => dimTabs(p, 'expense', exp) },
    { label: 'Destekçi Takip', build: p => categoryTracking(p, inc.rows) },
    { label: 'İlçe Takip', build: p => districtTracking(p, inc.rows) },
    { label: 'İl Y.K. Takip', build: p => ilykTracking(p, inc.rows) },
    { label: 'Resmi', build: p => resmiTracking(p, inc.rows) },
  ]);
};

/* ---------------- Gelir / Gider Özeti ---------------- */
function financialTab(p, inc, exp) {
  const showI = h('input', { type: 'checkbox', checked: true }), showE = h('input', { type: 'checkbox', checked: true });
  const infak = checkList('İnfak Türü', () => refresh(), { height: 120 }), t1 = checkList('Harcama Tipi 1', () => { syncT2(); refresh(); }, { height: 120 }), t2 = checkList('Harcama Tipi 2', () => refresh(), { height: 120 });
  const months = checkList('Ay', () => draw(), { height: 120 });
  infak.setItems(uniq(inc.rows.map(r => nz(r.infak_type)))); t1.setItems(uniq(exp.rows.map(r => nz(r.expense_type1))));
  function syncT2() { t2.setItems(uniq(exp.rows.filter(r => t1.selected.has(nz(r.expense_type1))).map(r => nz(r.expense_type2)))); }
  syncT2(); months.setItems(MONTHS.slice());
  const labels = ['Toplam Gelir', 'Toplam Gider', 'TL Net', 'USD Net', 'EURO Net'].map(() => h('span', { class: 'summary' }));
  let monthly = [], filtered = { i: [], e: [] };
  const t = new DataTable({
    rows: [], rowId: r => r.month, hideFoot: true, stripe: true,
    columns: [{ key: 'label', label: 'AY', width: 160, get: r => r.month }, { key: 'income', label: 'GELİR (TL)', hAlign: 'c', totalCls: 'tc-inc', type: 'num', align: 'r', width: 150, fmt: r => fmt(r.income) }, { key: 'expense', label: 'GİDER (TL)', hAlign: 'c', totalCls: 'tc-exp', type: 'num', align: 'r', width: 150, fmt: r => fmt(r.expense) }, { key: 'net', label: 'NET (TL)', hAlign: 'c', totalCls: 'tc-net', type: 'num', align: 'r', width: 150, get: r => r.income - r.expense, fmt: r => fmt(r.income - r.expense), cls: r => sgn(r.income - r.expense) }],
    fmtKey: 0, defaultSort: null,
    totalRow: v => ({ label: 'GENEL TOPLAM', income: fmt(sum(v, r => r.income)), expense: fmt(sum(v, r => r.expense)), net: fmt(sum(v, r => r.income - r.expense)) }), showTotal: () => true,
    onSelect: rows => App.setSelection(App.selText(rows.length, sum(rows, r => r.income - r.expense), sum(rows, r => r.iusd - r.eusd), sum(rows, r => r.ieur - r.eeur))),
    onDblClick: r => openMonthMovements(r), onContext: (rows, e, r) => [{ label: 'Ay hareketlerini göster (çift tık)', onClick: () => openMonthMovements(r) }],
  });
  t.cols[1 - 1 + (t.o.numbering ? 1 : 0)].fmt = r => { const [y, m] = r.month.split('-'); return `${y} - ${MONTHS[+m - 1] || ''}`; };
  function refresh() {
    const fi = showI.checked ? inc.rows.filter(r => infak.selected.has(nz(r.infak_type))) : [];
    const fe = showE.checked ? exp.rows.filter(r => t1.selected.has(nz(r.expense_type1)) && t2.selected.has(nz(r.expense_type2))) : [];
    filtered = { i: fi, e: fe };
    const m = new Map(); const ent = k => m.get(k) || m.set(k, { month: k, income: 0, expense: 0, iusd: 0, eusd: 0, ieur: 0, eeur: 0 }).get(k);
    fi.forEach(r => { if (!r.date_iso) return; const o = ent(r.date_iso.slice(0, 7)); o.income += r.rtl; o.iusd += r.rusd; o.ieur += r.reur; });
    fe.forEach(r => { if (!r.date_iso) return; const o = ent(r.date_iso.slice(0, 7)); o.expense += r.rtl; o.eusd += r.rusd; o.eeur += r.reur; });
    monthly = [...m.values()].sort((a, b) => a.month < b.month ? -1 : 1);
    const T = k => sum(monthly, r => r[k]);
    labels[0].textContent = `Toplam Gelir: ${fmt(T('income'))} TL`; labels[1].textContent = `Toplam Gider: ${fmt(T('expense'))} TL`;
    labels[2].textContent = `TL Net: ${fmt(T('income') - T('expense'))} TL`; labels[3].textContent = `USD Net: ${fmt(T('iusd') - T('eusd'))} USD`; labels[4].textContent = `EURO Net: ${fmt(T('ieur') - T('eeur'))} EURO`;
    labels[0].className = 'summary inc'; labels[1].className = 'summary exp';
    draw();
  }
  const visible = () => monthly.filter(r => months.selected.has(MONTHS[+r.month.slice(5, 7) - 1]));
  function draw() { t.setRows(visible()); cb.redraw && cb.redraw(); }
  const fn = (w, hh) => { const v = visible(); return Ch.cols(v.map(r => `${MON3[+r.month.slice(5, 7) - 1]} ${r.month.slice(2, 4)}`), [{ name: 'Gelir', color: Ch.INC, values: v.map(r => r.income) }, { name: 'Gider', color: Ch.EXP, values: v.map(r => r.expense) }], { w, h: hh, title: 'Aylık Gelir / Gider (TL)' }); };
  const cb = chartBox(fn, 'Aylık Gelir / Gider (TL)');
  function openMonthMovements(r) {
    const mk = (kind, rows) => rows.filter(x => (x.date_iso || '').slice(0, 7) === r.month).map(x => ({ ...x, kind: kind === 'income' ? 'Gelir' : 'Gider', __d: null }));
    const rows = [...mk('income', filtered.i), ...mk('expense', filtered.e)];
    const tb = new DataTable({
      rows, numbering: true, defaultSort: { key: 'date', dir: -1 }, rowClass: x => x.kind === 'Gelir' ? 'inc' : 'exp',
      columns: [{ key: 'date', label: 'TARİH', type: 'date', width: 96, get: x => x.date_iso, fmt: x => dd(x.date_iso) }, { key: 'kind', label: 'TÜR', width: 70 }, { key: 'source', label: 'KAYNAK', width: 110 }, { key: 'type', label: 'TİP', width: 90 }, { key: 'infak_type', label: 'İNFAK / GİDER TİPİ', width: 150, get: x => x.infak_type || x.expense_type1 || '' }, { key: 'person_name', label: 'KİŞİ', width: 150 }, { key: 'description', label: 'AÇIKLAMA', width: 260 },
        { key: 'tl', label: 'TL', type: 'num', align: 'r', width: 110, get: x => x.rtl, fmt: x => fmtOpt(x.rtl) }, { key: 'usd', label: 'USD', type: 'num', align: 'r', width: 95, get: x => x.rusd, fmt: x => fmtOpt(x.rusd) }, { key: 'eur', label: 'EURO', type: 'num', align: 'r', width: 95, get: x => x.reur, fmt: x => fmtOpt(x.reur) }],
      totalRow: v => ({ date: 'NET', tl: fmt(sum(v, x => x.kind === 'Gelir' ? x.rtl : -x.rtl)), usd: fmt(sum(v, x => x.kind === 'Gelir' ? x.rusd : -x.rusd)), eur: fmt(sum(v, x => x.kind === 'Gelir' ? x.reur : -x.reur)) }), showTotal: () => true,
      onDblClick: x => openTxDetail(x.kind === 'Gelir' ? 'income' : 'expense', x, x.kind === 'Gelir' ? App.meta.income_fields : App.meta.expense_fields), onContext: (rows, e, x) => Edit.txMenu(null, x),
    });
    const [y, mm] = r.month.split('-'); const w = Win.open({ title: `Ay Hareketleri - ${y} ${MONTHS[+mm - 1]}`, width: 1200, height: 640, body: tb.host, foot: [h('button', { class: 'btn', onclick: () => tb.exportExcel('ay_hareketleri.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => tb.print('Ay Hareketleri', `${y} ${MONTHS[+mm - 1]}`) }, 'PDF'), h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
  }
  const syncFilters = () => { infak.el.style.display = showI.checked ? '' : 'none'; t1.el.style.display = t2.el.style.display = showE.checked ? '' : 'none'; };
  showI.onchange = () => { syncFilters(); refresh(); }; showE.onchange = () => { syncFilters(); refresh(); };
  const fin = h('div', { class: 'filters' }, h('div', { class: 'fcol' }, h('label', { class: 'chk' }, showI, 'Gelir'), h('label', { class: 'chk' }, showE, 'Gider')), infak.el, t1.el, t2.el, months.el);
  p.append(h('div', { class: 'titlebar' }, ...labels, h('button', { class: 'btn dark', onclick: () => t.print('Gelir / Gider Özeti', labels.map(l => l.textContent).join(' | ')) }, 'PDF'), h('button', { class: 'btn', onclick: () => t.exportExcel('GelirGiderOzeti.xlsx') }, 'Excel')),
    mToggle('Filtreler (gelir / gider / tür / ay)', fin), fin,
    h('div', { class: 'split', style: { minHeight: '320px', marginTop: '8px' } }, h('div', { class: 'box' }, t.host), h('div', { class: 'box' }, cb)));
  syncFilters(); refresh();
}

/* ---------------- Gelir / Gider Raporları (pivot + boyutlar) ---------------- */
const DIMS = {
  income: [['GELDİĞİ KAYNAK', 'source'], ['TİP (banka, çek, senet, nakit)', 'type'], ['Çek-Senet Tahsil Durumu', 'collection_status'], ['İNFAK TÜRÜ', 'infak_type'], ['İLÇE / ŞAHIS / GÖREV', 'district_person_task'], ['Bütçe Kalem Sınıfı', 'budget_class'], ['AD, SOYAD', 'person_name']],
  expense: [['Harcamayı Yapan Birim', 'unit'], ['HARCAMA TİPİ 1', 'expense_type1'], ['HARCAMA TİPİ 2', 'expense_type2'], ['PLAKA', 'plate'], ['Çıktığı Kaynak', 'source'], ['TİP (banka, çek, senet, nakit)', 'type'], ['İlçe / Şahıs', 'district_person'], ['Bütçe Kalem Sınıfı', 'budget_class'], ['Harcamayı Yapan Kişi', 'person_name']],
};
function dimTabs(p, kind, data) {
  const isInc = kind === 'income', dims = DIMS[kind], theme = isInc ? 'income' : 'exp';
  const defs = [{ label: 'Pivot Tablo', noscroll: true, build: pp => pivotTab(pp, kind, data) }, ...dims.map(([label, key]) => ({ label: key === 'collection_status' ? label : label.charAt(0) + label.slice(1).toLocaleLowerCase('tr'), noscroll: true, build: pp => dimReport(pp, kind, data, label, key) }))];
  tabs(p, defs, { cls: isInc ? 'income' : 'expense' });
}
// "Dağılım" düğmesi: sekme alanı -> varsayılan alt kırılım alanı
const SUB_DIM = { expense: { unit: 'expense_type1', expense_type1: 'expense_type2', budget_class: 'expense_type1', person_name: 'expense_type1' }, income: { budget_class: 'infak_type' } };
// Simit için ilk 14 kalem + "Diğer"; ortadaki toplam tüm kalemleri kapsar.
const unspecified = v => /belirtilmemi/i.test(v);
// Telefon: tam genişlikte simit + altında tek liste (ad, tutar, yüzde).
function donutMobile(list, title) {
  const tot = sum(list, i => i.value), center = `${fmt(tot)} TL`;
  if (!tot) return Ch.empty(320, 240);
  const shown = list.length > 15 ? [...list.slice(0, 14), { label: 'Diğer', value: sum(list.slice(14), i => i.value) }] : list;
  const pct = v => (v / tot * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  return `<div class="mdonut"><b>${esc(title)}</b>${Ch.pie(shown, { w: 340, h: 340, center, bare: true })}` +
    shown.map((it, i) => `<div class="mrow"><i style="background:${it.color || Ch.pal[i % Ch.pal.length]}"></i><span>${esc(it.label)}</span><em>${fmt(it.value)} TL<small>%${pct(it.value)}</small></em></div>`).join('') + '</div>';
}
function donutSvg(items, w, hh, title) {
  const list = items.filter(i => i.value > 0).sort((a, b) => b.value - a.value), rest = list.slice(15);
  if (isMob()) return donutMobile(list, title);
  const shown = rest.length ? [...list.slice(0, 14), { label: 'Diğer', value: sum(list.slice(14), i => i.value) }] : list;
  return Ch.pie(shown, { w, h: hh, title, values: true, boldValues: false, center: `${fmt(sum(list, i => i.value))} TL` });
}
function openBreakdown(kind, label, key, selected) {
  if (!selected.length) return toast('Önce tablodan bir satır seçin.');
  const rows = selected.flatMap(r => r.rows), dims = DIMS[kind].filter(d => d[1] !== key);
  const name = selected.length === 1 ? selected[0].cat : `${selected.length} satır`;
  let child = SUB_DIM[kind][key];
  const cb = chartBox((w, hh) => donutSvg([...groupBy(rows, r => nz(r[child])).entries()].filter(([k]) => !(['unit', 'expense_type1'].includes(key) && ['plate', 'district_person'].includes(child) && unspecified(k))).map(([k, x]) => ({ label: k, value: sum(x, r => r.rtl) })), w, hh, `${name} — ${dims.find(d => d[1] === child)[0]}`), `${label} Dağılımı`);
  const pick = sel(dims.map(([l, k]) => [k, l]), child, v => { child = v; cb.redraw(); });
  Win.open({ title: `Dağılım — ${label}: ${name}`, width: 900, height: 600,
    body: h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '6px' } }, h('label', {}, 'Alt kırılım: ', pick), h('div', { style: { flex: 1, minHeight: '320px', display: 'flex', flexDirection: 'column' } }, cb)) });
}
function dimReport(p, kind, data, label, key) {
  const exclUnspec = ['plate', 'district_person_task'].includes(key) && kind === 'expense' || key === 'collection_status';
  const groups = [...groupBy(data.rows, r => nz(r[key])).entries()].map(([k, rows]) => ({ cat: k, n: rows.length, tl: sum(rows, r => r.rtl), usd: sum(rows, r => r.rusd), eur: sum(rows, r => r.reur), rows }))
    .filter(g => !(unspecified(g.cat) && (kind === 'expense' ? ['plate', 'district_person'].includes(key) : key === 'collection_status')));
  const t = new DataTable({
    rows: groups, rowId: r => r.cat, numbering: true, theme: kind === 'income' ? 'income' : 'exp', defaultSort: { key: 'tl', dir: -1 },
    columns: [{ key: 'cat', label, width: 240 }, { key: 'n', label: 'İŞLEM ADEDİ', type: 'num', align: 'r', width: 110 }, { key: 'tl', label: 'TL', type: 'num', align: 'r', width: 140, fmt: r => fmt(r.tl) }, { key: 'usd', label: 'USD', type: 'num', align: 'r', width: 120, fmt: r => fmt(r.usd) }, { key: 'eur', label: 'EURO', type: 'num', align: 'r', width: 120, fmt: r => fmt(r.eur) }],
    totalRow: v => ({ cat: 'GENEL TOPLAM', n: sum(v, r => r.n), tl: fmt(sum(v, r => r.tl)), usd: fmt(sum(v, r => r.usd)), eur: fmt(sum(v, r => r.eur)) }), showTotal: () => true,
    onSelect: rows => App.setSelection(selSummaryOf(rows)),
    onDblClick: r => txDetailWindow(kind, `${label}: ${r.cat}`, r.rows),
    onContext: (rows, e, r) => [{ label: 'Kayıtları göster (çift tık)', onClick: () => txDetailWindow(kind, `${label}: ${r.cat}`, r.rows) }],
  });
  const fn = (w, hh) => {
    const src = (t.getSelected().length ? t.getSelected() : t.getView()).filter(r => !(exclUnspec && fk(r.cat).startsWith('belirtilmemi')) && r.tl > 0).sort((a, b) => b.tl - a.tl).slice(0, 20);
    if (isMob()) return donutSvg((t.getSelected().length ? t.getSelected() : t.getView()).filter(r => !(exclUnspec && fk(r.cat).startsWith('belirtilmemi'))).map(r => ({ label: r.cat, value: r.tl })), w, hh, `${label} - TL`);
    // Bilgisayar: üstte çubuk grafik, altında tam genişlikte büyük simit.
    const barHeight = Math.max(170, Math.min(src.length * 32 + 50, 640));
    return `<div class="dstack">${Ch.barH(src.map(r => ({ label: r.cat, value: r.tl })), { w, h: barHeight, title: `${label} - TL`, color: isIncome() ? Ch.INC : Ch.EXP })}${donutSvg((t.getSelected().length ? t.getSelected() : t.getView()).filter(r => !(exclUnspec && fk(r.cat).startsWith('belirtilmemi'))).map(r => ({ label: r.cat, value: r.tl })), w, Math.max(460, hh - barHeight), 'Dağılım')}</div>`;
  };
  const isIncome = () => kind === 'income';
  const cb = chartBox(fn, `${label} Raporu`); t.o.onSelect = rows => { App.setSelection(selSummaryOf(rows)); cb.redraw && cb.redraw(); };
  // Sütun filtresi uygulandığında / temizlendiğinde grafik anında yeni görünümle yeniden çizilir.
  t.o.onView = () => { cb.redraw && cb.redraw(); };
  p.append(h('div', { class: 'titlebar' }, h('button', { class: 'btn', onclick: () => t.exportExcel(`${label}.xlsx`) }, 'Excel'), SUB_DIM[kind][key] ? h('button', { class: 'btn primary', onclick: () => openBreakdown(kind, label, key, t.getSelected()) }, 'Dağılım') : null, h('button', { class: 'btn dark', onclick: () => t.print(`${isIncome() ? 'Gelir' : 'Gider'} Raporu - ${label}`, '') }, 'PDF'), h('span', { class: 'muted' }, 'Satıra çift tıklayınca kayıtlar açılır; grafiğe çift tıklayınca büyür.')),
    h('div', { class: 'split', style: { marginTop: 0 } }, h('div', { class: 'box' }, t.host), h('div', { class: 'box' }, cb)));
}
function pivotTab(p, kind, data) {
  const dims = DIMS[kind], names = dims.map(d => d[0]), keyOf = n => dims.find(d => d[0] === n)[1], isInc = kind === 'income';
  const rowSel = sel(names, names[0], () => { colField = names.find(n => keyOf(n) !== keyOf(rowSel.value)); rowPick.clear(); altPick.clear(); colFieldSel.value = colField; colPickUpdate(); refresh(); });
  let colField = names[1]; const colFieldSel = sel(names, colField, v => { colField = v; altPick.clear(); colPickUpdate(); refresh(); });
  const rowPick = new Set(), altPick = new Set(); let valSel, query = '', lastHeat = null;
  const val = sel(['TUTAR(TL)', 'TUTAR(USD)', 'TUTAR(EURO)', 'İŞLEM ADEDİ'], 'TUTAR(TL)', () => refresh());
  const rowKeys = () => uniq(data.rows.map(r => nz(r[keyOf(rowSel.value)])));
  const colKeys = () => uniq(data.rows.filter(r => !rowPick.size || rowPick.has(nz(r[keyOf(rowSel.value)]))).map(r => nz(r[keyOf(colFieldSel.value)])));
  const rp = multiPick('Sütunlar', rowKeys, rowPick, () => { altPick.clear(); altBtn.upd(); refresh(); });
  const altBtn = multiPick('Alt Kırılım', colKeys, altPick, () => refresh());
  const colPickUpdate = () => { rp.upd(); altBtn.upd(); };
  const note = h('div', { class: 'muted', style: { margin: '4px 0' } });
  const holder = h('div', { style: { flex: 1, minHeight: 0, display: 'flex' } }); let tbl = null;
  const search = searchBox(v => { query = v; refresh(); }, "Pivot'ta ara...");
  function refresh() {
    const rk = keyOf(rowSel.value), ck = keyOf(colFieldSel.value);
    if (rk === ck) { note.textContent = 'Satır ve sütun alanları farklı olmalıdır.'; return; }
    const choice = val.value, amt = { 'TUTAR(TL)': 'rtl', 'TUTAR(USD)': 'rusd', 'TUTAR(EURO)': 'reur' }[choice];
    let rows = data.rows.filter(r => (!rowPick.size || rowPick.has(nz(r[rk]))) && (!altPick.size || altPick.has(nz(r[ck]))));
    if (query) rows = rows.filter(r => fk(nz(r[rk])).includes(query) || fk(nz(r[ck])).includes(query));
    if (!rows.length) { note.textContent = 'Seçilen filtre veya arama ifadesiyle eşleşen satır veya sütun bulunamadı.'; holder.replaceChildren(); return; }
    const cell = r => amt ? r[amt] : 1;
    let cols = uniq(rows.map(r => nz(r[ck])));
    let other = false;
    if (cols.length > 18) { const tot = {}; rows.forEach(r => { const k = nz(r[ck]); tot[k] = (tot[k] || 0) + cell(r); }); const keep = new Set(Object.entries(tot).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 17).map(x => x[0])); cols = [...keep].sort(trCmp).concat('Diğer kalemler'); rows = rows.map(r => keep.has(nz(r[ck])) ? r : { ...r, [ck]: 'Diğer kalemler', __orig: r }); other = true; }
    const mat = new Map(); rows.forEach(r => { const a = nz(r[rk]), b = nz(r[ck]), k = a + '\u0000' + b; mat.set(k, (mat.get(k) || 0) + cell(r)); });
    const rkeys = uniq(rows.map(r => nz(r[rk])));
    const f = v => choice === 'İŞLEM ADEDİ' ? String(Math.round(v)) : fmt(v);
    const prow = rkeys.map(a => { const o = { rkey: a, total: 0 }; cols.forEach((c, i) => { const v = mat.get(a + '\u0000' + c) || 0; o['c' + i] = v; o.total += v; }); return o; });
    const tot = { rkey: 'GENEL TOPLAM', total: 0, __total: true }; cols.forEach((c, i) => { tot['c' + i] = sum(prow, r => r['c' + i]); }); tot.total = sum(prow, r => r.total);
    const T = new DataTable({
      rows: [...prow, tot], wide: true, rowId: r => r.rkey, numbering: true, theme: isInc ? 'income' : 'exp', rowClass: r => r.__total ? 'pivot-total' : '',
      columns: [{ key: 'rkey', label: rowSel.value, width: isMob() ? 130 : 220 }, ...cols.map((c, i) => ({ key: 'c' + i, label: ck === 'date' ? dd(c) : c, type: 'num', align: 'r', width: 130, fmt: r => f(r['c' + i]) })), { key: 'total', label: `TOPLAM (${choice})`, type: 'num', align: 'r', width: 160, fmt: r => f(r.total), cls: () => 'strong' }],
      onSelect: s => { const d = s.filter(r => !r.__total); App.setSelection(App.selText(d.length, choice === 'TUTAR(TL)' ? sum(d, r => r.total) : 0, choice === 'TUTAR(USD)' ? sum(d, r => r.total) : 0, choice === 'TUTAR(EURO)' ? sum(d, r => r.total) : 0)); },
      onDblClick: r => { if (r.__total) return; const recs = data.rows.filter(x => nz(x[rk]) === r.rkey && (!altPick.size || altPick.has(nz(x[ck])))); txDetailWindow(kind, `Pivot Detay - ${rowSel.value}: ${r.rkey}`, recs); },
      onContext: (rows, e, r) => [{ label: 'Kayıtları göster (çift tık)', onClick: () => !r.__total && txDetailWindow(kind, `Pivot Detay - ${r.rkey}`, data.rows.filter(x => nz(x[rk]) === r.rkey)) }],
    });
    T.o.sortFixTotal = true; tbl = T; holder.replaceChildren(T.host);
    lastHeat = { rows: rkeys, cols: cols.map(c => ck === 'date' ? dd(c) : c), values: prow.map(r => cols.map((c, i) => r['c' + i])), count: choice === 'İŞLEM ADEDİ', choice, rowName: rowSel.value, colName: colFieldSel.value };
    note.textContent = `Satırlar: ${rowSel.value} | Sütun alanı: ${colFieldSel.value} | Sütunlar filtresi: ${rowPick.size ? [...rowPick].join(', ') : 'Tümü'} | Alt Kırılım: ${altPick.size ? [...altPick].join(', ') : 'Tümü'} | ${rkeys.length} satır | Değer: ${choice}. Genel toplamlar dahil.${other ? ' Çok fazla sütun olduğundan ilk 17 kalem ve Diğer kalemler gösteriliyor.' : ''}`;
  }
  const donut = () => {
    if (!tbl) return; const rows = tbl.getView().filter(r => !r.__total); if (!rows.length) return toast('Simit grafik için satır yok.');
    let items; const dc = tbl.cols.filter(c => /^c\d+$/.test(c.key));
    if (rows.length === 1 && dc.length > 1) items = dc.map(c => ({ label: c.label, value: rows[0][c.key] })); else items = rows.map(r => ({ label: r.rkey, value: r.total }));
    items = items.filter(i => i.value > 0);
    if (!items.length) return toast('Pozitif tutar bulunamadı.');
    const isCnt = val.value === 'İŞLEM ADEDİ', unit = { 'TUTAR(TL)': 'TL', 'TUTAR(USD)': 'USD', 'TUTAR(EURO)': 'EURO' }[val.value] || 'adet';
    openChartWindow(`Pivot Simit Grafik - ${isInc ? 'Gelir' : 'Gider'}`, (w, hh) => Ch.pie(items, { w, h: hh, title: `Pivot - ${val.value}`, center: isCnt ? String(Math.round(sum(items, i => i.value))) : fmt(sum(items, i => i.value)), values: true, unit, plain: isCnt }));
  };
  const heat = () => {
    if (!lastHeat) return toast('Isı haritası için veri yok.');
    const H0 = lastHeat, base = isInc ? [22, 163, 74] : [220, 38, 38];
    const info = h('div', { class: 'muted', style: { margin: '4px 0' } }, 'Bir hücreye tıklayın.');
    const byRow = h('input', { type: 'checkbox' });
    const host = h('div', { style: { flex: 1, minHeight: 0, overflow: 'auto' } });
    const f = v => H0.count ? String(Math.round(v)) : fmt(v);
    const vals = H0.values.slice(0, 400);
    function draw() {
      const gmax = Math.max(0, ...vals.flat().map(Math.abs));
      const tb = h('table', { style: { borderCollapse: 'collapse', fontSize: '12px' } });
      tb.append(h('tr', {}, h('th', { title: H0.rowName + ' \\ ' + H0.colName, style: { padding: '4px 8px', position: 'sticky', top: 0, left: 0, background: 'var(--bg,#fff)', textAlign: 'left', maxWidth: '130px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', zIndex: 2 } }, H0.rowName), ...H0.cols.map(c => h('th', { style: { padding: '4px 8px', position: 'sticky', top: 0, background: 'var(--bg,#fff)', whiteSpace: 'nowrap' } }, c))));
      vals.forEach((row, ri) => {
        const mx = byRow.checked ? Math.max(0, ...row.map(Math.abs)) : gmax;
        tb.append(h('tr', {}, h('th', { style: { padding: '4px 8px', textAlign: 'left', position: 'sticky', left: 0, background: 'var(--bg,#fff)', whiteSpace: 'nowrap' } }, H0.rows[ri]), ...row.map((v, ci) => {
          const t = mx > 0 ? Math.min(1, Math.abs(v) / mx) : 0, col = base.map(b => Math.round(255 - t * (255 - b)));
          return h('td', { style: { padding: '4px 8px', textAlign: 'right', background: `rgb(${col.join(',')})`, color: t > 0.6 ? '#fff' : '#111', cursor: 'pointer', border: '1px solid rgba(0,0,0,.08)', whiteSpace: 'nowrap' }, onclick: () => { info.textContent = `${H0.rows[ri]} × ${H0.cols[ci]} = ${f(v)}`; } }, v ? f(v) : '');
        })));
      });
      host.replaceChildren(tb);
    }
    byRow.onchange = draw; draw();
    const w = Win.open({ title: `Isı Haritası - ${isInc ? 'Gelir' : 'Gider'} (${H0.choice})`, width: 1100, height: 640, body: h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } }, h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, byRow, 'Satır bazında renklendir'), info, host, H0.values.length > 400 ? h('div', { class: 'muted' }, 'İlk 400 satır gösteriliyor.') : ''), foot: [h('span', { class: 'mid' }), h('button', { class: 'btn', onclick: () => w.close() }, 'Kapat')] });
  };
  const clear = () => { rowPick.clear(); altPick.clear(); search.value = ''; query = ''; val.value = 'TUTAR(TL)'; colPickUpdate(); refresh(); };
  const ctrl = h('div', { class: 'rp-ctrl' }, field('Satırlar', rowSel), field('Sütun alanı', colFieldSel), rp, altBtn, field('Değer', val), search);
  p.append(h('div', { class: 'titlebar' }, mToggle('Ayarlar (satır / sütun / değer)', ctrl), ctrl, h('button', { class: 'btn donut', onclick: donut }, 'Simit Grafik'), h('button', { class: 'btn', onclick: heat }, 'Isı Haritası'), h('button', { class: 'btn ghost', onclick: clear }, 'Filtreleri Temizle'), h('button', { class: 'btn dark', onclick: () => tbl && tbl.print(`${isInc ? 'Gelir' : 'Gider'} Pivot`, note.textContent) }, 'PDF Rapor'), h('button', { class: 'btn', onclick: () => tbl && tbl.exportExcel('Pivot.xlsx') }, 'Excel')), note, holder);
  colField = names.find(n => keyOf(n) !== keyOf(rowSel.value)); colFieldSel.value = colField; refresh();
}

/* ---------------- Takip sekmeleri ortak çerçevesi ---------------- */
function trackingShell(p, lists, content) {
  const fl = h('div', { class: 'filters' }, ...lists.map(l => l.el));
  p.append(h('div', { class: 'tracking' }, ...(lists.length ? [mToggle('Filtreler', fl)] : []), fl, h('div', { class: 'results' }, content)));
}
const incomeTxCols = () => txColumns(App.meta.income_fields);

/* Destekçi Takip: kategori → kişi → infak türü, gelir kayıtları */
function categoryTracking(p, rows) {
  const cat = checkList('Destekçi / Kategori', () => { syncP(); }, { height: 130 }), per = checkList('AD, SOYAD', () => { syncI(); }, { height: 130 }), inf = checkList('İnfak Türü', () => draw(), { height: 130 });
  cat.setItems(uniq(rows.map(r => String(r.district_person_task || '').trim()).filter(Boolean)));
  const t = new DataTable({
    rows: [], rowId: r => r.id, numbering: true, theme: 'income', columns: incomeTxCols(), defaultSort: { key: 'date', dir: -1 },
    totalRow: v => ({ date: 'GENEL TOPLAM', amount_tl: fmt(sum(v, r => r.tl)), amount_usd: fmt(sum(v, r => r.usd)), amount_eur: fmt(sum(v, r => r.eur)) }), showTotal: () => true,
    onSelect: s => { App.setSelection(selSummaryOf(s)); }, onDblClick: r => openTxDetail('income', r, App.meta.income_fields), onContext: (rows, e, r) => Edit.txMenu('income', r),
  });
  const info = h('div', { class: 'summary', style: { textAlign: 'left', color: '#16803c' } });
  const inCat = () => rows.filter(r => cat.selected.has(String(r.district_person_task || '').trim()));
  function syncP() { per.setItems(uniq(inCat().map(r => String(r.person_name || '').trim()).filter(Boolean))); syncI(); }
  function syncI() { inf.setItems(uniq(inCat().filter(r => per.selected.has(String(r.person_name || '').trim())).map(r => String(r.infak_type || '').trim()).filter(Boolean))); draw(); }
  function draw() {
    const v = inCat().filter(r => per.selected.has(String(r.person_name || '').trim()) && inf.selected.has(String(r.infak_type || '').trim()));
    t.setRows(v); info.textContent = `Seçilen: ${[...cat.selected].slice(0, 4).join(', ')}${cat.selected.size > 4 ? ' ...' : ''}  |  ${v.length} kayıt`;
  }
  const donut = () => {
    // Grafik, tablodaki geçici satır seçimine değil; kategori, kişi ve infak filtrelerine dayanır.
    const selectedCategories = cat.items.filter(v => cat.selected.has(v));
    const selectedPeople = per.items.filter(v => per.selected.has(v));
    const selectedInfaks = inf.items.filter(v => inf.selected.has(v));
    if (!selectedCategories.length) return toast('Grafik için en az bir destekçi / kategori seçin.');
    if (!selectedPeople.length) return toast('Grafik için en az bir destekçi seçin.');
    if (!selectedInfaks.length) return toast('Grafik için en az bir infak türü seçin.');

    const selectedRows = rows.filter(r =>
      selectedCategories.includes(String(r.district_person_task || '').trim()) &&
      selectedPeople.includes(String(r.person_name || '').trim()) &&
      selectedInfaks.includes(String(r.infak_type || '').trim())
    );
    if (!selectedRows.length) return toast('Seçilen destekçi ve infak türleri için grafik verisi bulunamadı.');

    const personTotals = selectedPeople.map(name => ({
      label: name,
      value: sum(selectedRows.filter(r => String(r.person_name || '').trim() === name), r => r.tl)
    })).filter(x => x.value > 0);
    const infakTotals = selectedInfaks.map(name => ({
      label: name,
      value: sum(selectedRows.filter(r => String(r.infak_type || '').trim() === name), r => r.tl)
    })).filter(x => x.value > 0);
    if (!personTotals.length || !infakTotals.length) return toast('Seçilen filtreler için pozitif TL tutarlı grafik verisi bulunamadı.');

    // Tek destekçi seçiliyken aynı grafik penceresinden o kişinin infak türü dağılımına geçilebilir.
    const singlePerson = selectedPeople.length === 1;
    let chartMode = 'people', chartWin = null;
    const baseTitle = 'Destekçi Dağılımı (TL)';
    const switchButton = singlePerson ? h('button', {
      class: 'btn',
      onclick: () => {
        chartMode = chartMode === 'people' ? 'infak' : 'people';
        switchButton.textContent = chartMode === 'people' ? 'Dağılım' : 'Destekçi';
        if (chartWin) {
          chartWin.setTitle(chartMode === 'infak' ? `${selectedPeople[0]} - İnfak Türü Dağılımı (TL)` : baseTitle);
          chartWin.redrawChart && chartWin.redrawChart();
        }
      }
    }, 'Dağılım') : null;

    const chart = (w, hh) => {
      if (chartMode === 'infak') {
        return Ch.pie(infakTotals, {
          w, h: hh, values: true,
          title: `${selectedPeople[0]} - İnfak Türü Dağılımı (TL)`,
          center: fmt(sum(infakTotals, x => x.value))
        });
      }
      return Ch.pie(personTotals, {
        w, h: hh, values: true,
        title: baseTitle,
        center: fmt(sum(personTotals, x => x.value))
      });
    };
    chartWin = openChartWindow(baseTitle, chart, switchButton);
  };
  trackingShell(p, [cat, per, inf], h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '6px' } }, h('div', { class: 'titlebar' }, h('b', {}, 'Seçilen Destekçilere Ait Gelir Kayıtları'), info, h('button', { class: 'btn donut', onclick: donut }, 'Simit Grafik'), h('button', { class: 'btn', onclick: () => t.exportExcel('DestekciTakip.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => t.print('Destekçi Takip', info.textContent) }, 'PDF')), t.host));
  syncP();
}

/* İlçe Takip: ilçe × infak türü (TL) */
function districtTracking(p, rows) {
  const recs = rows.filter(r => fk(String(r.district_person_task || '').trim()) === fk('İlçe'));
  const dist = checkList('İlçe', () => syncI(), { height: 150 }), inf = checkList('İnfak Türü', () => draw(), { height: 150 });
  dist.setItems(uniq(recs.map(r => String(r.person_name || '').trim()).filter(Boolean)));
  const holder = h('div', { style: { flex: 1, minHeight: 0, display: 'flex' } }); let T = null;
  const info = h('div', { class: 'summary', style: { textAlign: 'left', color: '#16803c' } });
  function syncI() { inf.setItems(uniq(recs.filter(r => dist.selected.has(String(r.person_name || '').trim())).map(r => String(r.infak_type || '').trim()).filter(Boolean))); draw(); }
  function draw() {
    const infs = inf.items.filter(i => inf.selected.has(i)), by = new Map();
    recs.forEach(r => { const d = String(r.person_name || '').trim(), i = String(r.infak_type || '').trim(); if (!dist.selected.has(d) || !inf.selected.has(i)) return; const o = by.get(d) || by.set(d, { name: d, tl: 0, v: {} }).get(d); o.v[i] = (o.v[i] || 0) + r.tl; o.tl += r.tl; });
    const data = [...by.values()].sort((a, b) => trCmp(a.name, b.name)); const tot = { name: 'GENEL TOPLAM', tl: sum(data, r => r.tl), v: {}, __total: true }; infs.forEach(i => { tot.v[i] = sum(data, r => r.v[i] || 0); });
    T = new DataTable({
      rows: [...data, tot], wide: true, rowId: r => r.name, numbering: true, rowClass: r => r.__total ? 'pivot-total' : '', defaultSort: null,
      columns: [{ key: 'name', label: 'İlçe', width: 170 }, ...infs.map((i, k) => ({ key: 'i' + k, label: i, type: 'num', align: 'r', width: Math.max(110, Math.min(220, i.length * 9)), get: r => r.v[i] || 0, fmt: r => fmt(r.v[i] || 0) })), { key: 'tl', label: 'Toplam (TL)', type: 'num', align: 'r', width: 130, fmt: r => fmt(r.tl), cls: () => 'strong' }],
      onSelect: s => { const d = s.filter(r => !r.__total); App.setSelection(App.selText(d.length, sum(d, r => r.tl), 0, 0)); },
      onDblClick: r => !r.__total && openCariByName(r.name), onContext: (rows, e, r) => [{ label: 'Cari hareketlerini göster (çift tık)', onClick: () => !r.__total && openCariByName(r.name) }],
    });
    holder.replaceChildren(T.host); info.textContent = `Seçilen İlçeler: ${[...dist.selected].slice(0, 4).join(', ')}${dist.selected.size > 4 ? ` + ${dist.selected.size - 4} ilçe daha` : ''}`;
  }
  const donut = () => {
    const districts = [...dist.selected];
    const infaks = inf.items.filter(i => inf.selected.has(i));
    if (!districts.length) return toast('Grafik için en az bir ilçe seçin.');
    if (!infaks.length) return toast('Grafik için en az bir infak türü seçin.');

    // Grafikler tablo satır seçimine değil, iki filtre listesindeki gerçek seçime dayanır.
    const selectedRows = recs.filter(r =>
      districts.includes(String(r.person_name || '').trim()) &&
      infaks.includes(String(r.infak_type || '').trim())
    );
    const districtTotals = districts.map(name => ({
      label: name,
      value: sum(selectedRows.filter(r => String(r.person_name || '').trim() === name), r => r.tl)
    })).filter(x => x.value > 0);
    const infakTotals = infaks.map(name => ({
      label: name,
      value: sum(selectedRows.filter(r => String(r.infak_type || '').trim() === name), r => r.tl)
    })).filter(x => x.value > 0);
    if (!selectedRows.length || (!districtTotals.length && !infakTotals.length)) return toast('Seçilen ilçe ve infak türleri için grafik verisi bulunamadı.');

    const singleDistrict = districts.length === 1;
    let chartMode = 'district', chartWin = null;
    const switchButton = singleDistrict ? h('button', {
      class: 'btn',
      onclick: () => {
        chartMode = chartMode === 'district' ? 'infak' : 'district';
        switchButton.textContent = chartMode === 'district' ? 'Dağılım' : 'İlçe';
        if (chartWin) {
          chartWin.setTitle(chartMode === 'infak' ? `${districts[0]} - İnfak Türü Dağılımı (TL)` : `${districts[0]} - İlçe Dağılımı (TL)`);
          chartWin.redrawChart && chartWin.redrawChart();
        }
      }
    }, 'Dağılım') : null;

    const chart = (w, hh) => {
      if (chartMode === 'infak') {
        const total = sum(infakTotals, x => x.value);
        return Ch.pie(infakTotals, {
          w, h: hh, values: true,
          title: `${districts[0]} - İnfak Türü Dağılımı (TL)`,
          center: fmt(total)
        });
      }
      return Ch.pie(districtTotals, {
        w, h: hh, values: true,
        title: 'İlçe Dağılımı (TL)',
        center: fmt(sum(districtTotals, x => x.value))
      });
    };
    chartWin = openChartWindow(singleDistrict ? `${districts[0]} - İlçe Dağılımı (TL)` : 'İlçe Dağılımı (TL)', chart, switchButton);
  };
  trackingShell(p, [dist, inf], h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '6px' } }, h('div', { class: 'titlebar' }, h('b', {}, 'İlçe / İnfak Türü Dağılımı (TL)'), info, h('button', { class: 'btn donut', onclick: donut }, 'Dağılım Grafiği'), h('button', { class: 'btn', onclick: () => T && T.exportExcel('IlceTakip.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => T && T.print('İlçe Takip', info.textContent) }, 'PDF')), holder));
  syncI();
}

/* İl Y.K. Takip: kişi × infak türü; opsiyonel taahhüt modları */
function ilykTracking(p, rows) {
  const recs = rows.filter(r => ['il yk', 'il yk icra'].includes(fk(String(r.district_person_task || '').trim())));
  const roles = checkList('Görev', () => syncP(), { height: 90 }), per = checkList('AD, SOYAD', () => syncI(), { height: 150 }), inf = checkList('İnfak Türü', () => draw(), { height: 150 });
  roles.setItems(uniq(recs.map(r => String(r.district_person_task || '').trim())));
  let mode = 'none', parties = null, query = '';
  const holder = h('div', { style: { flex: 1, minHeight: 0, display: 'flex' } }); let T = null;
  const radios = [['none', 'Taahhüt yok'], ['aidat', 'Aidat Taahhüdü'], ['genel', 'Genel Taahhüt']].map(([v, l]) => { const r = h('input', { type: 'radio', name: 'ilyk-mode' + Math.random() }); r.checked = v === 'none'; r.onchange = async () => { mode = v; if (v !== 'none' && !parties) parties = (await App.api('/api/parties')).rows; draw(); }; return h('label', { class: 'chk' }, r, l); });
  radios.forEach((l, i) => { l.firstChild.name = 'ilyk-mode-grp'; });
  const inRole = () => recs.filter(r => roles.selected.has(String(r.district_person_task || '').trim()));
  function syncP() { per.setItems(uniq(inRole().map(r => String(r.person_name || '').trim()).filter(Boolean))); syncI(); }
  function syncI() { inf.setItems(uniq(inRole().filter(r => per.selected.has(String(r.person_name || '').trim())).map(r => nz(r.infak_type)))); draw(); }
  function draw() {
    const infs = inf.items.filter(i => inf.selected.has(i)), by = new Map();
    inRole().forEach(r => { const n = String(r.person_name || '').trim(); if (!per.selected.has(n) || !inf.selected.has(nz(r.infak_type)) || (query && !fk(n).includes(query))) return; const o = by.get(n) || by.set(n, { name: n, v: {}, tl: 0 }).get(n); o.v[nz(r.infak_type)] = (o.v[nz(r.infak_type)] || 0) + r.tl; o.tl += r.tl; });
    const data = [...by.values()].sort((a, b) => trCmp(a.name, b.name));
    if (mode !== 'none') data.forEach(o => { const pr = (parties || []).find(x => fk(x.name) === fk(o.name)); o.pledge = num(pr ? (mode === 'aidat' ? pr.aidat : pr.taahhut) : 0); o.remaining = o.pledge - o.tl; });
    const tot = { name: 'GENEL TOPLAM', v: {}, tl: sum(data, r => r.tl), pledge: sum(data, r => r.pledge || 0), remaining: sum(data, r => r.remaining || 0), __total: true }; infs.forEach(i => { tot.v[i] = sum(data, r => r.v[i] || 0); });
    const pc = mode !== 'none' ? [{ key: 'pledge', label: mode === 'aidat' ? 'Aidat Taahhüdü' : 'Genel Taahhüt', type: 'num', align: 'r', width: 140, fmt: r => fmt(r.pledge) }, { key: 'tl', label: 'Gerçekleşen', type: 'num', align: 'r', width: 130, fmt: r => fmt(r.tl) }, { key: 'remaining', label: 'Kalan', type: 'num', align: 'r', width: 130, fmt: r => fmt(r.remaining), cls: r => sgn(-r.remaining) }] : [];
    T = new DataTable({
      rows: [...data, tot], wide: true, rowId: r => r.name, numbering: true, rowClass: r => r.__total ? 'pivot-total' : '',
      columns: [{ key: 'name', label: 'AD,SOYAD', width: 200 }, ...pc, ...infs.map((i, k) => ({ key: 'i' + k, label: i, type: 'num', align: 'r', width: Math.max(130, Math.min(220, i.length * 9 + 40)), get: r => r.v[i] || 0, fmt: r => fmt(r.v[i] || 0) })), ...(mode === 'none' ? [{ key: 'tl', label: 'GENEL TOPLAM', type: 'num', align: 'r', width: 150, fmt: r => fmt(r.tl), cls: () => 'strong' }] : [])],
      onSelect: s => { const d = s.filter(r => !r.__total); App.setSelection(App.selText(d.length, sum(d, r => r.tl), 0, 0)); },
      onDblClick: r => !r.__total && openCariByName(r.name), onContext: (rows, e, r) => [{ label: 'Cari hareketlerini göster (çift tık)', onClick: () => !r.__total && openCariByName(r.name) }],
    });
    holder.replaceChildren(T.host);
  }
  const donut = () => {
    // Grafik, tablodaki geçici satır seçimine değil; görev, kişi ve infak filtrelerine dayanır.
    const selectedRoles = roles.items.filter(v => roles.selected.has(v));
    const selectedPeople = per.items.filter(v => per.selected.has(v));
    const selectedInfaks = inf.items.filter(v => inf.selected.has(v));
    if (!selectedRoles.length) return toast('Grafik için en az bir görev seçin.');
    if (!selectedPeople.length) return toast('Grafik için en az bir kişi seçin.');
    if (!selectedInfaks.length) return toast('Grafik için en az bir infak türü seçin.');

    const selectedRows = recs.filter(r => {
      const role = String(r.district_person_task || '').trim();
      const person = String(r.person_name || '').trim();
      return selectedRoles.includes(role) && selectedPeople.includes(person) &&
        selectedInfaks.includes(nz(r.infak_type)) && (!query || fk(person).includes(query));
    });
    if (!selectedRows.length) return toast('Seçilen kişi ve infak türleri için grafik verisi bulunamadı.');

    const personTotals = selectedPeople.map(name => ({
      label: name,
      value: sum(selectedRows.filter(r => String(r.person_name || '').trim() === name), r => r.tl)
    })).filter(x => x.value > 0);
    const infakTotals = selectedInfaks.map(name => ({
      label: name,
      value: sum(selectedRows.filter(r => nz(r.infak_type) === name), r => r.tl)
    })).filter(x => x.value > 0);
    if (!personTotals.length || !infakTotals.length) return toast('Seçilen filtreler için pozitif TL tutarlı grafik verisi bulunamadı.');

    // Tek kişi seçiliyse aynı grafik penceresinden o kişinin infak türü dağılımına geçilebilir.
    const singlePerson = selectedPeople.length === 1;
    let chartMode = 'people', chartWin = null;
    const baseTitle = 'İl Y.K. Dağılımı (TL)';
    const switchButton = singlePerson ? h('button', {
      class: 'btn',
      onclick: () => {
        chartMode = chartMode === 'people' ? 'infak' : 'people';
        switchButton.textContent = chartMode === 'people' ? 'Dağılım' : 'Kişi';
        if (chartWin) {
          chartWin.setTitle(chartMode === 'infak' ? `${selectedPeople[0]} - İnfak Türü Dağılımı (TL)` : baseTitle);
          chartWin.redrawChart && chartWin.redrawChart();
        }
      }
    }, 'Dağılım') : null;

    const chart = (w, hh) => {
      if (chartMode === 'infak') {
        return Ch.pie(infakTotals, {
          w, h: hh, values: true,
          title: `${selectedPeople[0]} - İnfak Türü Dağılımı (TL)`,
          center: fmt(sum(infakTotals, x => x.value))
        });
      }
      return Ch.pie(personTotals, {
        w, h: hh, values: true,
        title: baseTitle,
        center: fmt(sum(personTotals, x => x.value))
      });
    };
    chartWin = openChartWindow(baseTitle, chart, switchButton);
  };
  trackingShell(p, [roles, per, inf], h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '6px' } }, h('div', { class: 'titlebar' }, h('b', {}, 'İl Y.K. Takip'), ...radios, searchBox(v => { query = v; draw(); }, 'Kişi ara...'), h('button', { class: 'btn donut', onclick: donut }, 'Simit Grafik'), h('button', { class: 'btn', onclick: () => T && T.exportExcel('IlYKTakip.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => T && T.print('İl Y.K. Takip', '') }, 'PDF')), holder));
  syncP();
}

/* Resmi: kişi + kaynak filtreli gelir kayıtları, yıllık bağış limit takibi */
function resmiTracking(p, rows) {
  const per = checkList('AD, SOYAD', () => draw(), { height: 150 }), src = checkList('Geldiği Kaynak', () => draw(), { height: 150 });
  per.setItems(uniq(rows.map(r => nz(r.person_name)))); src.setItems(uniq(rows.map(r => nz(r.source))));
  let limit = 0; const lim = h('input', { type: 'text', placeholder: 'Yıllık bağış limiti (TL)', style: { width: '170px' } });
  const hdr = h('b', {}, 'Seçilen AD, SOYAD ve Geldiği Kaynak Gelir Kayıtları'); const holder = h('div', { style: { flex: 1, minHeight: 0, display: 'flex' } }); let T = null, qp = '';
  const limBtn = h('button', { class: 'btn primary', onclick: () => { if (limit) { limit = 0; limBtn.textContent = 'Limit Takip'; draw(); return; } const v = parseInt(lim.value.replace(/\D/g, '').slice(0, 14) || '0', 10); if (!v) { toast('Lütfen Yıllık Bağış Limiti alanına bir tutar girin.'); return; } limit = v; limBtn.textContent = 'İşlem Listesi'; draw(); } }, 'Limit Takip');
  function draw() {
    const base = rows.filter(r => per.selected.has(nz(r.person_name)) && src.selected.has(nz(r.source)) && (!qp || fk(nz(r.person_name)).includes(qp) || fk(nz(r.source)).includes(qp)));
    if (limit) {
      const yr = parseIso(App.meta.today).y, g = new Map();
      base.filter(r => (parseIso(r.date_iso) || {}).y === yr && nz(r.person_name) !== NB).forEach(r => { const k = nz(r.person_name), o = g.get(k) || g.set(k, { name: k, tl: 0, usd: 0, eur: 0 }).get(k); o.tl += r.tl; o.usd += r.usd; o.eur += r.eur; });
      const data = [...g.values()].sort((a, b) => b.tl - a.tl || b.usd - a.usd);
      hdr.textContent = `${yr} Yılı Bağış Takibi | Limit: ${fmt(limit).replace(',00', '')} TL | Kişiler TL katkısına göre sıralı (sarı: limitin %90'ı, kırmızı: limit aşıldı)`;
      T = new DataTable({
        rows: data, wide: true, rowId: r => r.name, numbering: true, defaultSort: null,
        rowClass: r => r.tl / limit >= 1 ? 'limit-hit' : r.tl / limit >= 0.9 ? 'limit-near' : '',
        columns: [{ key: 'kind', label: 'İŞLEM', width: 120, get: () => 'Yıllık Toplam' }, { key: 'name', label: 'AD, SOYAD', width: 220 }, { key: 'tl', label: 'TL', type: 'num', align: 'r', width: 130, fmt: r => fmt(r.tl) }, { key: 'usd', label: 'USD', type: 'num', align: 'r', width: 110, fmt: r => fmt(r.usd) }, { key: 'eur', label: 'EURO', type: 'num', align: 'r', width: 110, fmt: r => fmt(r.eur) }],
        totalRow: v => ({ kind: 'GENEL TOPLAM', name: `${v.length} kişi`, tl: fmt(sum(v, r => r.tl)), usd: fmt(sum(v, r => r.usd)), eur: fmt(sum(v, r => r.eur)) }), showTotal: () => true,
        onSelect: s => App.setSelection(selSummaryOf(s)), onDblClick: r => openCariByName(r.name), onContext: (rows_, e, r) => [{ label: 'Cari hareketlerini göster (çift tık)', onClick: () => openCariByName(r.name) }],
      });
    } else {
      hdr.textContent = 'Seçilen AD, SOYAD ve Geldiği Kaynak Gelir Kayıtları';
      T = new DataTable({
        rows: base, wide: true, rowId: r => r.id, numbering: true, theme: 'income', defaultSort: { key: 'date', dir: -1 },
        columns: [{ key: 'date', label: 'TARİH', type: 'date', width: 96, get: r => r.date_iso, fmt: r => dd(r.date_iso) }, { key: 'source', label: 'GELDİĞİ KAYNAK', width: 140, get: r => nz(r.source) }, { key: 'type', label: 'TİP', width: 90 }, { key: 'person_name', label: 'AD, SOYAD', width: 190, get: r => nz(r.person_name) }, { key: 'infak_type', label: 'İNFAK TÜRÜ', width: 140 }, { key: 'tl', label: 'TL', type: 'num', align: 'r', width: 120, fmt: r => fmt(r.tl) }, { key: 'usd', label: 'USD', type: 'num', align: 'r', width: 100, fmt: r => fmt(r.usd) }, { key: 'eur', label: 'EURO', type: 'num', align: 'r', width: 100, fmt: r => fmt(r.eur) }],
        totalRow: v => ({ source: 'GENEL TOPLAM', person_name: `${v.length} kayıt`, tl: fmt(sum(v, r => r.tl)), usd: fmt(sum(v, r => r.usd)), eur: fmt(sum(v, r => r.eur)) }), showTotal: () => true,
        onSelect: s => App.setSelection(selSummaryOf(s)), onDblClick: r => openTxDetail('income', r, App.meta.income_fields), onContext: (rows, e, r) => Edit.txMenu('income', r),
      });
    }
    holder.replaceChildren(T.host);
  }
  trackingShell(p, [per, src], h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '6px' } }, h('div', { class: 'titlebar' }, hdr, h('span', { class: 'grow' }), searchBox(v => { qp = v; draw(); }, 'Kişi / kaynak ara...'), lim, limBtn, h('button', { class: 'btn', onclick: () => T && T.exportExcel('Resmi.xlsx') }, 'Excel'), h('button', { class: 'btn dark', onclick: () => T && T.print('Resmi Takip', hdr.textContent) }, 'PDF')), holder));
  draw();
}
