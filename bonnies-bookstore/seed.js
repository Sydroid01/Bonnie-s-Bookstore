// npm run seed          -> make sure the database, collections and starter books exist
// npm run seed -- --reset -> wipe the books collection and re-insert the starter catalogue
require('./env');
const { connect, col, close, URI, DB_NAME } = require('./db');
(async () => {
  await connect();
  if (process.argv.includes('--reset')) {
    await col('books').deleteMany({});
    await close(); return require('child_process').spawnSync(process.execPath, [__filename], { stdio: 'inherit' });
  }
  const names = ['books', 'users', 'sessions', 'carts', 'wishlists', 'messages', 'orders'];
  console.log(`Database "${DB_NAME}" at ${URI}`);
  for (const n of names) console.log(`  ${n.padEnd(10)} ${await col(n).countDocuments()} documents`);
  await close();
})();
