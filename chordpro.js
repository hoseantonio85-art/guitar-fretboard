/* Small, dependency-free reader for the ChordPro subset used in the songbook.
   Standard: https://www.chordpro.org/chordpro/
   The source is always preserved; the renderer never interprets it as HTML. */
(function (root) {
  'use strict';
  const aliases={t:'title',st:'subtitle',a:'artist',c:'comment',ci:'comment_italic',cb:'comment_box',
    sov:'start_of_verse',eov:'end_of_verse',soc:'start_of_chorus',eoc:'end_of_chorus',
    sob:'start_of_bridge',eob:'end_of_bridge',sot:'start_of_tab',eot:'end_of_tab',
    sog:'start_of_grid',eog:'end_of_grid'};
  const titles={verse:'Куплет',chorus:'Припев',bridge:'Бридж',intro:'Вступление',outro:'Кода',instrumental:'Инструментальная часть',tab:'Табулатура',grid:'Сетка аккордов'};
  function directive(line){
    const m=line.trim().match(/^\{([\w]+)\s*(?::\s*(.*?))?\}$/);
    return m?{name:aliases[m[1].toLowerCase()]||m[1].toLowerCase(),value:m[2]||''}:null;
  }
  function sectionLabel(s,value){
    const label=value.match(/(?:^|\s)label\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))/);
    return (label&&(label[1]||label[2]||label[3]))||value||titles[s]||s;
  }
  function parseLine(source){
    const anchors=[];let lyric='',offset=0;
    for(const m of source.matchAll(/\[([^\[\]\n]+)\]/g)){
      lyric+=source.slice(offset,m.index);
      const chord=m[1].trim();if(chord)anchors.push({index:lyric.length,chord});
      offset=m.index+m[0].length;
    }
    lyric+=source.slice(offset);
    const groups=[];let cursor=0;
    const take=(start,end)=>{
      const pieces=[];let index=start;
      while(cursor<anchors.length&&anchors[cursor].index<end){
        const position=anchors[cursor].index;
        if(position>index)pieces.push({text:lyric.slice(index,position),chords:[]});
        const chords=[];while(cursor<anchors.length&&anchors[cursor].index===position)chords.push(anchors[cursor++].chord);
        const next=Math.min(anchors[cursor]?.index??end,end);
        pieces.push({text:lyric.slice(position,next),chords});index=next;
      }
      if(index<end)pieces.push({text:lyric.slice(index,end),chords:[]});
      return pieces;
    };
    for(const unit of lyric.matchAll(/\s+|\S+/g)){
      const start=unit.index,end=start+unit[0].length;
      groups.push({space:/^\s+$/.test(unit[0]),parts:take(start,end)});
    }
    if(cursor<anchors.length)groups.push({space:false,parts:[{text:'',chords:anchors.slice(cursor).map(a=>a.chord)}]});
    return {lyric,anchors,groups};
  }
  function parse(source){
    const metadata={},blocks=[];
    let section='',pre=null,lastChorus=null,chorusStart=-1;
    const flush=()=>{if(pre){blocks.push(pre);pre=null}};
    for(const line of String(source||'').replace(/\r\n?/g,'\n').split('\n')){
      const d=directive(line);
      if(pre){
        if(d?.name==='end_of_'+pre.kind){flush();section=''}
        else pre.lines.push(line);
        continue;
      }
      if(d){
        const {name,value}=d;
        if(['title','subtitle','artist','key','capo','tempo','time','duration','album','composer','lyricist'].includes(name)){metadata[name]=value;continue}
        if(name==='meta'){
          const m=value.match(/^([^\s]+)\s+(.*)$/);if(m)metadata[m[1]]=m[2];continue;
        }
        if(name.startsWith('start_of_')){
          section=name.slice(9);
          if(section==='tab'||section==='grid')pre={type:'pre',kind:section,label:sectionLabel(section,value),lines:[]};
          else {if(section==='chorus')chorusStart=blocks.length;blocks.push({type:'heading',kind:section,text:sectionLabel(section,value)})}
          continue;
        }
        if(name.startsWith('end_of_')){
          if(name==='end_of_chorus'&&chorusStart>=0){lastChorus=blocks.slice(chorusStart);chorusStart=-1}
          section='';continue;
        }
        if(name==='chorus'){
          if(lastChorus){blocks.push(...lastChorus.map((b,i)=>i===0?{...b,text:value||b.text}:b))}
          else blocks.push({type:'heading',kind:'chorus',text:value||'Припев'});
          continue;
        }
        if(name.startsWith('comment')){blocks.push({type:'comment',text:value});continue}
        // Unhandled ChordPro directives remain in the original editable source.
        continue;
      }
      if(/^##\s+/.test(line)){blocks.push({type:'heading',kind:'',text:line.replace(/^##\s+/,'')});continue}
      if(/^#/.test(line))continue;
      if(!line.trim()){blocks.push({type:'space'});continue}
      blocks.push({type:'line',kind:section,...parseLine(line)});
    }
    flush();
    return {metadata,blocks};
  }
  const pitch={C:0,D:2,E:4,F:5,G:7,A:9,B:11,H:11};
  const sharps=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const flats=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
  function transposeChord(chord,step){
    if(!step)return chord;
    const m=String(chord).match(/^([A-H])([#♯b♭]?)([^/]*)(?:\/([A-H])([#♯b♭]?))?$/);
    if(!m)return chord;
    const accidental=a=>a==='#'||a==='♯'?1:a==='b'||a==='♭'?-1:0;
    const names=(m[2]==='b'||m[2]==='♭'||m[5]==='b'||m[5]==='♭')?flats:sharps;
    const name=(n,a)=>names[((pitch[n]+accidental(a)+step)%12+12)%12];
    return name(m[1],m[2])+m[3]+(m[4]?'/'+name(m[4],m[5]):'');
  }
  function cleanValue(v){return String(v||'').replace(/[{}\r\n]/g,' ').trim()}
  function toFile(song){
    const d=parse(song.body).metadata;
    const header=['title','artist','key','capo'].map(name=>{
      const value=name==='capo'?song.capo:song[name];
      return value!==null&&value!==undefined&&value!==''?'{'+name+': '+cleanValue(value)+'}':'';
    }).filter(Boolean);
    // Canonicalize these four metadata directives to the song card so updates
    // are reflected exactly once, while retaining every other source line.
    const body=String(song.body||'').split('\n').filter(line=>{
      const info=directive(line);return !info||!['title','artist','key','capo'].includes(info.name)
    }).join('\n').trim();
    return header.join('\n')+'\n\n'+body+'\n';
  }
  const api={parse,parseLine,transposeChord,toFile};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ChordProLite=api;
})(typeof globalThis!=='undefined'?globalThis:this);
