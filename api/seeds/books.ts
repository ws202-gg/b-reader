import 'reflect-metadata';
import { Database } from '../src/database/database';
import { specs, passages, pair } from './samples';
async function seed() {
  const db = new Database();
  try {
    await db.onModuleInit();
    for (const [i, [id, title, author, genre, art, pages]] of specs.entries()) {
      if (id === 'leaves') continue; // The reference includes a private example draft.
      await db.chapters.updateOne(
        { _id: id },
        {
          $setOnInsert: {
            title: pair('Нэгдүгээр бүлэг', 'Chapter one'),
            text: passages[i % 3],
            version: 0,
          },
        },
        { upsert: true },
      );
      await db.books.updateOne(
        { _id: id },
        {
          $set: { catalogOrder: i, genre, pages },
          $setOnInsert: {
            title,
            author,
            art,
            source: 'manuscript',
            owner: 'catalog',
            published: true,
            approvalStatus: 'approved',
            starter: id !== 'night',
            version: 0,
          },
        },
        { upsert: true },
      );
    }
    // Catalog books seeded before approval existed lack approvalStatus and
    // are filtered out of the public catalog. Approve them once; later admin
    // decisions are kept because only rows without a status are touched.
    await db.books.updateMany(
      { owner: 'catalog', published: true, approvalStatus: { $exists: false } },
      { $set: { approvalStatus: 'approved' } },
    );
  } finally {
    await db.onModuleDestroy();
  }
}
seed().catch(() => {
  console.error('Seed failed. Check the MongoDB connection.');
  process.exitCode = 1;
});
