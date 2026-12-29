const test=require('node:test');
const assert=require('node:assert/strict');
const cp=require('../chordpro.js');

test('chords keep exact character positions within words',()=>{
  const parsed=cp.parseLine('до[Am]сло[Dm]ва [E]ещё');
  assert.equal(parsed.lyric,'дослова ещё');
  assert.deepEqual(parsed.anchors,[{index:2,chord:'Am'},{index:5,chord:'Dm'},{index:8,chord:'E'}]);
  assert.deepEqual(parsed.groups[0].parts,[{text:'до',chords:[]},{text:'сло',chords:['Am']},{text:'ва',chords:['Dm']}]);
  assert.equal(parsed.groups.map(g=>g.parts.map(p=>p.text).join('')).join(''),parsed.lyric);
});
test('chord-only line and trailing chord preserve each anchor',()=>{
  assert.deepEqual(cp.parseLine('[C][G]').groups[0].parts[0].chords,['C','G']);
  assert.deepEqual(cp.parseLine('слово[Dm]').groups[1].parts[0].chords,['Dm']);
});
test('both standard sections and older headings work; chorus repeats from supplied data',()=>{
  const doc=cp.parse('{title: Проверка}\n{sov: Куплет 1}\n[C]Фрагмент\n{eov}\n{soc}\n[Am]Другой фрагмент\n{eoc}\n{chorus: Повтор}\n## Конец');
  assert.equal(doc.metadata.title,'Проверка');
  assert.deepEqual(doc.blocks.filter(b=>b.type==='heading').map(b=>b.text),['Куплет 1','Припев','Повтор','Конец']);
  assert.equal(doc.blocks.filter(b=>b.type==='line').length,3);
  assert.deepEqual(doc.blocks[3],doc.blocks[5]);
});
test('tabs are kept as source and not interpreted as chords',()=>{
  const doc=cp.parse('{start_of_tab: Позиция}\ne|--0--|\nB|--1--|\n{end_of_tab}');
  assert.deepEqual(doc.blocks,[{type:'pre',kind:'tab',label:'Позиция',lines:['e|--0--|','B|--1--|']}]);
});
test('transpose handles sharps, flats, bass and suffix; original text unchanged',()=>{
  assert.equal(cp.transposeChord('Bbmaj7/F',2),'Cmaj7/G');
  assert.equal(cp.transposeChord('C#m7',-1),'Cm7');
  assert.equal(cp.transposeChord('Am',0),'Am');
  assert.equal(cp.transposeChord('N.C.',2),'N.C.');
});
test('export emits canonical metadata and the original chord text',()=>{
  const input={title:'Проверка',artist:'Автор',key:'Am',capo:2,body:'{title: Старое}\n{comment: заметка}\n[A]слово'};
  const result=cp.toFile(input);
  const doc=cp.parse(result);
  assert.equal(doc.metadata.title,'Проверка');
  assert.equal(doc.metadata.capo,'2');
  assert.equal(doc.blocks.find(b=>b.type==='line').anchors[0].chord,'A');
  assert.equal((result.match(/\{title:/g)||[]).length,1);
});
