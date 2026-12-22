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
  function runCommand(raw){
    const q=norm(raw);let msg='';
    if(/^(buka|pindah|masuk) monitoring (sa|so|wo)$/.test(q)){
      const target=q.slice(-2);const link=findNav(target.toUpperCase());
      if(link){link.click();msg='Membuka Monitoring '+target.toUpperCase()+'.';}
      else {const paths={sa:'../monitoring-sa/',so:'../monitoring-so/',wo:'../monitoring-wo/'};location.href=paths[target];return;}
    } else if(page==='wo' && (q.includes('filter bsm')||q.includes('bsm '))){
      const name=raw.replace(/.*?\bBSM\b/i,'').trim();
      if(setSelect('filter-bsm',name))msg='Filter BSM diubah ke '+name+'.';else msg='Nama BSM '+name+' belum ditemukan pada pilihan filter.';
    } else if(page==='wo' && (q.includes('area sidoarjo')||q.includes('pindah ke sidoarjo'))){
      msg=setSelect('filter-area','Sidoarjo')?'Filter area Sidoarjo diterapkan.':'Pilihan area Sidoarjo tidak ditemukan.';
    } else if(page==='wo' && (q.includes('area surabaya')||q.includes('pindah ke surabaya'))){
      msg=setSelect('filter-area','Surabaya')?'Filter area Surabaya diterapkan.':'Pilihan area Surabaya tidak ditemukan.';
    } else if(page==='wo' && (q.includes('reset semua filter')||q==='reset filter')){
      ['filter-bsm','filter-asm','filter-ae','filter-area','filter-contractor','filter-slottime'].forEach(id=>{const el=$(id);if(el){el.value='ALL';el.dispatchEvent(new Event('change',{bubbles:true}));}});
      ['filter-appointment-from','filter-appointment-to','filter-search'].forEach(id=>{const el=$(id);if(el){el.value='';el.dispatchEvent(new Event('change',{bubbles:true}));}});
      msg='Filter Monitoring WO direset.';
    } else if(page==='sa' && q.includes('filter bsm')){
      const name=raw.replace(/.*?\bBSM\b/i,'').trim();
      msg=setSelect('filterBSM',name)?'Filter BSM diubah ke '+name+'.':'Nama BSM tidak ditemukan.';
    } else if(page==='sa' && q.includes('ranking asm')){
      const el=$('filterASM');if(el){el.value='ALL';el.dispatchEvent(new Event('change',{bubbles:true}));msg='Ranking ASM ditampilkan.';}else msg='Kontrol ranking ASM tidak ditemukan.';
    } else if(page==='so' && q.includes('ranking asm')){
      const el=$('filterAsm');if(el){el.value='';el.dispatchEvent(new Event('change',{bubbles:true}));msg='Ranking ASM ditampilkan.';}else msg='Kontrol ranking ASM tidak ditemukan.';
    } else if(q.includes('berapa')||q.includes('total')||q.includes('ringkasan')||q.includes('jumlah')){
      msg=answerData();
    } else if(q.includes('wo new') && page==='wo'){
      if(q.includes('hari ini')){const today=new Date().toLocaleDateString('sv-SE');['filter-appointment-from','filter-appointment-to'].forEach(id=>{const el=$(id);if(el)el.value=today;});if(typeof window.applyFilters==='function')window.applyFilters();}
      msg='Jumlah WO New pada filter tanggal aktif adalah '+currentKpi('kpi-new-progress')+'. Total WO '+currentKpi('kpi-total')+'.';
    } else if(q.includes('bandingkan sa') && page==='sa'){
      msg='Kartu perbandingan SA bulan ini dengan bulan lalu tersedia di bagian KPI Performa SA. '+answerData();
    } else if(q.includes('reset') && page!=='wo'){
      msg='Perintah reset untuk dashboard ini belum diaktifkan agar filter tidak berubah secara tidak sengaja.';
    } else msg='Maaf, perintah belum dikenali. Coba perintah yang lebih singkat.';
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