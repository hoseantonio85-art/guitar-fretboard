'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const STORE = 'guitar-fretboard.songbook.v1';
  const panes = ['songList', 'songReader', 'songEditor'];
  let library = [], personal = [], current = null, editing = null, returnPane = 'songList';
  let savedScroll = 0, storageAvailable = true, transpose=0, scrollFrame=0, lastFrame=0, scrollTarget=0;
  const CP=ChordProLite;
  const noteNumbers = {C:0,D:2,E:4,F:5,G:7,A:9,B:11,H:11};
  const chordQualities = {'':0, 'maj':0, 'm':1, 'min':1, '7':2, 'm7':3, 'min7':3, 'maj7':4};
  const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2);
  function node(tag, cls, value) {
    const n = document.createElement(tag); if (cls) n.className=cls;
    if (value !== undefined) n.textContent=value; return n;
  }
  function showPane(id, scroll=true) {
    stopScroll();
    panes.forEach(p => $(p).hidden=p!==id);
    if(scroll) window.scrollTo(0,0);
  }
  function status(text) {$('songStatus').textContent=text; $('songStatus').hidden=!text}
  function formError(text) {$('songFormError').textContent=text; $('songFormError').hidden=!text}
  function normalized(s) {
    if(!s || typeof s!=='object' || typeof s.body!=='string' || s.body.length>150000) return null;
    const metadata=CP.parse(s.body).metadata;
    const value=(field)=>typeof s[field]==='string'&&s[field].trim()?s[field].trim():(metadata[field]||'').trim();
    const title=value('title');
    if(!title)return null;
    const rawCapo=s.capo===''||s.capo===null||s.capo===undefined?metadata.capo:s.capo;
    const capo=rawCapo===''||rawCapo==null?null:Number(rawCapo);
    let sourceUrl='';
    if(typeof s.sourceUrl==='string'){try{const u=new URL(s.sourceUrl);if(['https:','http:'].includes(u.protocol))sourceUrl=u.href}catch{}}
    return {
      id:typeof s.id==='string' && s.id.length<=150 ? s.id : uid(),
      title:title.slice(0,200),
      artist:(value('artist')||value('subtitle')).slice(0,160),
      key:value('key').slice(0,24),
      capo:Number.isInteger(capo)&&capo>=0&&capo<=24 ? capo : null,
      body:s.body.replace(/\r\n?/g,'\n'),
      sourceUrl,
      sourceLabel:typeof s.sourceLabel==='string'?s.sourceLabel.slice(0,160):''
    };
  }
  function hasContent(song){return CP.parse(song.body).blocks.some(b=>b.type==='line'||b.type==='pre')}
  function parseCollection(data){
    const songs=Array.isArray(data)?data:data?.songs;
    if(!Array.isArray(songs) || songs.length>2000) throw new Error('Ожидается список songs в JSON-файле.');
    const result=songs.map(normalized);
    if(result.some(s=>!s)) throw new Error('Проверь, что у каждой песни есть title и строка body.');
    return result;
  }
  function persist(next){
    try {localStorage.setItem(STORE,JSON.stringify({version:1,songs:next}));personal=next;storageAvailable=true;return true}
    catch {storageAvailable=false;return false}
  }
  try {
    const saved=localStorage.getItem(STORE);
    if(saved) personal=parseCollection(JSON.parse(saved));
  } catch { storageAvailable=false; status('Не удалось прочитать личные песни из браузера.'); }

  function chordInfo(chord) {
    const match=chord.trim().match(/^([A-H])([#♯b♭]?)(maj7|min7|m7|maj|min|m|7)?$/);
    if(!match) return null;
    const root=(noteNumbers[match[1]]+(match[2]==='#'||match[2]==='♯'?1:match[2]==='b'||match[2]==='♭'?-1:0)+12)%12;
    return {root, quality:chordQualities[match[3]||'']};
  }
  function token(chord) {
    const parsed=chordInfo(chord), n=node(parsed?'button':'span','chord-token'+(parsed?'':' unavailable'),chord);
    if(parsed){
      n.type='button';n.title='Показать аппликатуру '+chord;
      n.addEventListener('click',()=>{
        stopScroll(); savedScroll=window.scrollY;
        showFretboard('chords',true);
        selectChord(parsed.root,parsed.quality);
        // Keep uncommon and seventh chords discoverable in the existing selector.
        if(!BASIC.includes(parsed.root)||parsed.quality>1) $('advanced').open=true;
        window.scrollTo(0,0);
        const b=$('backToSong');b.focus({preventScroll:true});
      });
    } else {n.title='Аппликатура этого типа пока не поддерживается.'}
    return n;
  }
  function renderMeta(song){
    const meta=$('songMeta');meta.replaceChildren();
    if(song.key) meta.append(node('span','', 'Тональность: '+CP.transposeChord(song.key,transpose)));
    if(song.capo!==null) meta.append(node('span','','Каподастр: '+song.capo+' лад'));
    const info=CP.parse(song.body).metadata;
    if(info.tempo)meta.append(node('span','','Темп: '+info.tempo));
    if(info.time)meta.append(node('span','','Размер: '+info.time));
  }
  function stopScroll(){
    if(scrollFrame)cancelAnimationFrame(scrollFrame);
    scrollFrame=0;lastFrame=0;
    $('autoScrollButton').textContent='▶';
    $('autoScrollButton').setAttribute('aria-pressed','false');
    $('autoScrollButton').setAttribute('aria-label','Автопрокрутка');
  }
  function autoStep(time){
    if($('songReader').hidden||$('songsView').hidden){stopScroll();return}
    const limit=document.documentElement.scrollHeight-window.innerHeight;
    if(window.scrollY>=limit-1){stopScroll();return}
    if(lastFrame){
      if(Math.abs(window.scrollY-scrollTarget)>4)scrollTarget=window.scrollY;
      scrollTarget+=Math.min(time-lastFrame,100)*Number($('scrollSpeed').value)/1000;
      window.scrollTo(0,Math.min(scrollTarget,limit));
    }
    lastFrame=time;scrollFrame=requestAnimationFrame(autoStep);
  }
  function toggleScroll(){
    if(scrollFrame){stopScroll();return}
    scrollTarget=window.scrollY;lastFrame=0;
    $('autoScrollButton').textContent='❚❚';$('autoScrollButton').setAttribute('aria-pressed','true');
    $('autoScrollButton').setAttribute('aria-label','Остановить автопрокрутку');
    scrollFrame=requestAnimationFrame(autoStep);
  }
  function renderBody(song) {
    const body=$('songBody');body.replaceChildren();
    const parsed=CP.parse(song.body), seen=new Set(), chords=[];
    const content=hasContent(song);
    if(!content){
      body.append(node('p','song-body-empty','Разбор пока не добавлен. Открой источник или добавь свой экземпляр с текстом и аккордами в личную копию.'));
    } else for(const block of parsed.blocks){
      if(block.type==='heading'){body.append(node('h3','song-section-title '+block.kind,block.text));continue}
      if(block.type==='comment'){body.append(node('p','song-comment',block.text));continue}
      if(block.type==='space'){body.append(node('div','song-blank'));continue}
      if(block.type==='pre'){
        body.append(node('h3','song-section-title',block.label));
        body.append(node('pre','song-tab',block.lines.join('\n')));
        continue;
      }
      const row=node('div','song-line'+(block.anchors.length?' with-chords':''));
      if(!block.anchors.length){row.textContent=block.lyric;body.append(row);continue}
      for(const group of block.groups){
        if(group.space&&group.parts.every(p=>!p.chords.length)){
          row.append(document.createTextNode(group.parts.map(p=>p.text).join('')));continue;
        }
        const word=node('span','song-word');
        for(const piece of group.parts){
          const part=node('span','song-part'), slot=node('span','song-chord-slot');
          for(const original of piece.chords){
            const chord=CP.transposeChord(original,transpose);
            slot.append(token(chord));
            if(!seen.has(chord)){seen.add(chord);chords.push(chord)}
          }
          part.append(slot,node('span','song-lyric',piece.text));word.append(part);
        }
        row.append(word);
      }
      body.append(row);
    }
    $('songChords').replaceChildren(...chords.map(token));
    $('songChordPanel').hidden=chords.length===0;
    $('songChordPanel').querySelector('small').textContent=chords.some(c=>!chordInfo(c))
      ?'Нажми на выделенный аккорд для аппликатуры. Серые аккорды пока не поддерживаются.'
      :'Нажми на аккорд, чтобы увидеть аппликатуру.';
    $('songPlayback').hidden=!content;
    $('transposeDown').disabled=!chords.length||transpose<=-12;
    $('transposeUp').disabled=!chords.length||transpose>=12;
    $('transposeReset').textContent=transpose>0?'+'+transpose:String(transpose);
    $('transposeReset').disabled=!chords.length;
    $('exportChordPro').hidden=!content;
    if(transpose&&parsed.blocks.some(b=>b.type==='pre'&&b.kind==='tab')){
      const note=node('p','song-comment','Табулатура сохранена в исходных ладах; транспонированы только аккорды.');
      body.prepend(note);
    }
  }
  function openSong(entry) {
    current=entry;transpose=0;
    $('songTitle').textContent=entry.song.title;
    $('songArtist').textContent=entry.song.artist;
    $('songArtist').hidden=!entry.song.artist;
    renderMeta(entry.song);
    $('songSource').hidden=!entry.song.sourceUrl;
    if(entry.song.sourceUrl){
      $('songSourceLink').href=entry.song.sourceUrl;
      $('songSourceLink').textContent=entry.song.sourceLabel||'Открыть издание';
      $('songSourceNote').textContent=hasContent(entry.song)?'Ссылка на источник.':'Издание найдено; текст, аккорды и табулатура ещё не перенесены.';
    }
    $('editSong').textContent=entry.local?'Редактировать':'В мои песни';
    $('deleteSong').hidden=!entry.local;
    renderBody(entry.song);showPane('songReader');
  }
  function setTranspose(step){
    if(!current)return;
    transpose=Math.min(12,Math.max(-12,step));renderMeta(current.song);renderBody(current.song);
  }
  $('transposeDown').onclick=()=>setTranspose(transpose-1);
  $('transposeUp').onclick=()=>setTranspose(transpose+1);
  $('transposeReset').onclick=()=>setTranspose(0);
  $('autoScrollButton').onclick=toggleScroll;
  function renderList() {
    const q=$('songSearch').value.trim().toLocaleLowerCase('ru');
    const all=[...personal.map(song=>({song,local:true})),...library.filter(song=>!personal.some(p=>p.title===song.title&&p.artist===song.artist)).map(song=>({song,local:false}))];
    const filtered=all.filter(({song})=>(song.title+' '+song.artist).toLocaleLowerCase('ru').includes(q));
    const list=$('songRows');list.replaceChildren();
    for(const entry of filtered) {
      const song=entry.song,b=node('button','song-row');b.type='button';
      const icon=node('span','song-row-icon');
      icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l11-2v13"/><ellipse cx="6" cy="18" rx="3" ry="2.4"/><ellipse cx="17" cy="16" rx="3" ry="2.4"/></svg>';
      const text=node('span','song-row-text');
      text.append(node('strong','song-row-title',song.title));
      if(song.artist) text.append(node('span','song-row-artist',song.artist));
      b.append(icon,text);
      if(!hasContent(song))b.append(node('span','song-row-status','Нужен разбор'));else if(song.key)b.append(node('span','song-key',song.key));
      b.append(node('span','song-row-end','›'));
      b.addEventListener('click',()=>openSong(entry)); list.append(b);
    }
    $('songEmpty').hidden=filtered.length>0;
    $('emptyTitle').textContent=q?'Ничего не найдено':'Пока нет песен';
    $('emptyText').textContent=q?'Попробуй другое название или имя исполнителя.':'Добавь свою первую песню или импортируй файл с аккордами.';
    $('exportSongs').disabled=personal.length===0;
  }
  function backList(){current=null;showPane('songList');renderList()}
  function edit(entry) {
    editing=entry;
    returnPane=entry?'songReader':'songList';
    $('editorTitle').textContent=entry?(entry.local?'Редактирование':'Копия песни'):'Новая песня';
    const song=entry?.song;
    $('inputTitle').value=song?.title||'';
    $('inputArtist').value=song?.artist||'';
    $('inputKey').value=song?.key||'';
    $('inputCapo').value=song?.capo??'';
    $('inputBody').value=song?.body||'';
    formError('');showPane('songEditor');
  }
  function cancelEdit(){editing=null;showPane(returnPane)}
  $('newSong').onclick=()=>edit(null);
  $('editSong').onclick=()=>edit(current);
  $('backToList').onclick=backList;
  $('cancelSong').onclick=cancelEdit;
  $('cancelSongBottom').onclick=cancelEdit;
  $('songSearch').addEventListener('input',renderList);
  $('songForm').addEventListener('submit',e=>{
    e.preventDefault();
    const s=normalized({id:editing?.local?editing.song.id:uid(),title:$('inputTitle').value,
      artist:$('inputArtist').value,key:$('inputKey').value,capo:$('inputCapo').value,body:$('inputBody').value,sourceUrl:editing?.song.sourceUrl,sourceLabel:editing?.song.sourceLabel});
    if(!s){formError('Укажи название песни.');return}
    const next=editing?.local?personal.map(v=>v.id===s.id?s:v):[s,...personal];
    if(!persist(next)){formError('Не удалось сохранить песню. Проверь доступ к хранилищу браузера или освободи место.');return}
    editing=null;renderList();openSong({song:s,local:true});
  });
  $('deleteSong').onclick=()=>{
    if(!current?.local || !confirm('Удалить «'+current.song.title+'» из личных песен?')) return;
    if(!persist(personal.filter(s=>s.id!==current.song.id))){alert('Не удалось сохранить изменения.');return}
    backList();status('Песня удалена.');
  };
  $('importSongs').onclick=()=>$('songFile').click();
  $('songFile').addEventListener('change',async()=>{
    const file=$('songFile').files[0];$('songFile').value='';
    if(!file)return;
    try{
      if(file.size>5*1024*1024)throw new Error('Размер файла не должен превышать 5 МБ.');
      const raw=await file.text();
      const incoming=/\.json$/i.test(file.name)?parseCollection(JSON.parse(raw)):[normalized({title:CP.parse(raw).metadata.title||file.name.replace(/\.[^.]+$/,''),body:raw})];
      if(incoming.some(s=>!s))throw new Error('В файле нет корректного названия или текста слишком много.');
      const next=[...personal];let added=0;
      for(const s of incoming){
        if(next.some(p=>p.title===s.title&&p.artist===s.artist&&p.key===s.key&&p.capo===s.capo&&p.body===s.body))continue;
        next.unshift({...s,id:uid()});added++;
      }
      if(added&&!persist(next))throw new Error('Не удалось сохранить импортированные песни.');
      renderList();status(added?'Импортировано песен: '+added+'.':'Новых песен в файле нет.');
    }catch(error){status('Импорт не выполнен. '+error.message)}
  });
  function download(name,content,type){
    const url=URL.createObjectURL(new Blob([content],{type})),a=node('a');
    a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  $('exportSongs').onclick=()=>download('songbook.json',JSON.stringify({version:1,songs:personal},null,2),'application/json');
  $('exportChordPro').onclick=()=>{
    if(!current)return;
    const name=current.song.title.replace(/[\\/:*?"<>|]/g,'-').slice(0,100)||'song';
    download(name+'.cho',CP.toFile(current.song),'text/plain;charset=utf-8');
  };
  $('chords').addEventListener('click',stopScroll);
  $('notes').addEventListener('click',stopScroll);
  $('backToSong').addEventListener('click',()=>requestAnimationFrame(()=>window.scrollTo(0,savedScroll)));
  $('songs').addEventListener('click',()=>{if(!$('songList').hidden) renderList()});
  // Optional personal delivery. The encryption key is supplied only by the
  // URL fragment and is never part of an HTTP request or the public catalog.
  function decodeBase64Url(value){
    const base=value.replace(/-/g,'+').replace(/_/g,'/');
    const raw=atob(base+'='.repeat((4-base.length%4)%4));
    return Uint8Array.from(raw,c=>c.charCodeAt(0));
  }
  async function unlockFromLink(){
    const match=location.hash.match(/^#unlock=([a-z0-9-]{1,100})\.([A-Za-z0-9_-]{43})$/);
    if(!match)return;
    const [,id,secret]=match;
    history.replaceState(null,'',location.pathname+location.search);
    showSongs();showPane('songList');status('Открываю личную песню…');
    try{
      if(!globalThis.crypto?.subtle)throw new Error('В этом браузере недоступно расшифрование.');
      const response=await fetch('private-songs/'+id+'.json',{cache:'no-cache'});
      if(!response.ok)throw new Error('Запись пока недоступна.');
      const pack=await response.json();
      if(pack.version!==1||pack.alg!=='A256GCM'||pack.id!==id)throw new Error('Формат личной записи не поддерживается.');
      const key=await crypto.subtle.importKey('raw',decodeBase64Url(secret),{name:'AES-GCM'},false,['decrypt']);
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decodeBase64Url(pack.iv),additionalData:new TextEncoder().encode(id)},key,decodeBase64Url(pack.ciphertext));
      const incoming=parseCollection(JSON.parse(new TextDecoder().decode(plain)));
      if(!incoming.length)throw new Error('Пустая запись.');
      const next=[...personal];let first=null;
      for(const s of incoming){
        let item=next.find(p=>p.title===s.title&&p.artist===s.artist&&p.key===s.key&&p.capo===s.capo&&p.body===s.body);
        if(!item){item={...s,id:uid()};next.unshift(item)}
        if(!first)first=item;
      }
      if(!persist(next))throw new Error('Не удалось сохранить песню в памяти браузера.');
      renderList();status('Личная песня сохранена в этом браузере.');openSong({song:first,local:true});
    }catch(error){
      showPane('songList');
      status('Не удалось открыть личную песню. Открой исходную ссылку ещё раз или воспользуйся импортом. '+error.message);
    }
  }
  window.addEventListener('hashchange',unlockFromLink);
  unlockFromLink();
  renderList();
  fetch('songs.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('catalog');return r.json()})
    .then(data=>{library=parseCollection(data);renderList()})
    .catch(()=>{status('Общий каталог не загрузился. Личные песни доступны в этом браузере.')});
})();


