const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '../data/db.json');

const cleanSeed = {
  admins: [
    {
      id: 1,
      name: 'JalMitra Super Admin',
      email: 'admin@jalmitra.com',
      password: 'admin',
      role: 'superadmin'
    }
  ],
  suppliers: [],
  registeredSuppliers: [],
  users: [],
  orders: [],
  products: [],
  reviews: [],
  notifications: [],
  supplierNotifications: [],
  subscriptions: []
};

fs.writeFileSync(DB_PATH, JSON.stringify(cleanSeed, null, 2), 'utf-8');
console.log('Database seeded with Super Admin only (admin@jalmitra.com / admin).');

