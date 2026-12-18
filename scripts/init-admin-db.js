const { readDb, writeDb } = require('../data/store');

const db = readDb();

if (!Array.isArray(db.admins) || db.admins.length === 0) {
  db.admins = [
    {
      id: 1,
      name: 'JalMitra Super Admin',
      email: 'admin@jalmitra.com',
      password: 'admin',
      role: 'superadmin'
    }
  ];
}

writeDb(db);

console.log('Super Admin successfully initialized!');