/* MoraRepublic Voice Assistant — local-first push-to-talk */
(function(){
  'use strict';
  if(window.__MORA_VOICE_READY__) return; window.__MORA_VOICE_READY__=true;
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
  const $=id=>document.getElementById(id);
  const page=location.pathname.toLowerCase().includes('monitoring-wo')?'wo':location.pathname.toLowerCase().includes('monitoring-so')?'so':'sa';
  const synth=window.speechSynthesis;
  let recognition=null, listening=false;
  function femaleVoice(){
    const voices=synth?synth.getVoices():[];
    const id=voices.filter(v=>/^id(-|_)?/i.test(v.lang));
    const pool=id.length?id:voices;
    return pool.find(v=>/female|woman|perempuan|google.*indonesia|indonesian.*female|siti|damayanti|andika/i.test(v.name)) || pool.find(v=>/female|woman/i.test(v.name)) || pool[0] || null;
  }
  function speak(message){
    if(!synth||!message)return;
    synth.cancel(); const u=new SpeechSynthesisUtterance(message);u.lang='id-ID';u.rate=1;u.pitch=1.08;
    const v=femaleVoice();if(v)u.voice=v;synth.speak(u);
    status('Menjawab: '+message);
  }
  function status(s){const el=$('moraVoiceStatus');if(el)el.textContent=s;}
  function setSelect(id,value){
    const el=$(id);if(!el)return false;
    const options=[...el.options];const target=options.find(o=>norm(o.textContent)===norm(value)||norm(o.value)===norm(value)) ||
      options.find(o=>norm(o.textContent).includes(norm(value))||norm(o.value).includes(norm(value)));
    if(!target)return false;el.value=target.value;el.dispatchEvent(new Event('change',{bubbles:true}));return true;
  }
  function currentKpi(id){return $(id)?.textContent?.trim()||'';}
  function findNav(name){
    const links=[...document.querySelectorAll('a,button')];
    return links.find(el=>norm(el.innerText||el.getAttribute('aria-label')).includes(norm(name)));
  }
  function answerData(){
    if(page==='wo'){
      return 'Total WO '+currentKpi('kpi-total')+', New '+currentKpi('kpi-new-progress')+
      ', Successful '+currentKpi('kpi-completed')+', In Progress '+currentKpi('kpi-in-progress')+
      ', Unsuccessful '+currentKpi('kpi-unsuccessful')+'.';
    }
    if(page==='sa')return 'Total SA bulan berjalan '+(currentKpi('kpiTotalSA')||currentKpi('kpi-total-sa')||'lihat kartu dashboard')+'.';
    return 'Ringkasan SO tersedia pada dashboard. Silakan lihat kartu KPI yang sedang tampil.';
  }
  function pickOption(id, spoken){
    const el=$(id); if(!el) return null;
    const q=norm(spoken);
    const opts=[...el.options].filter(o=>o.value && !/^(all|semua|)$/i.test(o.value));
    return opts.find(o=>norm(o.textContent)===q || norm(o.value)===q) ||
      opts.find(o=>{const n=norm(o.textContent);return n && (n.includes(q)||q.includes(n));}) || null;
  }
  function setOption(id, spoken){
    const el=$(id), opt=pickOption(id,spoken); if(!el||!opt)return false;
    el.value=opt.value;el.dispatchEvent(new Event('change',{bubbles:true}));return true;
  }
  function todayLocal(){
    const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  }
  function hasAny(q, words){return words.some(w=>q.includes(w));}
  function extractPerson(raw, id, prefixes){
    const q=norm(raw);
    const opt=[...($(id)?.options||[])].filter(o=>o.value && !/^(all|semua)$/i.test(o.value));
    const found=opt.map(o=>({o,n: norm(o.textContent)})).filter(x=>x.n && (q.includes(x.n)||x.n.split(' ').filter(Boolean).length>1 && x.n.split(' ').filter(Boolean).every(w=>q.includes(w))));
    if(found.length)return found.sort((a,b)=>b.n.length-a.n.length)[0].o.textContent.trim();
    let cleaned=q;
    prefixes.forEach(p=>{cleaned=cleaned.replace(new RegExp(p,'gi'),' ');});
    return cleaned.replace(/\b(tolong|dong|ya|deh|coba|lihatkan|tampilkan|lihat|filter|pilih|yang|punya|milik|data|untuk|saja|aja|bsm|asm|ae|orangnya)\b/g,' ').replace(/\s+/g,' ').trim();
  }
  function runCommand(raw){
    const q=norm(raw);let msg='';
    if(!q)return;
    // Navigation: tolerate everyday phrases, not just one fixed sentence.
    if(hasAny(q,['monitoring sa','dashboard sa','data sa','performa sa','monitoring sales activation']) || /^(buka|masuk|lihat|pindah).*\bsa\b/.test(q)){
      if(page==='sa'){msg='Kita sudah berada di Monitoring SA.';}
      else {location.href='../monitoring-sa/';return;}
    } else if(hasAny(q,['monitoring so','dashboard so','data so','sales order']) || /^(buka|masuk|lihat|pindah).*\bso\b/.test(q)){
      if(page==='so'){msg='Kita sudah berada di Monitoring SO.';}
      else {location.href='../monitoring-so/';return;}
    } else if(hasAny(q,['monitoring wo','dashboard wo','data wo','work order']) || /^(buka|masuk|lihat|pindah).*\bwo\b/.test(q)){
      if(page==='wo'){msg='Kita sudah berada di Monitoring WO.';}
      else {location.href='../monitoring-wo/';return;}
    // Apply area before generic KPI requests.
    } else if(page==='wo' && hasAny(q,['sidoarjo','area sido','wilayah sido'])){
      msg=setOption('filter-area','Sidoarjo')?'Baik, sekarang fokus area Sidoarjo.':'Pilihan area Sidoarjo tidak ditemukan.';
    } else if(page==='wo' && hasAny(q,['surabaya','area sby','wilayah surabaya'])){
      msg=setOption('filter-area','Surabaya')?'Baik, sekarang fokus area Surabaya.':'Pilihan area Surabaya tidak ditemukan.';
    } else if(page==='wo' && hasAny(q,['reset filter','hapus filter','bersihkan filter','tampilkan semua','kembali semua','semua data'])){
      ['filter-bsm','filter-asm','filter-ae','filter-area','filter-contractor','filter-slottime'].forEach(id=>{const el=$(id);if(el){el.value='ALL';el.dispatchEvent(new Event('change',{bubbles:true}));}});
      ['filter-appointment-from','filter-appointment-to','filter-search'].forEach(id=>{const el=$(id);if(el){el.value='';el.dispatchEvent(new Event('change',{bubbles:true}));}});
      if(typeof window.applyFilters==='function')window.applyFilters();
      msg='Baik, filter WO sudah dikembalikan ke semua data.';
    } else if(page==='wo' && hasAny(q,['bsm','punya','milik']) && pickOption('filter-bsm',extractPerson(raw,'filter-bsm',['tolong','dong','ya','deh','coba','lihatkan','tampilkan','lihat','filter','pilih','yang','punya','milik','data','untuk','saja','aja','bsm']))){
      const name=pickOption('filter-bsm',extractPerson(raw,'filter-bsm',['tolong','dong','ya','deh','coba','lihatkan','tampilkan','lihat','filter','pilih','yang','punya','milik','data','untuk','saja','aja','bsm'])).textContent.trim();
      setOption('filter-bsm',name);msg='Siap, saya tampilkan pekerjaan '+name+'.';
    } else if(page==='sa' && (hasAny(q,['bsm','punya','milik']) || pickOption('filterBSM',extractPerson(raw,'filterBSM',['tolong','dong','ya','deh','coba','lihatkan','tampilkan','lihat','filter','pilih','yang','punya','milik','data','untuk','saja','aja','bsm'])))){
      const name=extractPerson(raw,'filterBSM',['tolong','dong','ya','deh','coba','lihatkan','tampilkan','lihat','filter','pilih','yang','punya','milik','data','untuk','saja','aja','bsm']);
      if(setOption('filterBSM',name))msg='Siap, data SA untuk '+name+' sudah dipilih.';
      else msg='Saya belum menemukan nama BSM yang dimaksud. Sebutkan nama lengkapnya, ya.';
    } else if(page==='so' && hasAny(q,['asm','punya','milik'])){
      const name=extractPerson(raw,'filterAsm',['tolong','dong','ya','deh','coba','lihatkan','tampilkan','lihat','filter','pilih','yang','punya','milik','data','untuk','saja','aja','asm']);
      if(setOption('filterAsm',name))msg='Baik, saya tampilkan SO untuk '+name+'.';
      else msg='Nama ASM belum cocok dengan pilihan. Bisa sebutkan nama lengkapnya?';
    } else if(page==='wo' && hasAny(q,['hari ini','sekarang','today']) && hasAny(q,['new','baru','belum dikerjakan','belum dikerjakan','wo'])){
      const t=todayLocal();
      ['filter-appointment-from','filter-appointment-to'].forEach(id=>{const el=$(id);if(el)el.value=t;});
      if(typeof window.applyFilters==='function')window.applyFilters();
      msg='Untuk WO hari ini, jumlah NEW yang tampil '+currentKpi('kpi-new-progress')+' dari total '+currentKpi('kpi-total')+'.';
    } else if(hasAny(q,['ringkasan','rekap','pencapaian','kondisi','berapa','jumlah','total','bacakan','gimana','bagaimana','ada berapa'])){
      msg=answerData();
    } else if(page==='sa' && hasAny(q,['bandingkan','dibanding','selisih','bulan lalu'])){
      msg='Ringkasan SA bulan berjalan '+(currentKpi('kpiTotalSA')||'belum tersedia')+'. Selisih dan pembanding dapat dilihat pada kartu perbandingan di dashboard.';
    } else {
      msg='Saya menangkap perintah: '+raw+'. Tapi maksudnya belum jelas. Bisa jelaskan apakah ingin membuka dashboard, mengganti filter, atau meminta ringkasan data?';
    }
    status(msg);speak(msg);
  }
  function start(){
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){speak('Fitur pengenalan suara belum didukung browser ini. Silakan gunakan Chrome yang mendukung mikrofon.');return;}
    if(listening){try{recognition.stop();}catch(e){}return;}
    recognition=new SR();recognition.lang='id-ID';recognition.interimResults=false;recognition.maxAlternatives=1;
    recognition.onstart=()=>{listening=true;button.classList.add('is-listening');status('Mendengarkan... silakan bicara.');};
    recognition.onresult=e=>{const text=e.results?.[0]?.[0]?.transcript||'';status('Perintah: '+text);runCommand(text);};
    recognition.onerror=e=>{status('Mikrofon: '+(e.error||'gagal'));speak(e.error==='not-allowed'?'Izin mikrofon belum diberikan. Aktifkan izin mikrofon untuk situs ini.':'Maaf, suara belum berhasil dikenali. Silakan coba lagi.');};
    recognition.onend=()=>{listening=false;button.classList.remove('is-listening');};
    try{recognition.start();}catch(e){status('Tidak dapat memulai mikrofon.');}
  }
  const style=document.createElement('style');style.textContent='#moraVoiceDock{position:fixed;right:16px;bottom:18px;z-index:99999;font-family:Inter,Arial,sans-serif}#moraVoiceBtn{display:flex;align-items:center;gap:9px;border:0;border-radius:999px;padding:13px 17px;background:#1769d2;color:white;font-weight:800;font-size:13px;box-shadow:0 8px 24px #0f172a35;cursor:pointer}#moraVoiceBtn:focus-visible{outline:3px solid #93c5fd;outline-offset:3px}#moraVoiceBtn.is-listening{background:#dc2626;animation:moraPulse 1.2s infinite}#moraVoiceStatus{margin-top:7px;max-width:270px;padding:8px 11px;border-radius:11px;background:#fff;color:#334155;font-size:11px;box-shadow:0 3px 14px #0f172a20;text-align:right}#moraVoiceDock svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:2}@keyframes moraPulse{50%{box-shadow:0 0 0 8px #dc262633}}@media(max-width:640px){#moraVoiceDock{right:10px;bottom:12px}#moraVoiceBtn{padding:12px 15px}}';document.head.appendChild(style);
  const dock=document.createElement('div');dock.id='moraVoiceDock';dock.innerHTML='<button id="moraVoiceBtn" type="button" aria-label="Tekan untuk memberi perintah suara"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"></rect><path d="M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8"></path></svg><span>MORA VOICE</span></button><div id="moraVoiceStatus" role="status" aria-live="polite">Tekan tombol untuk berbicara</div>';document.body.appendChild(dock);
  const button=$('moraVoiceBtn');button.addEventListener('click',start);
  if(synth)synth.onvoiceschanged=()=>{};
})();