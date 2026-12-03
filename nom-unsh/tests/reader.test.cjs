const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readingSections, sectionStart } = require('../src/features/reader-sections.ts');

test('Монгол болон Markdown гарчигтай номын бүлгүүдийг унших дарааллаар салгана', () => {
  const sections = readingSections('Оршил', 'Эхлэл.\r\n2-р бүлэг\r\nДунд хэсэг.\r\n## Төгсгөл\r\nСүүлчийн мөр.');
  assert.deepEqual(sections, [
    {title:'Оршил', text:'Эхлэл.'},
    {title:'2-р бүлэг', text:'Дунд хэсэг.'},
    {title:'Төгсгөл', text:'Сүүлчийн мөр.'},
  ]);
  assert.equal(sectionStart(1, 4), 25);
});

test('Гарчиггүй болон хоосон бичвэрийг нэг унших хэсгээр нээнэ', () => {
  assert.deepEqual(readingSections('Эхлэл', 'Энгийн бичвэр'), [{title:'Эхлэл',text:'Энгийн бичвэр'}]);
  assert.deepEqual(readingSections('Эхлэл', ''), [{title:'Эхлэл',text:''}]);
});
