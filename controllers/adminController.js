const bcrypt = require('bcryptjs');
const { readDb, writeDb } = require('../data/store');
const { paginateAndFilter } = require('../utils/paginate');
const { signToken } = require('../middleware/auth');

const verifyPassword = (plain, stored) => {
  if (!plain || !stored) return false;
  if (stored.startsWith('$2a$') || stored.startsWith('$2b$') || stored.startsWith('$2y$')) {
    return bcrypt.compareSync(plain, stored);
  }
  return plain === stored;
};

exports.login = (req, res) => {
  const { email, password } = req.body;
  const db = readDb();
  const admins = db.admins || [];

  if (!email || !password) {
    return res.status(400).json({
      success: false,
      message: 'Email and password are required'
    });
  }

  const admin = admins.find(a => a.email && a.email.toLowerCase() === email.trim().toLowerCase());

  if (!admin || !verifyPassword(password, admin.password)) {
    return res.status(401).json({
      success: false,
      message: 'Invalid email or password'
    });
  }

  // Upgrade legacy plaintext password to bcrypt hash
  if (!admin.password.startsWith('$2')) {
    admin.password = bcrypt.hashSync(password, 10);
    writeDb(db);
  }

  const token = signToken({ id: admin.id, email: admin.email, role: 'admin' });

  res.json({
    success: true,
    message: 'Admin login successful',
    token,
    admin: {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: admin.role || 'superadmin'
    }
  });
};

// Customers created from the app may have no id, admin actions need one
function ensureUserIds(db) {
  let max = (db.users || []).reduce((m, u) => Math.max(m, Number(u.id) || 0), 0);
  let changed = false;
  (db.users || []).forEach(u => {
    if (!u.id) { u.id = ++max; changed = true; }
  });
  if (changed) writeDb(db);
}

exports.getMe = (req, res) => {
  const db = readDb();
  const admin = (db.admins || []).find(a => Number(a.id) === Number(req.user?.id));
  if (!admin) {
    return res.status(404).json({ success: false, message: 'Admin not found' });
  }
  const { password, ...safeAdmin } = admin;
  res.json({ success: true, data: safeAdmin });
};

exports.getStats = (req, res) => {
  const db = readDb();
  const suppliers = db.suppliers || [];
  const orders = db.orders || [];
  const users = db.users || [];
  const subscriptions = db.subscriptions || [];

  const deliveredOrders = orders.filter(o => o.status === 'Delivered').length;
  const pendingOrders = orders.filter(o => o.status !== 'Delivered' && o.status !== 'Cancelled').length;
  const cancelledOrders = orders.filter(o => o.status === 'Cancelled').length;

  const totalRevenue = orders
    .filter(o => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + (Number(o.totalPrice) || 0), 0);

  const approvedSuppliers = suppliers.filter(s => (s.status || 'Approved') === 'Approved').length;
  const pendingSuppliers = suppliers.filter(s => s.status === 'Pending').length;

  const activeUsers = users.filter(u => (u.status || 'Active') === 'Active').length;
  const blockedUsers = users.filter(u => u.status === 'Blocked').length;

  const activeSubscriptions = subscriptions.filter(s => (s.status || 'Active') === 'Active').length;

  res.json({
    success: true,
    data: {
      totalUsers: users.length,
      activeUsers,
      blockedUsers,
      totalSuppliers: suppliers.length,
      approvedSuppliers,
      pendingSuppliers,
      totalProducts: (db.products || []).length || suppliers.length * 2 + 5,
      totalOrders: orders.length,
      deliveredOrders,
      pendingOrders,
      cancelledOrders,
      totalRevenue,
      totalSubscriptions: subscriptions.length,
      activeSubscriptions,
      recentOrders: orders.slice(0, 10)
    }
  });
};

exports.getUsers = (req, res) => {
  const db = readDb();
  ensureUserIds(db);
  const { q, page, limit } = req.query;
  const result = paginateAndFilter(
    db.users || [],
    q,
    ['name', 'mobile', 'email', 'location', 'address'],
    page,
    limit
  );
  res.json({ success: true, count: result.data.length, ...result });
};

exports.createUser = (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.users)) db.users = [];

  const { name, mobile, email, location, address, joined } = req.body;

  if (!name || !mobile) {
    return res.status(400).json({ success: false, message: 'Name and Mobile are required' });
  }

  const newUser = {
    id: db.users.length > 0 ? Math.max(...db.users.map(u => Number(u.id) || 0)) + 1 : 1,
    name: name.trim(),
    mobile: mobile.trim(),
    email: email ? email.trim() : `${name.toLowerCase().replace(/[^a-z0-9]/g, '')}@jalmitra.com`,
    location: location || 'Lucknow',
    address: address || 'Sector B, Aliganj, Lucknow',
    joined: joined || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    status: 'Active',
    ordersCount: 0
  };

  db.users.unshift(newUser);
  writeDb(db);

  res.status(201).json({ success: true, message: 'User created successfully', data: newUser });
};

exports.toggleUserStatus = (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const { status } = req.body;

  const user = (db.users || []).find(u => u.id === id);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  user.status = status || (user.status === 'Active' ? 'Blocked' : 'Active');
  writeDb(db);

  res.json({ success: true, message: `User status updated to ${user.status}`, data: user });
};

exports.resetUserPassword = (req, res) => {
  const db = readDb();
  const id = req.params.id;
  const { password } = req.body;

  if (!password || !password.trim()) {
    return res.status(400).json({ success: false, message: 'New password is required' });
  }

  const user = (db.users || []).find(u => String(u.id) === String(id) || String(u.mobile) === String(id));
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  user.password = password.trim();
  writeDb(db);
  res.json({ success: true, message: 'User password reset successfully' });
};

exports.resetSupplierPassword = (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const { password } = req.body;

  if (!password || !password.trim()) {
    return res.status(400).json({ success: false, message: 'New password is required' });
  }

  const supplier = (db.suppliers || []).find(s => Number(s.id) === id);
  const regSupplier = (db.registeredSuppliers || []).find(
    s => Number(s.id) === id || (supplier?.email && s.email?.toLowerCase() === supplier.email.toLowerCase())
  );

  if (!supplier && !regSupplier) {
    return res.status(404).json({ success: false, message: 'Supplier not found' });
  }

  if (regSupplier) regSupplier.password = password.trim();
  if (supplier) supplier.password = password.trim();
  writeDb(db);

  res.json({ success: true, message: 'Supplier password reset successfully' });
};

exports.deleteUser = (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const initialCount = (db.users || []).length;
  db.users = (db.users || []).filter(u => u.id !== id);

  if (db.users.length === initialCount) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  writeDb(db);
  res.json({ success: true, message: 'User deleted successfully' });
};

exports.getSuppliers = (req, res) => {
  const db = readDb();
  const { q, page, limit } = req.query;
  const mapped = (db.suppliers || []).map(s => ({
    ...s,
    business: s.business || s.tagline || s.name,
    email: s.email || `${s.name.toLowerCase().replace(/[^a-z0-9]/g, '')}@jalmitra.com`,
    mobile: s.phone || s.mobile || '+91 98765 43210',
    status: s.status || 'Approved',
    date: s.date || '15 Mar 2026'
  }));

  const result = paginateAndFilter(
    mapped,
    q,
    ['name', 'business', 'email', 'mobile', 'location'],
    page,
    limit
  );

  res.json({ success: true, count: result.data.length, ...result });
};

exports.createSupplier = (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.suppliers)) db.suppliers = [];

  const { name, business, phone, mobile, email, location, waterType, date, password } = req.body;

  if (!name) {
    return res.status(400).json({ success: false, message: 'Supplier name is required' });
  }

  const newId = db.suppliers.length > 0 ? Math.max(...db.suppliers.map(s => Number(s.id) || 0)) + 1 : 1;
  const cleanEmail = (email || `${name.toLowerCase().replace(/[^a-z0-9]/g, '')}@jalmitra.com`).toLowerCase().trim();
  const cleanPassword = password && password.trim() ? password.trim() : 'password123';

  const newSupplier = {
    id: newId,
    name: name.trim(),
    business: business || name.trim(),
    tagline: business || 'Quality Water Supplier',
    location: location || 'Lucknow',
    fullAddress: location || 'Aliganj, Lucknow',
    phone: phone || mobile || '+91 98765 43210',
    email: cleanEmail,
    water: waterType || 'Both',
    price: 30,
    coldPrice: 35,
    normalPrice: 30,
    rating: 4.8,
    ratingCount: 1,
    isVerified: true,
    image: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=500&auto=format&fit=crop&q=60',
    status: 'Approved',
    date: date || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  };

  db.suppliers.unshift(newSupplier);

  if (!Array.isArray(db.registeredSuppliers)) db.registeredSuppliers = [];
  db.registeredSuppliers.unshift({
    id: newId,
    businessName: business || name.trim(),
    name: name.trim(),
    phone: phone || mobile || '',
    waterType: waterType === 'Cold' ? ['Cold'] : waterType === 'Normal' ? ['Normal'] : ['Cold', 'Normal'],
    location: location || 'Lucknow',
    address: location || 'Lucknow',
    email: cleanEmail,
    password: cleanPassword,
    supplyRange: '5 km',
    rating: 5.0,
    reviews: 0,
    image: '/profile-info.png',
    createdAt: new Date().toISOString()
  });

  writeDb(db);

  res.status(201).json({ success: true, message: 'Supplier created successfully', data: newSupplier });
};

exports.updateSupplierStatus = (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const { status } = req.body;

  const supplier = (db.suppliers || []).find(s => s.id === id);
  if (!supplier) {
    return res.status(404).json({ success: false, message: 'Supplier not found' });
  }

  supplier.status = status || 'Approved';
  writeDb(db);

  res.json({ success: true, message: `Supplier status changed to ${supplier.status}`, data: supplier });
};

exports.getSupplierDetails = (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);

  const supplier = (db.suppliers || []).find(s => Number(s.id) === id);
  if (!supplier) {
    return res.status(404).json({ success: false, message: 'Supplier not found' });
  }

  const regSupplier = (db.registeredSuppliers || []).find(
    s => Number(s.id) === id || (s.email && supplier.email && s.email.toLowerCase() === supplier.email.toLowerCase())
  );

  const supplierOrders = (db.orders || []).filter(
    o => Number(o.supplier?.id) === id || (o.supplier?.name && o.supplier.name.toLowerCase() === supplier.name.toLowerCase())
  );

  const deliveredOrders = supplierOrders.filter(o => o.status === 'Delivered').length;
  const cancelledOrders = supplierOrders.filter(o => o.status === 'Cancelled').length;
  const pendingOrders = supplierOrders.filter(o => o.status !== 'Delivered' && o.status !== 'Cancelled').length;
  const totalRevenue = supplierOrders
    .filter(o => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + (Number(o.totalPrice) || 0), 0);

  const productsCount = (db.products || []).filter(p => Number(p.supplierId) === id).length;

  res.json({
    success: true,
    data: {
      supplier: {
        ...supplier,
        business: supplier.business || regSupplier?.businessName || supplier.tagline || supplier.name,
        email: supplier.email || regSupplier?.email || `${supplier.name.toLowerCase().replace(/[^a-z0-9]/g, '')}@jalmitra.com`,
        phone: supplier.phone || regSupplier?.phone || '+91 98765 43210',
        fullAddress: supplier.fullAddress || regSupplier?.address || supplier.location || 'Lucknow',
        supplyRange: regSupplier?.supplyRange || '5 km',
        status: supplier.status || 'Approved'
      },
      stats: {
        totalOrders: supplierOrders.length,
        deliveredOrders,
        pendingOrders,
        cancelledOrders,
        totalRevenue,
        productsCount
      },
      orders: supplierOrders.slice(0, 10)
    }
  });
};

exports.deleteSupplier = (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const initialCount = (db.suppliers || []).length;
  db.suppliers = (db.suppliers || []).filter(s => s.id !== id);

  if (db.suppliers.length === initialCount) {
    return res.status(404).json({ success: false, message: 'Supplier not found' });
  }

  writeDb(db);
  res.json({ success: true, message: 'Supplier deleted successfully' });
};

exports.getSubscriptions = (req, res) => {
  const db = readDb();
  const { q, page, limit } = req.query;
  const result = paginateAndFilter(
    db.subscriptions || [],
    q,
    ['name', 'duration', 'features'],
    page,
    limit
  );
  res.json({ success: true, count: result.data.length, ...result });
};

exports.createSubscription = (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.subscriptions)) db.subscriptions = [];

  const { name, price, duration, features, status } = req.body;

  if (!name || !price) {
    return res.status(400).json({ success: false, message: 'Plan name and price are required' });
  }

  const newPlan = {
    id: db.subscriptions.length > 0 ? Math.max(...db.subscriptions.map(s => Number(s.id) || 0)) + 1 : 1,
    name: name.trim(),
    price: Number(price),
    duration: duration || '1 Month',
    features: features || 'Clean RO drinking water supply with free delivery',
    status: status || 'Active',
    createdAt: new Date().toISOString().split('T')[0]
  };

  db.subscriptions.push(newPlan);
  writeDb(db);

  res.status(201).json({ success: true, message: 'Subscription plan created successfully', data: newPlan });
};

exports.toggleSubscriptionStatus = (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const { status } = req.body;

  const plan = (db.subscriptions || []).find(s => s.id === id);
  if (!plan) {
    return res.status(404).json({ success: false, message: 'Subscription plan not found' });
  }

  plan.status = status || (plan.status === 'Active' ? 'Inactive' : 'Active');
  writeDb(db);

  res.json({ success: true, message: `Plan status updated to ${plan.status}`, data: plan });
};

exports.deleteSubscription = (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const initialCount = (db.subscriptions || []).length;
  db.subscriptions = (db.subscriptions || []).filter(s => s.id !== id);

  if (db.subscriptions.length === initialCount) {
    return res.status(404).json({ success: false, message: 'Subscription plan not found' });
  }

  writeDb(db);
  res.json({ success: true, message: 'Subscription plan deleted successfully' });
};

exports.getOrders = (req, res) => {
  const db = readDb();
  const orders = db.orders || [];
  res.json({ success: true, count: orders.length, data: orders });
};

exports.updateOrderStatus = (req, res) => {
  const db = readDb();
  const id = req.params.id;
  const { status } = req.body;

  const order = (db.orders || []).find(o => String(o.orderId) === String(id) || String(o.id) === String(id));
  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }

  order.status = status;
  const time = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
  order.statusHistory.push({
    status,
    time,
    note: `Admin updated order to ${status}`
  });

  writeDb(db);

  res.json({ success: true, message: `Order status updated to ${status}`, data: order });
};

