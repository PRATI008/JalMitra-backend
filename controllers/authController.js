const { readDb, writeDb } = require('../data/store');
const { signToken } = require('../middleware/auth');

exports.login = (req, res) => {
  const { mobile, name, address, location, isSignup } = req.body;

  if (!mobile || mobile.trim().length < 10) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid 10-digit mobile number'
    });
  }

  const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
  const db = readDb();
  let user = db.users.find(u => u.mobile === cleanMobile);

  if (!user) {
    if (!isSignup || !name || !name.trim()) {
      return res.status(404).json({
        success: false,
        message: 'Account not found. Please sign up first.'
      });
    }
    user = {
      id: db.users.reduce((max, u) => Math.max(max, Number(u.id) || 0), 0) + 1,
      mobile: cleanMobile,
      name: name.trim(),
      address: address || '',
      location: location || 'Lucknow',
      savedAddresses: [
        { id: Date.now(), title: 'Home', address: address || 'Lucknow', isDefault: true }
      ]
    };
    db.users.push(user);
    writeDb(db);
  } else if (isSignup) {
    return res.status(409).json({
      success: false,
      message: 'This number is already registered. Please login.'
    });
  } else if (user.status === 'Blocked') {
    return res.status(403).json({
      success: false,
      message: 'Your account is blocked. Please contact support.'
    });
  }

  const token = signToken({ id: user.id, mobile: user.mobile, role: 'customer' });

  res.json({
    success: true,
    message: 'Login successful',
    token,
    data: user
  });
};

exports.getProfile = (req, res) => {
  const cleanMobile = req.params.mobile.replace(/\D/g, '').slice(-10);
  if (req.user && req.user.role !== 'admin' && req.user.mobile !== cleanMobile) {
    return res.status(403).json({ success: false, message: 'Access denied' });
  }
  const db = readDb();
  const user = db.users.find(u => u.mobile === cleanMobile);

  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User profile not found'
    });
  }

  res.json({
    success: true,
    data: user
  });
};

exports.updateProfile = (req, res) => {
  const cleanMobile = req.params.mobile.replace(/\D/g, '').slice(-10);
  const { name, address, location, savedAddresses } = req.body;
  const db = readDb();
  let user = db.users.find(u => u.mobile === cleanMobile);

  if (!user) {
    user = {
      mobile: cleanMobile,
      name: name || 'Valued Customer',
      address: address || '',
      location: location || '',
      savedAddresses: savedAddresses || []
    };
    db.users.push(user);
  } else {
    if (name !== undefined) user.name = name;
    if (address !== undefined) user.address = address;
    if (location !== undefined) user.location = location;
    if (savedAddresses !== undefined) user.savedAddresses = savedAddresses;
  }

  writeDb(db);

  res.json({
    success: true,
    message: 'Profile updated successfully',
    data: user
  });
};

