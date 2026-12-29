'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const STORE = 'guitar-fretboard.songbook.v1';
  const panes = ['songList', 'songReader', 'songEditor'];
  let library = [], personal = [], current = null, editing = null, returnPane = 'songList';
  let savedScroll = 0, storageAvailable = true;
  const noteNumbers = {C:0,D:2,E:4,F:5,G:7,A:9,B:11,H:11};
  const chordQualities = {'':0, 'maj':0, 'm':1, 'min':1, '7':2, 'm7':3, 'min7':3, 'maj7':4};
  const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2);
  function node(tag, cls, value) {
    const n = document.createElement(tag); if (cls) n.className=cls;
    if (value !== undefined) n.textContent=value; return n;
  }
  function showPane(id, scroll=true) {
    panes.forEach(p => $(p).hidden=p!==id);
    if(scroll) window.scrollTo(0,0);
  }
  function status(text) {$('songStatus').textContent=text; $('songStatus').hidden=!text}
  function formError(text) {$('songFormError').textContent=text; $('songFormError').hidden=!text}
  function normalized(s) {
    if(!s || typeof s!=='object' || typeof s.title!=='string' || !s.title.trim() ||
       typeof s.body!=='string' || s.body.length>150000) return null;
    const capo = s.capo==='' || s.capo===null || s.capo===undefined ? null : Number(s.capo);
    return {
      id:typeof s.id==='string' && s.id.length<=150 ? s.id : uid(),
      title:s.title.trim().slice(0,200),
      artist:typeof s.artist==='string' ? s.artist.trim().slice(0,160) : '',
      key:typeof s.key==='string' ? s.key.trim().slice(0,24) : '',
      capo:Number.isInteger(capo)&&capo>=0&&capo<=24 ? capo : null,
      body:s.body.replace(/\r\n?/g,'\n')
    };
  }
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
        savedScroll=window.scrollY;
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
  // Square brackets encode the exact chord supplied by the song's author/import.
  // Never interpret HTML from a song, and keep an unsupported chord visible.
  function tokens(line) {return [...line.matchAll(/\[([^\[\]\n]{1,24})\]/g)]}
  function renderBody(song) {
    const body=$('songBody');body.replaceChildren();
    const seen=new Set(), chords=[];
    if(!song.body.trim()) {body.append(node('p','song-body-empty','Текст и аккорды пока не добавлены.'))}
    for(const line of song.body.split('\n')){
      if(!song.body.trim()) break;
      if(/^##\s+/.test(line)) {body.append(node('h3','song-section-title',line.replace(/^##\s+/,'')));continue}
      const matches=tokens(line), row=node('div','song-line'+(matches.length?' with-chords':''));
      if(!matches.length){row.textContent=line||'\u00a0';body.append(row);continue}
      if(matches[0].index>0){row.append(node('span','song-lyric',line.slice(0,matches[0].index)))}
      matches.forEach((m,i)=>{
        const chord=m[1].trim(), part=node('span','song-part');
        part.append(token(chord));
        const lyric=line.slice(m.index+m[0].length,matches[i+1]?.index??line.length);
        if(lyric) part.append(node('span','song-lyric',lyric));
        row.append(part);
        if(chord&&!seen.has(chord)){seen.add(chord);chords.push(chord)}
      });
      body.append(row);
    }
    $('songChords').replaceChildren(...chords.map(token));
    $('songChordPanel').hidden=chords.length===0;
    $('songChordPanel').querySelector('small').textContent=chords.some(c=>!chordInfo(c))
      ?'Нажми на выделенный аккорд для аппликатуры. Серые аккорды пока не поддерживаются.'
      :'Нажми на аккорд, чтобы увидеть аппликатуру.';
  }
  function openSong(entry) {
    current=entry;
    $('songTitle').textContent=entry.song.title;
    $('songArtist').textContent=entry.song.artist;
    $('songArtist').hidden=!entry.song.artist;
    const meta=$('songMeta');meta.replaceChildren();
    if(entry.song.key) meta.append(node('span','', 'Тональность: '+entry.song.key));
    if(entry.song.capo!==null) meta.append(node('span','','Каподастр: '+entry.song.capo+' лад'));
    $('editSong').textContent=entry.local?'Редактировать':'В мои песни';
    $('deleteSong').hidden=!entry.local;
    renderBody(entry.song);showPane('songReader');
  }
  function renderList() {
    const q=$('songSearch').value.trim().toLocaleLowerCase('ru');
    const all=[...personal.map(song=>({song,local:true})),...library.map(song=>({song,local:false}))];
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
      if(song.key) b.append(node('span','song-key',song.key));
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
      artist:$('inputArtist').value,key:$('inputKey').value,capo:$('inputCapo').value,body:$('inputBody').value});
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
      const incoming=parseCollection(JSON.parse(await file.text()));
      const next=[...personal];let added=0;
      for(const s of incoming){
        if(next.some(p=>p.title===s.title&&p.artist===s.artist&&p.key===s.key&&p.capo===s.capo&&p.body===s.body))continue;
        next.unshift({...s,id:uid()});added++;
      }
      if(added&&!persist(next))throw new Error('Не удалось сохранить импортированные песни.');
      renderList();status(added?'Импортировано песен: '+added+'.':'Новых песен в файле нет.');
    }catch(error){status('Импорт не выполнен. '+error.message)}
  });
  $('exportSongs').onclick=()=>{
    const blob=new Blob([JSON.stringify({version:1,songs:personal},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=node('a');
    a.href=url;a.download='songbook.json';document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  $('backToSong').addEventListener('click',()=>requestAnimationFrame(()=>window.scrollTo(0,savedScroll)));
  $('songs').addEventListener('click',()=>{if(!$('songList').hidden) renderList()});
  renderList();
  fetch('songs.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('catalog');return r.json()})
    .then(data=>{library=parseCollection(data);renderList()})
    .catch(()=>{status('Общий каталог не загрузился. Личные песни доступны в этом браузере.')});
})();
