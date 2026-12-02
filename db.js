// MongoDB connection, collections, indexes and first-run seed data.
const { MongoClient } = require('mongodb');
const fs = require('fs');
const path = require('path');

const URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017';
const DB_NAME = process.env.DB_NAME || 'bonnies_bookstore';

const ABOUT_DEFAULT = {
  title: 'About Bonnie',
  subtitle: 'The reader behind the shelves.',
  body: 'Book reader since childhood, reading books has impacted throughout my life. Ever since college, I’ve been collecting books. Saving money, just to buy a book I’m interested in.\n\nAfter graduating, I started a bookstore to share the books that helped me grow.',
  image: '/images/bonnie.jpg'
};

let client, db;
const col = name => db.collection(name);

async function connect() {
  client = new MongoClient(URI, { serverSelectionTimeoutMS: 5000 });
  try { await client.connect(); }
  catch (e) {
    console.error(`\nCould not connect to MongoDB at ${URI}\n${e.message}\n` +
      'Start MongoDB (or set MONGODB_URI to your Atlas / remote connection string) and try again.\n');
    process.exit(1);
  }
  db = client.db(DB_NAME);

  // Creating indexes also creates each collection, so all of them show up in Compass straight away.
  await col('books').createIndex({ id: 1 }, { unique: true });
  await col('users').createIndex({ email: 1 }, { unique: true });
  await col('sessions').createIndex({ token: 1 }, { unique: true });
  await col('sessions').createIndex({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 7 }); // logins last 7 days
  await col('carts').createIndex({ owner: 1 }, { unique: true });
  await col('wishlists').createIndex({ owner: 1 }, { unique: true });
  await col('messages').createIndex({ id: 1 }, { unique: true });
  await col('orders').createIndex({ id: 1 }, { unique: true });
  await col('orders').createIndex({ owner: 1 });
  await col('pages').createIndex({ key: 1 }, { unique: true });
  await col('attempts').createIndex({ key: 1 }, { unique: true });   // wrong-password counters
  await col('attempts').createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 });
  await col('resets').createIndex({ tokenHash: 1 }, { unique: true });
  await col('resets').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // expired reset links are removed automatically

  // Seed the starter catalogue the first time (only when the books collection is empty).
  if (await col('books').countDocuments() === 0) {
    const seed = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'books.json'), 'utf8'));
    await col('books').insertMany(seed.map(b => ({ ...b, createdAt: new Date() })));
    console.log(`Seeded ${seed.length} books into ${DB_NAME}.books`);
  }
  // Editable page content (About page) - seeded once so it shows up in Compass.
  if (!await col('pages').findOne({ key: 'about' })) await col('pages').insertOne({ key: 'about', ...ABOUT_DEFAULT, updatedAt: new Date() });

  // Books saved before stock existed get a default of 10 copies.
  await col('books').updateMany({ stock: { $exists: false } }, { $set: { stock: 10 } });
  return db;
}

const close = () => client?.close();
module.exports = { connect, col, close, URI, DB_NAME, ABOUT_DEFAULT };
